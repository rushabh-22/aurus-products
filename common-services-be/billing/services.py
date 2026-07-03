from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal
import os
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from requests.exceptions import ConnectionError as RequestsConnectionError
from requests.exceptions import HTTPError as RequestsHTTPError
from requests.exceptions import SSLError as RequestsSSLError
from requests.exceptions import Timeout as RequestsTimeout

from django.conf import settings
from django.utils import timezone

from companies.models import CompanyProfile
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.services import normalize_product_slug

from .gateways import ManualBillingGateway, StripeBillingGateway
from .models import (
    BillingSettings,
    BillingWebhookEvent,
    Customer,
    Invoice,
    PaymentSession,
    PricingPlan,
    PricingPlanProduct,
    Subscription,
    WorkspacePlanAssignment,
)


STRIPE_CHECKOUT_SESSION_URL = "https://api.stripe.com/v1/checkout/sessions"
STRIPE_CHECKOUT_SESSION_DETAIL_URL = "https://api.stripe.com/v1/checkout/sessions/{session_id}"
PAYMENT_GATEWAY_NETWORK_MESSAGE = (
    "You might be having a network connection problem, the link might be expired, "
    "or the payment provider cannot be reached at the moment."
)


class BillingServiceError(Exception):
    pass


class BillingEligibilityError(BillingServiceError):
    pass


class BillingConfigurationError(BillingServiceError):
    pass


class BillingNotFoundError(BillingServiceError):
    pass


def _is_gateway_unreachable_error(error):
    return isinstance(error, (RequestsConnectionError, RequestsTimeout, RequestsSSLError))


def _checkout_error_message(error, *, action):
    if isinstance(error, RequestsHTTPError):
        status_code = getattr(getattr(error, "response", None), "status_code", None)
        if status_code in {400, 404}:
            return (
                "This checkout link is not valid or may have expired. "
                "Please restart the payment flow."
            )
    if _is_gateway_unreachable_error(error):
        return PAYMENT_GATEWAY_NETWORK_MESSAGE
    return f"Unable to {action} checkout session: {error}"


@dataclass(frozen=True)
class CheckoutSessionResult:
    plan: object
    gateway: object
    gateway_response: dict
    payment_session: object


def _recurring_interval_for_plan(plan):
    if plan.billing_cycle == "yearly":
        return "year", None
    if plan.billing_cycle == "quarterly":
        return "month", 3
    return "month", 1


def get_billing_settings():
    return BillingSettings.get_solo()


def _stripe_secret_key():
    return os.getenv("STRIPE_SECRET_KEY", "").strip()


def get_stripe_publishable_key():
    return os.getenv("STRIPE_PUBLISHABLE_KEY", "").strip()


def _stripe_headers(secret_key):
    return {"Authorization": f"Bearer {secret_key}"}


def _append_query_params(url, params):
    parsed_url = urlparse(url)
    query_params = dict(parse_qsl(parsed_url.query, keep_blank_values=True))
    query_params.update({key: value for key, value in params.items() if value is not None and value != ""})
    return urlunparse(parsed_url._replace(query=urlencode(query_params)))


def _normalize_origin(origin):
    if not origin:
        return ""
    parsed = urlparse(str(origin).strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}"


def _build_demo_return_url(origin, path, params):
    return _append_query_params(f"{origin}{path}", params)


def _default_demo_origin():
    candidate_origins = [
        getattr(settings, "PLATFORM_APP_ORIGIN", ""),
        *(getattr(settings, "CORS_ALLOWED_ORIGINS", []) or []),
        os.getenv("NEXT_PUBLIC_APP_ORIGIN", "").strip(),
        "http://localhost:3000",
    ]
    for candidate in candidate_origins:
        normalized_candidate = _normalize_origin(candidate)
        if normalized_candidate:
            return normalized_candidate
    return "http://localhost:3000"


def _build_demo_invoice_number(session_id):
    return f"DEMO-{session_id[-8:].upper()}"


