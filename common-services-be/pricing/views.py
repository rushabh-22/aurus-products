import os
import re
import uuid
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import serializers, viewsets, status, permissions
from rest_framework.permissions import BasePermission
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from django.db import transaction
from django.db.models import Count, Sum, Q, F
from django.utils import timezone
from datetime import datetime, timedelta
from decimal import Decimal

from .models import (
    PricingPlan, Customer, Subscription, Invoice,
    PricingSettings, AuditLog, PricingCatalog, ClientPlanAssignment
)
from .billing import (
    calculate_monthly_equivalent,
    calculate_plan_price_for_billing_cycle,
    normalize_billing_cycle,
    sync_assignment_subscription_billing,
)
from .usage import build_usage_payload, get_assignment_for_user, sync_assignment_usage
from .serializers import (
    PricingPlanSerializer, CustomerSerializer, SubscriptionSerializer,
    InvoiceSerializer, PricingSettingsSerializer, AuditLogSerializer,
    PricingDashboardSerializer, PlanComparisonSerializer,
    CustomerAnalyticsSerializer, DetailedPricingPlanSerializer,
    DetailedCustomerSerializer, DetailedSubscriptionSerializer,
    ClientPlanAssignmentSerializer
)
from accounts.models import ClientAccount, LoanOfficerProfile

STRIPE_CHECKOUT_SESSION_URL = "https://api.stripe.com/v1/checkout/sessions"
STRIPE_CHECKOUT_SESSION_DETAIL_URL = "https://api.stripe.com/v1/checkout/sessions/{session_id}"


class DemoCheckoutSessionSerializer(serializers.Serializer):
    BUYER_TYPE_CHOICES = (
        ("company", "Company"),
        ("individual_officer", "Individual Officer"),
    )
    UI_MODE_CHOICES = (
        ("hosted", "Hosted"),
        ("embedded", "Embedded"),
    )

    plan_id = serializers.UUIDField()
    buyer_type = serializers.ChoiceField(choices=BUYER_TYPE_CHOICES)
    billing_cycle = serializers.ChoiceField(
        choices=(
            ("monthly", "Monthly"),
            ("annual", "Annual"),
            ("yearly", "Yearly"),
        ),
        required=False,
        allow_blank=True,
    )
    ui_mode = serializers.ChoiceField(
        choices=UI_MODE_CHOICES,
        required=False,
        default="hosted",
    )
    contact_name = serializers.CharField(max_length=120)
    billing_email = serializers.EmailField()
    organization_name = serializers.CharField(
        max_length=160,
        required=False,
        allow_blank=True,
    )
    origin = serializers.URLField(required=False, allow_blank=True)
    success_path = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default="/",
    )
    cancel_path = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default="/",
    )

    def validate_success_path(self, value):
        return _validate_relative_return_path(value)

    def validate_cancel_path(self, value):
        return _validate_relative_return_path(value)


class ConfirmDemoCheckoutSerializer(serializers.Serializer):
    session_id = serializers.CharField(max_length=255)

    def validate_session_id(self, value):
        session_id = str(value or "").strip()
        if not session_id:
            raise serializers.ValidationError("session_id is required.")
        return session_id


class ApplyOnboardingPlanSerializer(serializers.Serializer):
    ONBOARDING_TYPE_CHOICES = (
        ("organization", "Organization"),
        ("individual", "Individual"),
    )

    plan_id = serializers.UUIDField()
    billing_cycle = serializers.ChoiceField(
        choices=(
            ("monthly", "Monthly"),
            ("annual", "Annual"),
            ("yearly", "Yearly"),
        ),
        required=False,
        allow_blank=True,
    )
    onboarding_type = serializers.ChoiceField(
        choices=ONBOARDING_TYPE_CHOICES,
        required=False,
        default="organization",
    )
    company_name = serializers.CharField(
        max_length=160,
        required=False,
        allow_blank=True,
    )
    contact_name = serializers.CharField(
        max_length=160,
        required=False,
        allow_blank=True,
    )
    billing_email = serializers.EmailField(required=False, allow_blank=True)


def _validate_relative_return_path(value):
    normalized = (value or "/").strip() or "/"
    if not normalized.startswith("/"):
        raise serializers.ValidationError("Return paths must start with '/'.")
    parsed = urlparse(normalized)
    if parsed.scheme or parsed.netloc:
        raise serializers.ValidationError("Return paths must be relative.")
    return normalized


def _normalize_origin(origin):
    if not origin:
        return ""
    parsed = urlparse(str(origin).strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}"


def _allowed_demo_return_origins():
    normalized_origins = []
    for origin in getattr(settings, "CORS_ALLOWED_ORIGINS", []):
        normalized_origin = _normalize_origin(origin)
        if normalized_origin and normalized_origin not in normalized_origins:
            normalized_origins.append(normalized_origin)
    return normalized_origins


def _resolve_demo_origin(request, requested_origin=""):
    allowed_origins = _allowed_demo_return_origins()
    allowed_origin_set = set(allowed_origins)
    candidate_origins = [
        requested_origin,
        request.headers.get("Origin"),
        request.headers.get("Referer"),
    ]

    for candidate in candidate_origins:
        normalized_candidate = _normalize_origin(candidate)
        if normalized_candidate and normalized_candidate in allowed_origin_set:
            return normalized_candidate

    return allowed_origins[0] if allowed_origins else ""


def _append_query_params(url, params):
    parsed_url = urlparse(url)
    query_params = dict(parse_qsl(parsed_url.query, keep_blank_values=True))
    query_params.update(
        {
            key: value
            for key, value in params.items()
            if value is not None and value != ""
        }
    )
    return urlunparse(
        parsed_url._replace(query=urlencode(query_params))
    )