def _json_safe(value):
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def get_enabled_plan_products(plan):
    return list(
        plan.plan_products.filter(is_enabled=True)
        .select_related("product")
        .order_by("product__sort_order", "product__name")
    )


def normalize_selected_product_slugs(plan, selected_product_slugs=None):
    enabled_plan_products = get_enabled_plan_products(plan)
    if not enabled_plan_products:
        raise BillingEligibilityError("This plan does not currently enable any products.")

    enabled_by_slug = {plan_product.product.slug: plan_product for plan_product in enabled_plan_products}
    if isinstance(selected_product_slugs, str):
        requested_slugs = selected_product_slugs.split(",")
    else:
        requested_slugs = selected_product_slugs or []

    normalized_slugs = []
    seen = set()
    for raw_slug in requested_slugs:
        slug = normalize_product_slug(raw_slug)
        if not slug or slug in seen:
            continue
        if slug not in enabled_by_slug:
            raise BillingEligibilityError(
                f"Product '{slug}' is not included in the selected plan."
            )
        seen.add(slug)
        normalized_slugs.append(slug)

    if normalized_slugs:
        return normalized_slugs

    return [plan_product.product.slug for plan_product in enabled_plan_products]


def resolve_selected_plan_products(plan, selected_product_slugs=None):
    enabled_by_slug = {
        plan_product.product.slug: plan_product
        for plan_product in get_enabled_plan_products(plan)
    }
    normalized_slugs = normalize_selected_product_slugs(plan, selected_product_slugs)
    return normalized_slugs, [enabled_by_slug[slug] for slug in normalized_slugs]


def build_plan_snapshot(plan, selected_product_slugs=None):
    normalized_slugs, selected_plan_products = resolve_selected_plan_products(plan, selected_product_slugs)
    enabled_plan_products = get_enabled_plan_products(plan)
    return {
        "plan_id": str(plan.id),
        "plan_slug": plan.slug,
        "name": plan.name,
        "billing_cycle": plan.billing_cycle,
        "base_price": str(plan.base_price),
        "document_credits_per_month": plan.document_credits_per_month,
        "max_users": plan.max_users,
        "max_storage_gb": plan.max_storage_gb,
        "api_calls_per_month": plan.api_calls_per_month,
        "plan_features": plan.plan_features,
        "selected_product_slugs": normalized_slugs,
        "available_product_slugs": [plan_product.product.slug for plan_product in enabled_plan_products],
        "products": [
            {
                "product_id": str(plan_product.product_id),
                "product_slug": plan_product.product.slug,
                "product_name": plan_product.product.name,
                "is_enabled": plan_product.is_enabled,
                "user_limit": plan_product.user_limit,
                "config": plan_product.config,
            }
            for plan_product in selected_plan_products
        ],
        "available_products": [
            {
                "product_id": str(plan_product.product_id),
                "product_slug": plan_product.product.slug,
                "product_name": plan_product.product.name,
                "is_enabled": plan_product.is_enabled,
                "user_limit": plan_product.user_limit,
                "config": plan_product.config,
            }
            for plan_product in enabled_plan_products
        ],
    }


def ensure_workspace_is_billable(workspace):
    company_profile = CompanyProfile.objects.filter(workspace=workspace).first()
    if company_profile is None:
        raise BillingEligibilityError("A company profile is required before billing can be applied.")
    if company_profile.status != "approved":
        raise BillingEligibilityError("Company approval is required before billing can be applied.")
    return company_profile


def get_workspace_company_profile(workspace):
    company_profile = CompanyProfile.objects.filter(workspace=workspace).first()
    if company_profile is None:
        raise BillingEligibilityError("A company profile is required before billing can be applied.")
    return company_profile


def _normalize_billing_cycle(value):
    normalized = str(value or "").strip().lower()
    if normalized == "annual":
        return "yearly"
    if normalized in {"monthly", "quarterly", "yearly", "lifetime"}:
        return normalized
    return "monthly"