def _build_demo_return_url(origin, path, params):
    base_url = f"{origin}{path}"
    return _append_query_params(base_url, params)


def _get_demo_checkout_plan(plan_id):
    active_catalog = PricingCatalog.get_active_catalog()
    queryset = PricingPlan.objects.filter(is_active=True)
    if active_catalog is not None:
        queryset = queryset.filter(catalog=active_catalog)
    return queryset.filter(pk=plan_id).first()


def _resolve_requested_billing_cycle(requested_cycle, fallback_cycle):
    return normalize_billing_cycle(requested_cycle, default=normalize_billing_cycle(fallback_cycle, default="monthly"))


def _build_checkout_mode(billing_cycle):
    cycle = normalize_billing_cycle(billing_cycle, default="monthly")
    if cycle == "monthly":
        return {"mode": "subscription", "interval": "month", "interval_count": 1}
    if cycle == "quarterly":
        return {"mode": "subscription", "interval": "month", "interval_count": 3}
    if cycle == "yearly":
        return {"mode": "subscription", "interval": "year", "interval_count": 1}
    return {"mode": "payment", "interval": None, "interval_count": None}


def _build_stripe_checkout_payload(plan, validated_data, success_url, cancel_url, *, billing_cycle, billed_price):
    amount_cents = int((billed_price * Decimal("100")).quantize(Decimal("1")))
    checkout_mode = _build_checkout_mode(billing_cycle)
    buyer_label = "Company" if validated_data["buyer_type"] == "company" else "Individual Officer"
    product_name = f"DoKrunch {plan.name}"
    ui_mode = validated_data.get("ui_mode", "hosted")

    payload = {
        "mode": checkout_mode["mode"],
        "payment_method_types[0]": "card",
        "billing_address_collection": "required",
        "customer_email": validated_data["billing_email"],
        "client_reference_id": f"demo_{plan.id}_{int(timezone.now().timestamp())}",
        "metadata[plan_id]": str(plan.id),
        "metadata[plan_name]": plan.name,
        "metadata[billing_cycle]": billing_cycle,
        "metadata[billed_price]": str(billed_price),
        "metadata[buyer_type]": validated_data["buyer_type"],
        "metadata[contact_name]": validated_data["contact_name"],
        "metadata[billing_email]": validated_data["billing_email"],
        "metadata[organization_name]": validated_data.get("organization_name", ""),
        "metadata[buyer_label]": buyer_label,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": os.getenv("STRIPE_DEMO_CURRENCY", "usd").lower(),
        "line_items[0][price_data][unit_amount]": str(amount_cents),
        "line_items[0][price_data][product_data][name]": product_name,
    }

    if ui_mode == "embedded":
        payload["ui_mode"] = "embedded"
        payload["redirect_on_completion"] = "never"
    else:
        payload["success_url"] = success_url
        payload["cancel_url"] = cancel_url

    if checkout_mode["mode"] == "subscription":
        payload["line_items[0][price_data][recurring][interval]"] = checkout_mode["interval"]
        if checkout_mode["interval_count"] and checkout_mode["interval_count"] > 1:
            payload["line_items[0][price_data][recurring][interval_count]"] = str(
                checkout_mode["interval_count"]
            )

    return payload


def _stripe_secret_key():
    return os.getenv("STRIPE_SECRET_KEY", "").strip()


def _stripe_publishable_key():
    return os.getenv("STRIPE_PUBLISHABLE_KEY", "").strip()


def _stripe_configuration_error(ui_mode):
    stripe_secret_key = _stripe_secret_key()
    if not stripe_secret_key:
        return "Stripe demo checkout is not configured. Set STRIPE_SECRET_KEY to a Stripe test secret key."
    if not stripe_secret_key.startswith("sk_"):
        return "STRIPE_SECRET_KEY must be a Stripe secret key starting with 'sk_'."

    if ui_mode == "embedded":
        stripe_publishable_key = _stripe_publishable_key()
        if not stripe_publishable_key:
            return "Stripe embedded checkout requires STRIPE_PUBLISHABLE_KEY to be configured."
        if not stripe_publishable_key.startswith("pk_"):
            return "STRIPE_PUBLISHABLE_KEY must be a Stripe publishable key starting with 'pk_'."

    return ""


def _stripe_headers(stripe_secret_key):
    return {
        "Authorization": f"Bearer {stripe_secret_key}",
    }


def _parse_money_from_cents(value):
    try:
        cents = int(value or 0)
    except (TypeError, ValueError):
        cents = 0
    return (Decimal(cents) / Decimal("100")).quantize(Decimal("0.01"))


def _stripe_timestamp_to_datetime(timestamp_value):
    try:
        timestamp_int = int(timestamp_value)
    except (TypeError, ValueError):
        return timezone.now()

    return datetime.fromtimestamp(timestamp_int, tz=timezone.get_default_timezone())


def _customer_type_for_buyer(buyer_type):
    return "business" if buyer_type == "company" else "individual"


def _build_demo_invoice_number(session_id):
    invoice_prefix = _get_pricing_settings().invoice_prefix or "INV"
    session_fragment = str(session_id or "").replace("-", "").upper()[-8:] or "STRIPE"
    base_value = f"{invoice_prefix}-STRIPE-{session_fragment}"
    candidate = base_value[:50]

    if not Invoice.objects.filter(invoice_number=candidate).exists():
        return candidate

    suffix = 2
    while True:
        suffix_text = f"-{suffix}"
        candidate = f"{base_value[: 50 - len(suffix_text)]}{suffix_text}"
        if not Invoice.objects.filter(invoice_number=candidate).exists():
            return candidate
        suffix += 1