def _decimal_from(value, default=Decimal("0.00")):
    if value in (None, ""):
        return default
    try:
        return Decimal(str(value))
    except Exception:
        return default


def _int_from(value, default=0):
    if value in (None, ""):
        return default
    try:
        return int(Decimal(str(value)))
    except Exception:
        return default


def _snapshot_limits(snapshot, plan):
    snapshot_limits = snapshot.get("limits") if isinstance(snapshot.get("limits"), dict) else {}

    def limit_value(field_name, fallback, *aliases):
        for key in (field_name, *aliases):
            value = snapshot.get(key)
            if value not in (None, ""):
                return _int_from(value, fallback)
        for key in (field_name, *aliases):
            value = snapshot_limits.get(key)
            if value not in (None, ""):
                return _int_from(value, fallback)
        return _int_from(fallback, 0)

    return {
        "document_credits_per_month": limit_value(
            "document_credits_per_month",
            plan.document_credits_per_month,
            "max_loan_applications",
        ),
        "max_users": limit_value("max_users", plan.max_users),
        "max_storage_gb": limit_value("max_storage_gb", plan.max_storage_gb),
        "api_calls_per_month": limit_value("api_calls_per_month", plan.api_calls_per_month),
    }


def _monthly_equivalent(value, billing_cycle):
    amount = _decimal_from(value)
    cycle = _normalize_billing_cycle(billing_cycle)
    if cycle == "yearly":
        return (amount / Decimal("12")).quantize(Decimal("0.01"))
    if cycle == "quarterly":
        return (amount / Decimal("3")).quantize(Decimal("0.01"))
    return amount


def _iso_datetime(value):
    return value.isoformat() if value else None


def _workspace_verification_state(workspace):
    company_profile = CompanyProfile.objects.filter(workspace=workspace).first()
    status = getattr(company_profile, "status", "") or "pending_review"
    verified_at = getattr(company_profile, "approved_at", None)
    return {
        "verification_status": status,
        "verified_at": verified_at,
        "source": "company",
        "billing_status": "active" if status == "approved" else "pending_verification",
    }


def build_workspace_subscription_context(assignment):
    if assignment is None:
        return None

    plan = assignment.plan
    subscription = assignment.subscription
    customer = assignment.customer
    snapshot = assignment.config_snapshot if isinstance(assignment.config_snapshot, dict) else {}
    billing_cycle = _normalize_billing_cycle(
        snapshot.get("billing_cycle") or snapshot.get("billingCycle") or plan.billing_cycle
    )
    base_price = _decimal_from(
        snapshot.get("base_price")
        or snapshot.get("basePrice")
        or getattr(subscription, "custom_price", None)
        or plan.base_price
    )
    monthly_equivalent = _monthly_equivalent(base_price, billing_cycle)
    verification = _workspace_verification_state(assignment.workspace)
    billing_start_date = None
    next_billing_date = None
    if verification["billing_status"] == "active":
        billing_start_date = (
            verification["verified_at"]
            or getattr(subscription, "start_date", None)
            or assignment.applied_at
        )
        next_billing_date = getattr(subscription, "trial_end_date", None)

    limits = _snapshot_limits(snapshot, plan)
    snapshot_limits = snapshot.get("limits") if isinstance(snapshot.get("limits"), dict) else {}
    selected_product_slugs = list(snapshot.get("selected_product_slugs") or [])
    feature_rows = snapshot.get("featureRows") or snapshot.get("plan_features") or plan.plan_features
    config_snapshot = {
        **snapshot,
        "billing_cycle": billing_cycle,
        "base_price": str(base_price),
        "monthly_equivalent_price": str(monthly_equivalent),
        "limits": {**snapshot_limits, **limits},
        "featureRows": feature_rows,
    }
    document_credit_limit = limits["document_credits_per_month"]
    licensed_user_limit = limits["max_users"]
    document_credit_used = 0

    return {
        "workspace_id": str(assignment.workspace_id),
        "plan_id": str(assignment.plan_id),
        "plan_name": snapshot.get("name") or snapshot.get("plan_name") or plan.name,
        "billing_cycle": billing_cycle,
        "base_price": str(base_price),
        "monthly_equivalent_price": str(monthly_equivalent),
        "subscription_id": str(assignment.subscription_id),
        "subscription_status": subscription.status,
        "customer_id": str(assignment.customer_id),
        "customer_name": customer.name,
        "customer_email": customer.email,
        "onboarding_type": assignment.onboarding_type,
        "applied_at": _iso_datetime(assignment.applied_at),
        "config_snapshot": config_snapshot,
        "selected_product_slugs": selected_product_slugs,
        "verification_status": verification["verification_status"],
        "verification_source": verification["source"],
        "billing_status": verification["billing_status"],
        "billing_starts_after_verification": verification["billing_status"] != "active",
        "billing_start_date": _iso_datetime(billing_start_date),
        "next_billing_date": _iso_datetime(next_billing_date),
        "usage_metrics": {
            "documentCreditsLimit": document_credit_limit,
            "documentCreditsUsed": document_credit_used,
            "documentCreditsRemaining": max(document_credit_limit - document_credit_used, 0),
            "licensedUsers": licensed_user_limit,
            "usageStatus": "Within limits",
            "usageOverage": 0,
        },
        "usage_context": {
            "limits": limits,
            "current_document_credits": document_credit_used,
            "current_users": getattr(subscription, "current_users", 0),
            "current_storage_bytes": getattr(subscription, "current_storage_bytes", 0),
            "current_api_calls": getattr(subscription, "current_api_calls", 0),
        },
        "usage": {
            "documentCredits": {
                "label": "Document credits",
                "used": document_credit_used,
                "limit": document_credit_limit,
                "usedDisplay": f"{document_credit_used:,}",
                "limitDisplay": f"{document_credit_limit:,}",
                "tone": "green",
                "extraText": "Credits reset each billing period.",
            },
            "users": {
                "label": "Users",
                "used": getattr(subscription, "current_users", 0),
                "limit": licensed_user_limit,
                "tone": "blue",
                "extraText": "Licensed users included in the plan.",
            },
        },
    }


def sync_workspace_products_for_plan(workspace, plan, *, selected_product_slugs=None, created_by=None):
    _normalized_slugs, selected_plan_products = resolve_selected_plan_products(plan, selected_product_slugs)
    entitlement_map = {plan_product.product_id: plan_product for plan_product in selected_plan_products}

    for product in Product.objects.all().order_by("sort_order", "name"):
        workspace_product, _ = WorkspaceProduct.objects.get_or_create(
            workspace=workspace,
            product=product,
            defaults={
                "created_by": created_by,
                "is_enabled": product.id in entitlement_map,
            },
        )
        is_enabled = product.id in entitlement_map
        config = entitlement_map[product.id].config if is_enabled else {}
        updated_fields = []
        if workspace_product.is_enabled != is_enabled:
            workspace_product.is_enabled = is_enabled
            updated_fields.append("is_enabled")
        if workspace_product.config != config:
            workspace_product.config = config
            updated_fields.append("config")
        if workspace_product.created_by_id is None and created_by is not None:
            workspace_product.created_by = created_by
            updated_fields.append("created_by")
        if updated_fields:
            updated_fields.append("updated_at")
            workspace_product.save(update_fields=updated_fields)