def _create_pricing_audit_log(action_type, description, **relations):
    AuditLog.objects.create(
        action_type=action_type,
        description=description,
        customer=relations.get("customer"),
        subscription=relations.get("subscription"),
        invoice=relations.get("invoice"),
        plan=relations.get("plan"),
        changes=relations.get("changes"),
    )


def _record_demo_checkout_payment(session_data):
    metadata = session_data.get("metadata") or {}
    session_id = str(session_data.get("id") or "").strip()
    payment_status = str(session_data.get("payment_status") or "").strip().lower()
    checkout_status = str(session_data.get("status") or "").strip().lower()

    if not session_id:
        raise serializers.ValidationError("Stripe did not return a checkout session id.")

    existing_invoice = Invoice.objects.filter(stripe_checkout_session_id=session_id).select_related(
        "subscription__customer",
        "subscription__plan",
    ).first()
    if existing_invoice is not None:
        return existing_invoice, True

    if checkout_status != "complete" or payment_status not in {"paid", "no_payment_required"}:
        raise serializers.ValidationError("The Stripe checkout session has not completed payment.")

    plan_id = str(metadata.get("plan_id") or "").strip()
    if not plan_id:
        raise serializers.ValidationError("The Stripe session is missing plan metadata.")

    plan = PricingPlan.objects.filter(pk=plan_id).first()
    if plan is None:
        raise serializers.ValidationError("The plan linked to this Stripe session no longer exists.")

    buyer_type = str(metadata.get("buyer_type") or "company").strip()
    if buyer_type not in {"company", "individual_officer"}:
        buyer_type = "company"

    customer_details = session_data.get("customer_details") or {}
    billing_email = (
        str(metadata.get("billing_email") or "").strip()
        or str(customer_details.get("email") or "").strip()
        or str(session_data.get("customer_email") or "").strip()
    )
    if not billing_email:
        raise serializers.ValidationError("The Stripe session is missing a billing email.")

    contact_name = (
        str(metadata.get("contact_name") or "").strip()
        or str(customer_details.get("name") or "").strip()
        or billing_email.split("@", 1)[0]
    )
    organization_name = str(metadata.get("organization_name") or "").strip()
    amount_subtotal = _parse_money_from_cents(session_data.get("amount_subtotal"))
    amount_tax = _parse_money_from_cents(session_data.get("amount_tax"))
    amount_total = _parse_money_from_cents(session_data.get("amount_total"))
    recorded_at = _stripe_timestamp_to_datetime(session_data.get("created"))
    stripe_subscription_id = str(session_data.get("subscription") or "").strip()
    if amount_subtotal <= Decimal("0.00"):
        amount_subtotal = plan.base_price
    if amount_total <= Decimal("0.00"):
        amount_total = amount_subtotal + amount_tax

    with transaction.atomic():
        customer_defaults = {
            "name": contact_name,
            "company_name": organization_name,
            "customer_type": _customer_type_for_buyer(buyer_type),
            "status": "active",
            "billing_email": billing_email,
        }
        customer, customer_created = Customer.objects.get_or_create(
            email=billing_email,
            defaults=customer_defaults,
        )

        customer_update_fields = []
        if contact_name and customer.name != contact_name:
            customer.name = contact_name
            customer_update_fields.append("name")
        if organization_name and customer.company_name != organization_name:
            customer.company_name = organization_name
            customer_update_fields.append("company_name")
        normalized_customer_type = _customer_type_for_buyer(buyer_type)
        if customer.customer_type != normalized_customer_type:
            customer.customer_type = normalized_customer_type
            customer_update_fields.append("customer_type")
        if customer.status != "active":
            customer.status = "active"
            customer_update_fields.append("status")
        if customer.billing_email != billing_email:
            customer.billing_email = billing_email
            customer_update_fields.append("billing_email")
        if customer_update_fields:
            customer.save(update_fields=list(dict.fromkeys(customer_update_fields + ["updated_at"])))

        subscription = None
        if stripe_subscription_id:
            subscription = Subscription.objects.filter(
                stripe_subscription_id=stripe_subscription_id
            ).select_related("customer", "plan").first()
        if subscription is None:
            subscription = Subscription.objects.filter(
                customer=customer,
                plan=plan,
                status="active",
                payment_source="stripe_demo",
            ).order_by("-created_at").first()

        subscription_created = False
        if subscription is None:
            subscription = Subscription.objects.create(
                customer=customer,
                plan=plan,
                status="active",
                start_date=recorded_at,
                custom_price=amount_subtotal or plan.base_price,
                payment_source="stripe_demo",
                stripe_subscription_id=stripe_subscription_id,
            )
            subscription_created = True
        else:
            subscription_update_fields = []
            if subscription.payment_source != "stripe_demo":
                subscription.payment_source = "stripe_demo"
                subscription_update_fields.append("payment_source")
            if stripe_subscription_id and subscription.stripe_subscription_id != stripe_subscription_id:
                subscription.stripe_subscription_id = stripe_subscription_id
                subscription_update_fields.append("stripe_subscription_id")
            if amount_subtotal and subscription.custom_price != amount_subtotal:
                subscription.custom_price = amount_subtotal
                subscription_update_fields.append("custom_price")
            if subscription.status != "active":
                subscription.status = "active"
                subscription_update_fields.append("status")
            if subscription_update_fields:
                subscription.save(
                    update_fields=list(dict.fromkeys(subscription_update_fields + ["updated_at"]))
                )

        invoice = Invoice.objects.create(
            subscription=subscription,
            invoice_number=_build_demo_invoice_number(session_id),
            status="paid",
            issue_date=recorded_at,
            due_date=recorded_at,
            paid_date=recorded_at,
            subtotal=amount_subtotal,
            tax_amount=amount_tax,
            discount_amount=Decimal("0.00"),
            total_amount=amount_total,
            payment_source="stripe_demo",
            stripe_checkout_session_id=session_id,
            stripe_payment_intent_id=str(session_data.get("payment_intent") or "").strip(),
            stripe_payment_status=payment_status,
            stripe_customer_email=billing_email,
            notes=(
                f"Stripe demo checkout recorded for {contact_name}. "
                f"Buyer type: {buyer_type}. Session: {session_id}."
            ),
        )

        if customer_created:
            _create_pricing_audit_log(
                "customer_created",
                f"Stripe demo customer created for {customer.name}.",
                customer=customer,
            )
        if subscription_created:
            _create_pricing_audit_log(
                "subscription_created",
                f"Stripe demo subscription created for {customer.name} on {plan.name}.",
                customer=customer,
                subscription=subscription,
                plan=plan,
            )
        _create_pricing_audit_log(
            "invoice_created",
            f"Stripe demo invoice {invoice.invoice_number} created for {customer.name}.",
            customer=customer,
            subscription=subscription,
            invoice=invoice,
            plan=plan,
        )
        _create_pricing_audit_log(
            "invoice_paid",
            f"Stripe demo payment received for invoice {invoice.invoice_number}.",
            customer=customer,
            subscription=subscription,
            invoice=invoice,
            plan=plan,
        )

    return invoice, False