def sync_owner_product_roles_for_plan(workspace, plan, *, selected_product_slugs=None):
    from accounts.menu_service import ensure_platform_menus, get_default_product_admin_role
    from accounts.context_service import save_user_preference
    from workspaces.models import WorkspaceMembership

    ensure_platform_menus()

    _normalized_slugs, entitled_products = resolve_selected_plan_products(plan, selected_product_slugs)
    if not entitled_products:
        return

    owner_memberships = list(
        WorkspaceMembership.objects.select_related("user")
        .filter(
            workspace=workspace,
            membership_type="owner",
            is_active=True,
        )
        .order_by("created_at")
    )
    if not owner_memberships:
        return

    default_assignments = []
    for entitlement in entitled_products:
        role = get_default_product_admin_role(entitlement.product)
        if role is None:
            continue
        default_assignments.append((entitlement.product, role))

    if not default_assignments:
        return

    selected_product_ids = {product.id for product, _role in default_assignments}
    for membership in owner_memberships:
        UserProductRoleAssignment.objects.filter(
            user=membership.user,
            workspace=workspace,
        ).exclude(product_id__in=selected_product_ids).update(is_active=False)

        for product, role in default_assignments:
            UserProductRoleAssignment.objects.update_or_create(
                user=membership.user,
                workspace=workspace,
                product=product,
                role=role,
                defaults={"is_active": True},
            )

        if default_assignments:
            default_product, default_role = sorted(
                default_assignments,
                key=lambda item: (item[0].sort_order, item[0].name.lower()),
            )[0]
            save_user_preference(
                membership.user,
                workspace,
                product=default_product,
                access_mode="live",
                role=default_role,
            )


def activate_workspace_plan(workspace, plan, *, selected_product_slugs=None, applied_by=None):
    sync_workspace_products_for_plan(
        workspace,
        plan,
        selected_product_slugs=selected_product_slugs,
        created_by=applied_by,
    )
    sync_owner_product_roles_for_plan(
        workspace,
        plan,
        selected_product_slugs=selected_product_slugs,
    )


def apply_plan_to_workspace(
    *,
    workspace,
    plan,
    onboarding_type,
    company_name,
    contact_name,
    billing_email,
    selected_product_slugs=None,
    settings_obj=None,
    applied_by=None,
):
    settings_obj = settings_obj or get_billing_settings()
    company_profile = get_workspace_company_profile(workspace)
    normalized_selected_product_slugs = normalize_selected_product_slugs(plan, selected_product_slugs)
    customer, _ = Customer.objects.update_or_create(
        workspace=workspace,
        email=billing_email,
        defaults={
            "name": contact_name,
            "billing_email": billing_email,
            "company_name": company_name,
            "customer_type": "business" if onboarding_type == "organization" else "individual",
            "created_by": applied_by,
        },
    )
    subscription = Subscription.objects.create(
        customer=customer,
        plan=plan,
        status="trial",
        start_date=timezone.now(),
        trial_end_date=timezone.now() + timedelta(days=settings_obj.trial_days),
        current_document_credits=plan.document_credits_per_month,
        payment_source="manual",
        created_by=applied_by,
    )
    assignment, _ = WorkspacePlanAssignment.objects.update_or_create(
        workspace=workspace,
        defaults={
            "plan": plan,
            "customer": customer,
            "subscription": subscription,
            "onboarding_type": onboarding_type,
            "config_snapshot": build_plan_snapshot(plan, normalized_selected_product_slugs),
            "applied_by": applied_by,
            "applied_at": timezone.now(),
        },
    )
    if company_profile.status == "approved":
        activate_workspace_plan(
            workspace,
            plan,
            selected_product_slugs=normalized_selected_product_slugs,
            applied_by=applied_by,
        )
    return assignment


def normalize_amount(value, default):
    if value in (None, ""):
        return default
    return Decimal(str(value))


def get_demo_checkout_gateway():
    stripe_secret_key = _stripe_secret_key()
    if stripe_secret_key:
        return StripeBillingGateway(
            create_url=STRIPE_CHECKOUT_SESSION_URL,
            detail_url=STRIPE_CHECKOUT_SESSION_DETAIL_URL,
            headers=_stripe_headers(stripe_secret_key),
        )
    return ManualBillingGateway()


def get_stripe_checkout_configuration_error(ui_mode):
    stripe_secret_key = _stripe_secret_key()
    if not stripe_secret_key:
        return ""
    if not stripe_secret_key.startswith("sk_"):
        return "STRIPE_SECRET_KEY must be a Stripe secret key starting with 'sk_'."
    if ui_mode == "embedded":
        stripe_publishable_key = get_stripe_publishable_key()
        if not stripe_publishable_key:
            return "Stripe embedded checkout requires STRIPE_PUBLISHABLE_KEY to be configured."
        if not stripe_publishable_key.startswith("pk_"):
            return "STRIPE_PUBLISHABLE_KEY must be a Stripe publishable key starting with 'pk_'."
    return ""