def _generate_client_id(company_name):
    base = re.sub(r"[^a-z0-9]+", "", str(company_name or "").lower())
    base = base[:6] if base else "client"
    for _ in range(10):
        suffix = uuid.uuid4().hex[:6]
        candidate = f"{base}{suffix}"
        if not ClientAccount.objects.filter(client_id=candidate).exists():
            return candidate
    return uuid.uuid4().hex[:12]


def _build_plan_config_snapshot(plan, *, billing_cycle=None, base_price=None):
    feature_rows = plan.get_configured_plan_features(include_hidden=False)
    resolved_billing_cycle = _resolve_requested_billing_cycle(billing_cycle, getattr(plan, "billing_cycle", "monthly"))
    resolved_base_price = (
        Decimal(str(base_price)).quantize(Decimal("0.01"))
        if base_price is not None
        else Decimal(str(plan.base_price)).quantize(Decimal("0.01"))
    )
    return {
        "planId": str(plan.id),
        "planName": plan.name,
        "planType": plan.plan_type,
        "billingCycle": resolved_billing_cycle,
        "sourceBillingCycle": plan.billing_cycle,
        "basePrice": str(resolved_base_price),
        "monthlyEquivalentPrice": str(
            calculate_monthly_equivalent(resolved_base_price, resolved_billing_cycle)
        ),
        "limits": {
            "max_users": plan.max_users,
            "max_loan_applications": plan.max_loan_applications,
            "max_storage_gb": plan.max_storage_gb,
            "api_calls_per_month": plan.api_calls_per_month,
        },
        "features": {
            "api_access": bool(plan.api_access or plan.api_calls_per_month > 0),
            "advanced_analytics": plan.advanced_analytics,
            "priority_support": plan.priority_support,
            "white_label": plan.white_label,
            "custom_integrations": plan.custom_integrations,
        },
        "featureRows": feature_rows,
    }


def _resolve_company_name(user, explicit_company_name="", onboarding_type="organization"):
    if explicit_company_name:
        return explicit_company_name.strip()

    if user.client_id:
        client_account = ClientAccount.objects.filter(client_id=user.client_id).only("name").first()
        if client_account and client_account.name:
            return client_account.name

    try:
        profile = user.loan_officer_profile
    except LoanOfficerProfile.DoesNotExist:
        profile = None

    if profile and profile.company_name:
        return profile.company_name.strip()

    full_name = f"{user.first_name} {user.last_name}".strip()
    if onboarding_type == "individual":
        fallback_name = full_name or user.email.split("@", 1)[0]
        return f"{fallback_name} Workspace".strip()

    return full_name or user.email.split("@", 1)[0]


def _resolve_contact_name(user, explicit_contact_name=""):
    if explicit_contact_name:
        return explicit_contact_name.strip()
    full_name = f"{user.first_name} {user.last_name}".strip()
    return full_name or user.email.split("@", 1)[0]


def _ensure_client_account(user, company_name, onboarding_type):
    client_account = None
    if user.client_id:
        client_account = ClientAccount.objects.filter(client_id=user.client_id).first()

    if client_account is None:
        client_account = ClientAccount.objects.create(
            client_id=_generate_client_id(company_name),
            name=company_name,
            logo_url=user.company_logo or None,
            user_limit=1,
            is_active=True,
            verification_status="approved" if onboarding_type == "individual" else "pending",
            verified_at=timezone.now() if onboarding_type == "individual" else None,
        )
        user.client_id = client_account.client_id
        user.save(update_fields=["client_id", "updated_at"])
    else:
        update_fields = []
        if company_name and client_account.name != company_name:
            client_account.name = company_name
            update_fields.append("name")
        if user.company_logo and client_account.logo_url != user.company_logo:
            client_account.logo_url = user.company_logo
            update_fields.append("logo_url")
        if update_fields:
            client_account.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

    return client_account


def _approve_client_account(client_account):
    update_fields = []
    if client_account.verification_status != "approved":
        client_account.verification_status = "approved"
        update_fields.append("verification_status")
    if client_account.verified_at is None:
        client_account.verified_at = timezone.now()
        update_fields.append("verified_at")
    if not client_account.is_active:
        client_account.is_active = True
        update_fields.append("is_active")
    if update_fields:
        client_account.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))


def _approve_loan_officer_profile(user, company_name=""):
    try:
        profile = user.loan_officer_profile
    except LoanOfficerProfile.DoesNotExist:
        return None

    update_fields = []
    if company_name and profile.company_name != company_name:
        profile.company_name = company_name
        update_fields.append("company_name")
    if profile.verification_status != "approved":
        profile.verification_status = "approved"
        update_fields.append("verification_status")
    if profile.verified_at is None:
        profile.verified_at = timezone.now()
        update_fields.append("verified_at")
    if update_fields:
        profile.save(update_fields=update_fields)
    return profile


def _upsert_customer_for_user(user, *, company_name, onboarding_type, contact_name, billing_email):
    customer_defaults = {
        "name": contact_name,
        "company_name": company_name,
        "customer_type": "business" if onboarding_type == "organization" else "individual",
        "status": "active",
        "billing_email": billing_email,
    }
    customer, _ = Customer.objects.get_or_create(
        email=billing_email,
        defaults=customer_defaults,
    )

    update_fields = []
    if customer.name != contact_name:
        customer.name = contact_name
        update_fields.append("name")
    if customer.company_name != company_name:
        customer.company_name = company_name
        update_fields.append("company_name")
    customer_type = "business" if onboarding_type == "organization" else "individual"
    if customer.customer_type != customer_type:
        customer.customer_type = customer_type
        update_fields.append("customer_type")
    if customer.billing_email != billing_email:
        customer.billing_email = billing_email
        update_fields.append("billing_email")
    if customer.status != "active":
        customer.status = "active"
        update_fields.append("status")
    if update_fields:
        customer.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

    return customer


def _apply_onboarding_plan_to_account(
    *,
    user,
    plan,
    onboarding_type,
    company_name,
    contact_name,
    billing_email,
    billing_cycle=None,
    billed_price=None,
):
    client_account = _ensure_client_account(user, company_name, onboarding_type)
    customer = _upsert_customer_for_user(
        user,
        company_name=company_name,
        onboarding_type=onboarding_type,
        contact_name=contact_name,
        billing_email=billing_email,
    )

    now = timezone.now()
    resolved_billing_cycle = _resolve_requested_billing_cycle(
        billing_cycle,
        getattr(plan, "billing_cycle", "monthly"),
    )
    resolved_billed_price = (
        Decimal(str(billed_price)).quantize(Decimal("0.01"))
        if billed_price is not None
        else Decimal(str(plan.base_price)).quantize(Decimal("0.01"))
    )
    assignment = ClientPlanAssignment.objects.select_related(
        "subscription", "plan", "customer"
    ).filter(client_account=client_account).first()

    subscription = assignment.subscription if assignment else None
    if subscription is None:
        subscription = Subscription.objects.filter(
            customer=customer,
            payment_source="manual",
        ).order_by("-created_at").first()

    if subscription is None:
        subscription = Subscription.objects.create(
            customer=customer,
            plan=plan,
            status="trial",
            start_date=now,
            custom_price=resolved_billed_price,
            payment_source="manual",
            current_users=1 if onboarding_type == "individual" else 0,
            current_storage_gb=0,
            current_storage_bytes=0,
            current_loan_applications=0,
            current_api_calls=0,
            created_by=user,
        )
        _create_pricing_audit_log(
            "subscription_created",
            f"Onboarding subscription created for {client_account.name} on {plan.name}.",
            customer=customer,
            subscription=subscription,
            plan=plan,
        )
    else:
        update_fields = []
        if subscription.customer_id != customer.id:
            subscription.customer = customer
            update_fields.append("customer")
        if subscription.plan_id != plan.id:
            subscription.plan = plan
            update_fields.append("plan")
        if subscription.status != "trial":
            subscription.status = "trial"
            update_fields.append("status")
        if subscription.custom_price != resolved_billed_price:
            subscription.custom_price = resolved_billed_price
            update_fields.append("custom_price")
        if subscription.payment_source != "manual":
            subscription.payment_source = "manual"
            update_fields.append("payment_source")
        if subscription.start_date is None:
            subscription.start_date = now
            update_fields.append("start_date")
        if onboarding_type == "individual" and subscription.current_users != 1:
            subscription.current_users = 1
            update_fields.append("current_users")
        if update_fields:
            subscription.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

    plan_snapshot = _build_plan_config_snapshot(
        plan,
        billing_cycle=resolved_billing_cycle,
        base_price=resolved_billed_price,
    )
    client_account.user_limit = max(1, plan.max_users)
    client_account.is_active = True
    client_account.save(update_fields=["user_limit", "is_active", "updated_at"])
    user.refresh_from_db(fields=["client_id"])

    if assignment is None:
        assignment = ClientPlanAssignment.objects.create(
            client_account=client_account,
            plan=plan,
            customer=customer,
            subscription=subscription,
            onboarding_type=onboarding_type,
            config_snapshot=plan_snapshot,
            applied_by=user,
            applied_at=now,
        )
    else:
        assignment.plan = plan
        assignment.customer = customer
        assignment.subscription = subscription
        assignment.onboarding_type = onboarding_type
        assignment.config_snapshot = plan_snapshot
        assignment.applied_by = user
        assignment.applied_at = now
        assignment.save()

    sync_assignment_subscription_billing(assignment)
    sync_assignment_usage(assignment)

    _create_pricing_audit_log(
        "subscription_updated",
        f"Plan {plan.name} applied to {client_account.name} during onboarding.",
        customer=customer,
        subscription=subscription,
        plan=plan,
        changes=plan_snapshot,
    )

    return assignment