def build_checkout_payload(plan, validated_data):
    normalized_selected_product_slugs = normalize_selected_product_slugs(
        plan,
        validated_data.get("product_slugs"),
    )
    origin = _normalize_origin(validated_data.get("origin")) or _default_demo_origin()
    settings_obj = get_billing_settings()
    currency = os.getenv("STRIPE_DEMO_CURRENCY", settings_obj.default_currency).lower()
    buyer_label = "Company" if validated_data["buyer_type"] == "company" else "Individual Officer"
    success_url = _build_demo_return_url(
        origin,
        validated_data.get("success_path") or "/",
        {
            "stripe_demo_status": "success",
            "session_id": "{CHECKOUT_SESSION_ID}",
            "plan_id": str(plan.id),
            "buyer_type": validated_data["buyer_type"],
            "product_slugs": ",".join(normalized_selected_product_slugs),
        },
    )
    cancel_url = _build_demo_return_url(
        origin,
        validated_data.get("cancel_path") or "/",
        {
            "stripe_demo_status": "cancelled",
            "plan_id": str(plan.id),
            "buyer_type": validated_data["buyer_type"],
            "product_slugs": ",".join(normalized_selected_product_slugs),
        },
    )
    amount_cents = int((plan.base_price * Decimal("100")).quantize(Decimal("1")))
    payload = {
        "mode": "subscription",
        "payment_method_types[0]": "card",
        "billing_address_collection": "required",
        "customer_email": validated_data["billing_email"],
        "client_reference_id": f"demo_{plan.id}_{int(timezone.now().timestamp())}",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "metadata[plan_id]": str(plan.id),
        "metadata[plan_name]": plan.name,
        "metadata[buyer_type]": validated_data["buyer_type"],
        "metadata[contact_name]": validated_data["contact_name"],
        "metadata[billing_email]": validated_data["billing_email"],
        "metadata[organization_name]": validated_data.get("organization_name", ""),
        "metadata[billing_cycle]": plan.billing_cycle,
        "metadata[billed_price]": str(plan.base_price),
        "metadata[buyer_label]": buyer_label,
        "metadata[selected_product_slugs]": ",".join(normalized_selected_product_slugs),
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": currency,
        "line_items[0][price_data][unit_amount]": str(amount_cents),
        "line_items[0][price_data][product_data][name]": f"Dokrunch {plan.name}",
    }
    recurring_interval, recurring_interval_count = _recurring_interval_for_plan(plan)
    payload["line_items[0][price_data][recurring][interval]"] = recurring_interval
    if recurring_interval_count and recurring_interval_count > 1:
        payload["line_items[0][price_data][recurring][interval_count]"] = str(recurring_interval_count)
    if validated_data.get("ui_mode") == "embedded":
        payload["ui_mode"] = "embedded"
        payload["redirect_on_completion"] = "never"
        payload.pop("success_url", None)
        payload.pop("cancel_url", None)
    return payload


def record_payment_session(*, gateway, plan, validated_data, gateway_response, created_by=None):
    return PaymentSession.objects.create(
        plan=plan,
        provider=gateway.provider,
        provider_session_id=str(gateway_response.get("id") or ""),
        status=str(gateway_response.get("status") or "created"),
        amount=normalize_amount(gateway_response.get("amount"), plan.base_price),
        currency=str(gateway_response.get("currency") or get_billing_settings().default_currency).upper(),
        request_snapshot=_json_safe(validated_data),
        response_snapshot=_json_safe(gateway_response),
        created_by=created_by,
    )