class IsDokrunchAdminPermission(BasePermission):
    message = "Only dokrunch_admin users can modify pricing data."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and hasattr(request.user, 'roles')
            and request.user.roles.filter(name='dokrunch_admin').exists()
        )


class PricingPlanViewSet(viewsets.ModelViewSet):
    """ViewSet for managing pricing plans"""
    queryset = PricingPlan.objects.select_related("catalog").prefetch_related("feature_values__feature")
    serializer_class = PricingPlanSerializer
    permission_classes = [permissions.IsAuthenticated, IsDokrunchAdminPermission]

    def get_permissions(self):
        # Keep pricing plans publicly readable for frontend landing pages.
        if self.action in ['list', 'retrieve', 'active', 'featured']:
            return [permissions.AllowAny()]
        return [permission() for permission in self.permission_classes]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return DetailedPricingPlanSerializer
        return PricingPlanSerializer

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        serializer.save(
            created_by=getattr(self.get_object(), 'created_by', self.request.user)
        )

    def _active_catalog_queryset(self):
        active_catalog = PricingCatalog.get_active_catalog()
        queryset = self.queryset.filter(is_active=True)
        if active_catalog is not None:
            return queryset.filter(catalog=active_catalog).order_by("display_order", "base_price", "name")
        return queryset.order_by("display_order", "base_price", "name")
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active pricing plans"""
        plans = self._active_catalog_queryset()
        serializer = self.get_serializer(plans, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def featured(self, request):
        """Get featured pricing plans"""
        plans = self._active_catalog_queryset().filter(is_featured=True)
        serializer = self.get_serializer(plans, many=True)
        return Response(serializer.data)


class CustomerViewSet(viewsets.ModelViewSet):
    """ViewSet for managing customers"""
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return DetailedCustomerSerializer
        return CustomerSerializer
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active customers"""
        customers = self.queryset.filter(status='active')
        serializer = self.get_serializer(customers, many=True)
        return Response(serializer.data)