def create_checkout_session(*, plan, validated_data, created_by=None):
    gateway = get_demo_checkout_gateway()
    payload = build_checkout_payload(plan, validated_data)
    try:
        gateway_response = gateway.create_session(
            plan=plan,
            payload=payload,
            currency=get_billing_settings().default_currency.lower(),
        )
    except Exception as exc:
        raise BillingServiceError(_checkout_error_message(exc, action="create")) from exc
    payment_session = record_payment_session(
        gateway=gateway,
        plan=plan,
        validated_data=validated_data,
        gateway_response=gateway_response,
        created_by=created_by,
    )
    return CheckoutSessionResult(
        plan=plan,
        gateway=gateway,
        gateway_response=gateway_response,
        payment_session=payment_session,
    )


def build_checkout_response(*, checkout_result, ui_mode):
    response_payload = {
        "sessionId": checkout_result.payment_session.provider_session_id,
        "provider": checkout_result.payment_session.provider,
        "paymentSession": checkout_result.payment_session,
    }
    if ui_mode == "embedded" and checkout_result.gateway.provider == "stripe":
        response_payload["clientSecret"] = checkout_result.gateway_response.get("client_secret")
        response_payload["publishableKey"] = get_stripe_publishable_key()
    elif checkout_result.gateway.provider == "stripe":
        response_payload["checkoutUrl"] = checkout_result.gateway_response.get("url")
    return response_payload


def build_manual_session_data(session_id):
    payment_session = PaymentSession.objects.filter(provider_session_id=session_id).select_related("plan").first()
    if payment_session is None:
        raise BillingNotFoundError("Payment session not found.")
    request_snapshot = payment_session.request_snapshot or {}
    return {
        "id": session_id,
        "payment_status": "paid",
        "customer_email": request_snapshot.get("billing_email", ""),
        "payment_intent": f"manual_{session_id}",
        "subscription": f"manual_sub_{session_id}",
        "metadata": {
            "plan_id": str(payment_session.plan_id),
            "buyer_type": request_snapshot.get("buyer_type", "company"),
            "contact_name": request_snapshot.get("contact_name", ""),
            "billing_email": request_snapshot.get("billing_email", ""),
            "organization_name": request_snapshot.get("organization_name", ""),
            "billing_cycle": request_snapshot.get("billing_cycle", payment_session.plan.billing_cycle),
            "billed_price": str(payment_session.amount or payment_session.plan.base_price),
            "selected_product_slugs": request_snapshot.get("product_slugs", []),
        },
    }