class SubscriptionViewSet(viewsets.ModelViewSet):
    """ViewSet for managing subscriptions"""
    queryset = Subscription.objects.all()
    serializer_class = SubscriptionSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return DetailedSubscriptionSerializer
        return SubscriptionSerializer
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active subscriptions"""
        subscriptions = self.queryset.filter(status='active')
        serializer = self.get_serializer(subscriptions, many=True)
        return Response(serializer.data)


class InvoiceViewSet(viewsets.ModelViewSet):
    """ViewSet for managing invoices"""
    queryset = Invoice.objects.all()
    serializer_class = InvoiceSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    @action(detail=False, methods=['get'])
    def pending(self, request):
        """Get all pending invoices"""
        invoices = self.queryset.filter(status__in=['draft', 'sent'])
        serializer = self.get_serializer(invoices, many=True)
        return Response(serializer.data)


class PricingSettingsViewSet(viewsets.ModelViewSet):
    """ViewSet for managing pricing settings"""
    queryset = PricingSettings.objects.all()
    serializer_class = PricingSettingsSerializer
    permission_classes = [permissions.IsAuthenticated, IsDokrunchAdminPermission]
    
    def get_queryset(self):
        # Ensure only one settings instance exists
        if not PricingSettings.objects.exists():
            PricingSettings.objects.create()
        return PricingSettings.objects.all()

    def perform_create(self, serializer):
        serializer.save(updated_by=self.request.user)

    def perform_update(self, serializer):
        serializer.save(updated_by=self.request.user)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """ViewSet for viewing audit logs"""
    queryset = AuditLog.objects.all()
    serializer_class = AuditLogSerializer
    permission_classes = [permissions.IsAuthenticated]


class PricingDashboardViewSet(viewsets.ViewSet):
    """ViewSet for pricing dashboard data"""
    permission_classes = [permissions.IsAuthenticated]
    
    def list(self, request):
        """Get dashboard data"""
        # Calculate basic metrics
        total_customers = Customer.objects.count()
        active_subscriptions = Subscription.objects.filter(status='active').count()
        
        # Calculate revenue
        total_revenue = Invoice.objects.filter(status='paid').aggregate(
            total=Sum('total_amount')
        )['total'] or Decimal('0.00')
        
        dashboard_data = {
            'total_customers': total_customers,
            'active_subscriptions': active_subscriptions,
            'total_revenue': total_revenue,
            'monthly_revenue': Decimal('0.00'),
            'pending_invoices': 0,
            'overdue_invoices': 0,
            'trial_subscriptions': 0,
            'popular_plan': 'None',
            'revenue_by_plan': {},
            'monthly_revenue_trend': [],
        }
        
        serializer = PricingDashboardSerializer(dashboard_data)
        return Response(serializer.data)


def _build_cycle_discount_label(cycle_label, percent, custom_label):
    if isinstance(custom_label, str) and custom_label.strip():
        return custom_label.strip()
    if isinstance(percent, (int, float)) and percent > 0:
        return f"{cycle_label} ({percent}% off)"
    if percent is not None:
        try:
            percent_value = float(percent)
            if percent_value > 0:
                return f"{cycle_label} ({percent_value}% off)"
        except (TypeError, ValueError):
            pass
    return cycle_label


def _get_pricing_settings():
    instance = PricingSettings.objects.first()
    if instance is None:
        instance = PricingSettings.objects.create()
    return instance


def _get_next_catalog_change_at(now=None):
    current_time = now or timezone.now()
    current_date = current_time.date()
    candidate_dates = set()

    catalogs = PricingCatalog.objects.filter(is_active=True)
    for catalog in catalogs:
        if catalog.start_date and catalog.start_date > current_date:
            candidate_dates.add(catalog.start_date)
        if catalog.end_date and catalog.end_date >= current_date:
            candidate_dates.add(catalog.end_date + timedelta(days=1))

    for candidate_date in sorted(candidate_dates):
        previous_catalog = PricingCatalog.get_active_catalog(candidate_date - timedelta(days=1))
        next_catalog = PricingCatalog.get_active_catalog(candidate_date)

        previous_catalog_id = previous_catalog.pk if previous_catalog else None
        next_catalog_id = next_catalog.pk if next_catalog else None
        if previous_catalog_id == next_catalog_id:
            continue

        candidate_dt = timezone.make_aware(
            datetime.combine(candidate_date, datetime.min.time()),
            timezone.get_default_timezone(),
        )
        if candidate_dt > current_time:
            return candidate_dt

    return None


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def subscription_billing(request):
    """Get pricing plan data used by frontend subscription management modal."""
    pricing_settings = _get_pricing_settings()
    active_catalog = PricingCatalog.get_active_catalog()
    plans = PricingPlan.objects.filter(is_active=True).select_related("catalog").prefetch_related("feature_values__feature")
    if active_catalog is not None:
        plans = plans.filter(catalog=active_catalog)
    plans = plans.order_by("display_order", "base_price", "name")
    serialized_plans = PricingPlanSerializer(plans, many=True)
    next_change_at = _get_next_catalog_change_at()

    payload = {
        "plans": serialized_plans.data,
        "catalog": {
            "id": str(active_catalog.id) if active_catalog else None,
            "name": active_catalog.name if active_catalog else "",
            "isDefault": bool(active_catalog.is_default) if active_catalog else False,
            "startDate": active_catalog.start_date if active_catalog else None,
            "endDate": active_catalog.end_date if active_catalog else None,
        },
        "nextChangeAt": next_change_at.isoformat() if next_change_at else None,
        "managePlan": {
            "headerTitle": (
                active_catalog.manage_plan_header_title
                if active_catalog and active_catalog.manage_plan_header_title
                else pricing_settings.manage_plan_header_title or "Manage your subscription"
            ),
            "headerSubtitle": (
                active_catalog.manage_plan_header_subtitle
                if active_catalog and active_catalog.manage_plan_header_subtitle
                else pricing_settings.manage_plan_header_subtitle
            ),
            "cycleDiscounts": {
                "monthly": {
                    "percent": pricing_settings.manage_plan_monthly_discount_percent,
                    "label": _build_cycle_discount_label(
                        "Monthly",
                        pricing_settings.manage_plan_monthly_discount_percent,
                        pricing_settings.manage_plan_monthly_discount_label
                    ),
                },
                "annual": {
                    "percent": pricing_settings.manage_plan_yearly_discount_percent,
                    "label": _build_cycle_discount_label(
                        "Annual",
                        pricing_settings.manage_plan_yearly_discount_percent,
                        pricing_settings.manage_plan_yearly_discount_label
                    ),
                },
            },
        },
    }

    if request.user and request.user.is_authenticated:
        assignment = get_assignment_for_user(request.user)
        if assignment is not None:
            payload.update(build_usage_payload(assignment))

    return Response(payload)


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def apply_onboarding_plan(request):
    serializer = ApplyOnboardingPlanSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    plan = _get_demo_checkout_plan(serializer.validated_data["plan_id"])
    if plan is None:
        return Response(
            {"detail": "The selected plan is not available."},
            status=status.HTTP_404_NOT_FOUND,
        )

    pricing_settings = _get_pricing_settings()
    selected_billing_cycle = _resolve_requested_billing_cycle(
        serializer.validated_data.get("billing_cycle"),
        getattr(plan, "billing_cycle", "monthly"),
    )
    selected_billed_price = calculate_plan_price_for_billing_cycle(
        plan,
        selected_billing_cycle,
        pricing_settings=pricing_settings,
    )
    onboarding_type = serializer.validated_data.get("onboarding_type", "organization")
    billing_email = serializer.validated_data.get("billing_email") or request.user.email
    company_name = _resolve_company_name(
        request.user,
        explicit_company_name=serializer.validated_data.get("company_name", ""),
        onboarding_type=onboarding_type,
    )
    contact_name = _resolve_contact_name(
        request.user,
        explicit_contact_name=serializer.validated_data.get("contact_name", ""),
    )

    with transaction.atomic():
        assignment = _apply_onboarding_plan_to_account(
            user=request.user,
            plan=plan,
            onboarding_type=onboarding_type,
            company_name=company_name,
            contact_name=contact_name,
            billing_email=billing_email,
            billing_cycle=selected_billing_cycle,
            billed_price=selected_billed_price,
        )

    request.user.refresh_from_db()
    assignment.refresh_from_db()

    from accounts.view_helpers import get_user_data

    return Response(
        {
            "message": f"Plan {plan.name} applied successfully.",
            "assignment": ClientPlanAssignmentSerializer(assignment).data,
            "user": get_user_data(request.user, include_loan_detail=False),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def create_demo_checkout_session(request):
    serializer = DemoCheckoutSessionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    ui_mode = serializer.validated_data.get("ui_mode", "hosted")
    stripe_configuration_error = _stripe_configuration_error(ui_mode)
    if stripe_configuration_error:
        return Response(
            {"detail": stripe_configuration_error},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    stripe_secret_key = _stripe_secret_key()

    plan = _get_demo_checkout_plan(serializer.validated_data["plan_id"])
    if plan is None:
        return Response(
            {"detail": "The selected plan is not available for demo checkout."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if plan.base_price <= Decimal("0.00"):
        return Response(
            {"detail": "The selected plan does not have a billable demo price."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    pricing_settings = _get_pricing_settings()
    selected_billing_cycle = _resolve_requested_billing_cycle(
        serializer.validated_data.get("billing_cycle"),
        getattr(plan, "billing_cycle", "monthly"),
    )
    selected_billed_price = calculate_plan_price_for_billing_cycle(
        plan,
        selected_billing_cycle,
        pricing_settings=pricing_settings,
    )
    if selected_billed_price <= Decimal("0.00"):
        return Response(
            {"detail": "The selected billing cycle does not produce a billable demo price."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    demo_origin = _resolve_demo_origin(
        request,
        serializer.validated_data.get("origin", ""),
    )
    if not demo_origin:
        return Response(
            {"detail": "A valid frontend origin is required for the Stripe demo redirect."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    success_url = _build_demo_return_url(
        demo_origin,
        serializer.validated_data["success_path"],
        {
            "stripe_demo_status": "success",
            "session_id": "{CHECKOUT_SESSION_ID}",
            "plan_id": str(plan.id),
            "buyer_type": serializer.validated_data["buyer_type"],
        },
    )
    cancel_url = _build_demo_return_url(
        demo_origin,
        serializer.validated_data["cancel_path"],
        {
            "stripe_demo_status": "cancelled",
            "plan_id": str(plan.id),
            "buyer_type": serializer.validated_data["buyer_type"],
        },
    )

    payload = _build_stripe_checkout_payload(
        plan,
        serializer.validated_data,
        success_url,
        cancel_url,
        billing_cycle=selected_billing_cycle,
        billed_price=selected_billed_price,
    )

    try:
        stripe_response = requests.post(
            STRIPE_CHECKOUT_SESSION_URL,
            data=payload,
            headers=_stripe_headers(stripe_secret_key),
            timeout=15,
        )
        stripe_response.raise_for_status()
        stripe_data = stripe_response.json()
    except requests.HTTPError:
        try:
            error_message = stripe_response.json().get("error", {}).get("message")
        except ValueError:
            error_message = ""
        return Response(
            {
                "detail": error_message or "Stripe could not create the demo checkout session."
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except requests.RequestException:
        return Response(
            {"detail": "Unable to reach Stripe to create the demo checkout session."},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    response_payload = {
        "sessionId": stripe_data.get("id"),
        "buyerType": serializer.validated_data["buyer_type"],
        "uiMode": ui_mode,
        "plan": {
            "id": str(plan.id),
            "name": plan.name,
            "billingCycle": selected_billing_cycle,
            "basePrice": str(selected_billed_price),
            "monthlyEquivalentPrice": str(
                calculate_monthly_equivalent(selected_billed_price, selected_billing_cycle)
            ),
        },
    }

    if ui_mode == "embedded":
        client_secret = stripe_data.get("client_secret")
        if not client_secret:
            return Response(
                {"detail": "Stripe did not return an embedded checkout client secret."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        response_payload["clientSecret"] = client_secret
        response_payload["publishableKey"] = _stripe_publishable_key()
    else:
        checkout_url = stripe_data.get("url")
        if not checkout_url:
            return Response(
                {"detail": "Stripe did not return a checkout URL."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        response_payload["checkoutUrl"] = checkout_url

    return Response(response_payload, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def confirm_demo_checkout_session(request):
    serializer = ConfirmDemoCheckoutSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    stripe_secret_key = _stripe_secret_key()
    if not stripe_secret_key:
        return Response(
            {
                "detail": "Stripe demo checkout is not configured. Set STRIPE_SECRET_KEY to a Stripe test secret key."
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    session_id = serializer.validated_data["session_id"]

    try:
        stripe_response = requests.get(
            STRIPE_CHECKOUT_SESSION_DETAIL_URL.format(session_id=session_id),
            headers=_stripe_headers(stripe_secret_key),
            timeout=15,
        )
        stripe_response.raise_for_status()
        stripe_data = stripe_response.json()
    except requests.HTTPError:
        try:
            error_message = stripe_response.json().get("error", {}).get("message")
        except ValueError:
            error_message = ""
        return Response(
            {
                "detail": error_message or "Stripe could not retrieve the checkout session."
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except requests.RequestException:
        return Response(
            {"detail": "Unable to reach Stripe to confirm the demo checkout session."},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    try:
        invoice, already_recorded = _record_demo_checkout_payment(stripe_data)
    except serializers.ValidationError as exc:
        return Response(
            {"detail": exc.detail[0] if isinstance(exc.detail, list) else exc.detail},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(
        {
            "savedToAdmin": True,
            "alreadyRecorded": already_recorded,
            "invoice": {
                "id": str(invoice.id),
                "invoiceNumber": invoice.invoice_number,
                "status": invoice.status,
                "totalAmount": str(invoice.total_amount),
                "paymentSource": invoice.payment_source,
                "paidDate": invoice.paid_date.isoformat() if invoice.paid_date else None,
            },
            "customer": {
                "id": str(invoice.subscription.customer.id),
                "name": invoice.subscription.customer.name,
                "email": invoice.subscription.customer.email,
            },
            "subscription": {
                "id": str(invoice.subscription.id),
                "status": invoice.subscription.status,
                "planName": invoice.subscription.plan.name,
            },
        },
        status=status.HTTP_200_OK,
    )