def record_demo_checkout_payment(session_data, *, workspace=None, created_by=None):
    metadata = session_data.get("metadata") or {}
    plan = PricingPlan.objects.get(pk=metadata["plan_id"])
    normalized_selected_product_slugs = normalize_selected_product_slugs(
        plan,
        metadata.get("selected_product_slugs") or metadata.get("product_slugs"),
    )
    company_name = str(metadata.get("organization_name") or "").strip()
    contact_name = str(metadata.get("contact_name") or "").strip() or company_name or "Demo Customer"
    billing_email = str(metadata.get("billing_email") or session_data.get("customer_email") or "").strip()

    customer, _ = Customer.objects.update_or_create(
        workspace=workspace,
        email=billing_email or f"{session_data['id']}@demo.local",
        defaults={
            "name": contact_name,
            "billing_email": billing_email,
            "company_name": company_name,
            "customer_type": "business" if metadata.get("buyer_type") == "company" else "individual",
            "created_by": created_by,
        },
    )
    subscription, _ = Subscription.objects.get_or_create(
        customer=customer,
        stripe_subscription_id=str(session_data.get("subscription") or ""),
        defaults={
            "plan": plan,
            "status": "trial",
            "payment_source": "stripe_demo"
            if str(session_data.get("subscription") or "").startswith("sub_")
            else "manual",
            "trial_end_date": timezone.now() + timedelta(days=get_billing_settings().trial_days),
            "current_document_credits": plan.document_credits_per_month,
            "created_by": created_by,
        },
    )
    invoice, created = Invoice.objects.get_or_create(
        stripe_checkout_session_id=session_data["id"],
        defaults={
            "subscription": subscription,
            "invoice_number": _build_demo_invoice_number(session_data["id"]),
            "status": "paid" if session_data.get("payment_status") == "paid" else "sent",
            "issue_date": timezone.now(),
            "due_date": timezone.now(),
            "paid_date": timezone.now() if session_data.get("payment_status") == "paid" else None,
            "subtotal": Decimal(metadata.get("billed_price") or plan.base_price),
            "total_amount": Decimal(metadata.get("billed_price") or plan.base_price),
            "payment_source": "stripe_demo"
            if str(session_data.get("subscription") or "").startswith("sub_")
            else "manual",
            "stripe_payment_intent_id": str(session_data.get("payment_intent") or ""),
            "stripe_payment_status": str(session_data.get("payment_status") or ""),
            "stripe_customer_email": billing_email,
            "created_by": created_by,
        },
    )

    if workspace is not None:
        company_profile = get_workspace_company_profile(workspace)
        WorkspacePlanAssignment.objects.update_or_create(
            workspace=workspace,
            defaults={
                "plan": plan,
                "customer": customer,
                "subscription": subscription,
                "onboarding_type": company_profile.onboarding_type,
                "config_snapshot": build_plan_snapshot(plan, normalized_selected_product_slugs),
                "applied_by": created_by,
                "applied_at": timezone.now(),
            },
        )
        if company_profile.status == "approved":
            activate_workspace_plan(
                workspace,
                plan,
                selected_product_slugs=normalized_selected_product_slugs,
                applied_by=created_by,
            )

    PaymentSession.objects.filter(provider_session_id=session_data["id"]).update(
        customer=customer,
        workspace=workspace,
        status="completed",
        response_snapshot=session_data,
        updated_at=timezone.now(),
    )
    return invoice, created


def confirm_checkout_session(session_id, *, workspace=None, created_by=None):
    payment_session = PaymentSession.objects.filter(provider_session_id=session_id).select_related("plan").first()
    if payment_session is None:
        raise BillingNotFoundError("Payment session not found.")

    if payment_session.provider == "stripe":
        stripe_secret_key = _stripe_secret_key()
        if not stripe_secret_key:
            raise BillingConfigurationError("Stripe demo checkout is not configured. Set STRIPE_SECRET_KEY.")
        gateway = StripeBillingGateway(
            create_url=STRIPE_CHECKOUT_SESSION_URL,
            detail_url=STRIPE_CHECKOUT_SESSION_DETAIL_URL,
            headers=_stripe_headers(stripe_secret_key),
        )
        try:
            session_data = gateway.retrieve_session(session_id)
        except Exception as exc:
            raise BillingServiceError(_checkout_error_message(exc, action="confirm")) from exc
    else:
        session_data = build_manual_session_data(session_id)

    invoice, created = record_demo_checkout_payment(
        session_data,
        workspace=workspace,
        created_by=created_by,
    )
    return invoice, created, payment_session


def get_workspace_subscription(workspace):
    assignment = (
        WorkspacePlanAssignment.objects.select_related("workspace", "plan", "customer", "subscription")
        .filter(workspace=workspace)
        .first()
    )
    if assignment is None:
        raise BillingNotFoundError("Workspace subscription not found.")
    return assignment


def record_webhook_event(provider, payload):
    event_id = str(payload.get("id") or payload.get("event_id") or "")
    event_type = str(payload.get("type") or payload.get("event_type") or "unknown")
    if not event_id:
        raise BillingServiceError("Webhook event id is required.")

    event, created = BillingWebhookEvent.objects.get_or_create(
        provider=provider,
        event_id=event_id,
        defaults={
            "event_type": event_type,
            "payload": payload,
            "processed_at": timezone.now(),
        },
    )
    if not created:
        event.event_type = event_type
        event.payload = payload
        event.processed_at = timezone.now()
        event.save(update_fields=["event_type", "payload", "processed_at"])
    return event, created
