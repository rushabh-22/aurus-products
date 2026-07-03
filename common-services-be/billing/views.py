from django.db.models import Case, Count, IntegerField, Q, Value, When
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from accounts.legacy_views import _serialize_user as serialize_legacy_user
from notifications.services import emit_notification_event
from products.services import ProductAccessError, normalize_product_slug, resolve_workspace_membership
from workspaces.models import WorkspaceMembership

from .models import PricingPlan
from .serializers import PaymentSessionSerializer, PricingPlanSerializer, WorkspacePlanAssignmentSerializer
from .services import (
    BillingConfigurationError,
    BillingEligibilityError,
    BillingNotFoundError,
    BillingServiceError,
    apply_plan_to_workspace,
    build_checkout_response,
    create_checkout_session,
    get_stripe_checkout_configuration_error,
    get_workspace_company_profile,
    get_billing_settings,
    get_workspace_subscription,
    record_webhook_event,
)


class ApplyOnboardingPlanSerializer(serializers.Serializer):
    plan_id = serializers.UUIDField()
    workspace_id = serializers.UUIDField()
    product_slugs = serializers.ListField(
        child=serializers.SlugField(),
        required=False,
        allow_empty=False,
    )
    onboarding_type = serializers.ChoiceField(
        choices=(("organization", "Organization"), ("individual", "Individual")),
        required=False,
    )
    company_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    contact_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    billing_email = serializers.EmailField(required=False, allow_blank=True)


class DemoCheckoutSessionSerializer(serializers.Serializer):
    plan_id = serializers.UUIDField()
    product_slugs = serializers.ListField(
        child=serializers.SlugField(),
        required=False,
        allow_empty=False,
    )
    buyer_type = serializers.ChoiceField(
        choices=(
            ("company", "Company"),
            ("individual", "Individual"),
            ("individual_officer", "Individual Officer"),
        )
    )
    contact_name = serializers.CharField(max_length=120)
    billing_email = serializers.EmailField()
    organization_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    success_path = serializers.CharField(required=False, allow_blank=True, default="/")
    cancel_path = serializers.CharField(required=False, allow_blank=True, default="/")
    origin = serializers.URLField(required=False, allow_blank=True)
    ui_mode = serializers.ChoiceField(
        choices=(("hosted", "Hosted"), ("embedded", "Embedded")),
        required=False,
        default="hosted",
    )

    def validate_buyer_type(self, value):
        if value == "individual_officer":
            return "individual"
        return value


class ConfirmDemoCheckoutSerializer(serializers.Serializer):
    session_id = serializers.CharField(max_length=255)
    workspace_id = serializers.UUIDField(required=False)


def _default_workspace_id_for_user(user):
    membership = (
        WorkspaceMembership.objects.filter(user=user, is_active=True)
        .annotate(
            membership_rank=Case(
                When(membership_type="owner", then=Value(0)),
                When(membership_type="admin", then=Value(1)),
                default=Value(2),
                output_field=IntegerField(),
            )
        )
        .order_by("membership_rank", "created_at")
        .first()
    )
    return str(membership.workspace_id) if membership is not None else ""


def _normalize_apply_plan_payload(request):
    payload = request.data.copy()
    raw_workspace_id = payload.get("workspace_id")
    if raw_workspace_id:
        try:
            serializers.UUIDField().to_internal_value(raw_workspace_id)
            return payload
        except serializers.ValidationError:
            pass

    default_workspace_id = _default_workspace_id_for_user(request.user)
    if default_workspace_id:
        payload["workspace_id"] = default_workspace_id
    return payload


def _serializer_error_detail(errors):
    details = []
    for field, messages in errors.items():
        if isinstance(messages, (list, tuple)):
            rendered = ", ".join(str(message) for message in messages)
        else:
            rendered = str(messages)
        details.append(f"{field}: {rendered}")
    return "; ".join(details) or "Invalid request."


def _parse_product_slugs(request):
    values = (
        request.query_params.getlist("product_slug")
        + request.query_params.getlist("product_slugs")
        + request.query_params.getlist("product_slugs[]")
    )
    normalized_slugs = []
    seen = set()
    for value in values:
        for raw_slug in str(value or "").split(","):
            slug = normalize_product_slug(raw_slug)
            if not slug or slug in seen:
                continue
            normalized_slugs.append(slug)
            seen.add(slug)
    return normalized_slugs


def _filter_queryset_for_products(queryset, product_slugs):
    if not product_slugs:
        return queryset
    return queryset.filter(
        plan_products__product__slug__in=product_slugs,
        plan_products__is_enabled=True,
    ).annotate(
        matched_product_count=Count(
            "plan_products__product",
            filter=Q(
                plan_products__product__slug__in=product_slugs,
                plan_products__is_enabled=True,
            ),
            distinct=True,
        )
    ).filter(matched_product_count=len(product_slugs))


@api_view(["GET"])
@permission_classes([AllowAny])
def list_active_plans(request):
    queryset = PricingPlan.objects.filter(is_active=True)
    queryset = _filter_queryset_for_products(queryset, _parse_product_slugs(request))
    queryset = queryset.prefetch_related("plan_products__product").distinct().order_by("name")
    response = Response(PricingPlanSerializer(queryset, many=True).data)
    response["Cache-Control"] = "no-store, max-age=0"
    response["Pragma"] = "no-cache"
    return response


@api_view(["GET"])
@permission_classes([AllowAny])
def list_featured_plans(request):
    queryset = PricingPlan.objects.filter(is_active=True, is_featured=True)
    queryset = _filter_queryset_for_products(queryset, _parse_product_slugs(request))
    queryset = queryset.prefetch_related("plan_products__product").distinct().order_by("name")
    response = Response(PricingPlanSerializer(queryset, many=True).data)
    response["Cache-Control"] = "no-store, max-age=0"
    response["Pragma"] = "no-cache"
    return response


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def apply_onboarding_plan(request):
    serializer = ApplyOnboardingPlanSerializer(data=_normalize_apply_plan_payload(request))
    if not serializer.is_valid():
        return Response(
            {"detail": _serializer_error_detail(serializer.errors), "errors": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )
    validated = serializer.validated_data

    try:
        membership = resolve_workspace_membership(request.user, validated["workspace_id"])
        workspace = membership.workspace
        company_profile = get_workspace_company_profile(workspace)
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    except BillingEligibilityError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    plan = get_object_or_404(PricingPlan, pk=validated["plan_id"], is_active=True)
    resolved_onboarding_type = validated.get("onboarding_type") or company_profile.onboarding_type
    if resolved_onboarding_type != company_profile.onboarding_type:
        return Response(
            {"detail": "The requested onboarding type does not match the workspace onboarding profile."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    company_name = validated.get("company_name") or company_profile.display_name or workspace.name
    contact_name = validated.get("contact_name") or request.user.full_name() or request.user.email
    billing_email = validated.get("billing_email") or request.user.email

    assignment = apply_plan_to_workspace(
        workspace=workspace,
        plan=plan,
        onboarding_type=resolved_onboarding_type,
        company_name=company_name,
        contact_name=contact_name,
        billing_email=billing_email,
        settings_obj=get_billing_settings(),
        applied_by=request.user,
        selected_product_slugs=validated.get("product_slugs"),
    )
    emit_notification_event(
        workspace=workspace,
        recipient=request.user,
        code="plan_assigned",
        sender=request.user,
        context={
            "company_name": company_name,
            "plan_name": plan.name,
            "workspace_name": workspace.name,
        },
    )
    response_payload = WorkspacePlanAssignmentSerializer(assignment).data
    product_slugs = validated.get("product_slugs") or []
    response_payload["user"] = serialize_legacy_user(
        request.user,
        product_slug=product_slugs[0] if product_slugs else None,
    )
    return Response(response_payload, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def workspace_subscription_detail(request, workspace_id):
    try:
        membership = resolve_workspace_membership(request.user, workspace_id)
        assignment = get_workspace_subscription(membership.workspace)
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    except BillingNotFoundError as exc:
        return Response(None, status=status.HTTP_200_OK)
    return Response(WorkspacePlanAssignmentSerializer(assignment).data, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([AllowAny])
def create_demo_checkout_session(request):
    serializer = DemoCheckoutSessionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    plan = get_object_or_404(PricingPlan, pk=serializer.validated_data["plan_id"], is_active=True)
    configuration_error = get_stripe_checkout_configuration_error(serializer.validated_data.get("ui_mode"))
    if configuration_error:
        return Response({"detail": configuration_error}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    try:
        checkout_result = create_checkout_session(
            plan=plan,
            validated_data=serializer.validated_data,
            created_by=request.user if getattr(request, "user", None) and request.user.is_authenticated else None,
        )
    except BillingEligibilityError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except BillingServiceError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    response_payload = build_checkout_response(
        checkout_result=checkout_result,
        ui_mode=serializer.validated_data.get("ui_mode"),
    )
    response_payload["buyerType"] = serializer.validated_data["buyer_type"]
    response_payload["uiMode"] = serializer.validated_data.get("ui_mode")
    response_payload["plan"] = PricingPlanSerializer(plan).data
    response_payload["paymentSession"] = PaymentSessionSerializer(checkout_result.payment_session).data
    return Response(response_payload, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([AllowAny])
def confirm_demo_checkout_session(request):
    serializer = ConfirmDemoCheckoutSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    workspace = None
    if serializer.validated_data.get("workspace_id") and getattr(request, "user", None) and request.user.is_authenticated:
        try:
            membership = resolve_workspace_membership(request.user, serializer.validated_data["workspace_id"])
            workspace = membership.workspace
        except ProductAccessError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)

    try:
        invoice, created, _payment_session = create_confirmed_checkout_record(
            session_id=serializer.validated_data["session_id"],
            workspace=workspace,
            created_by=request.user if getattr(request, "user", None) and request.user.is_authenticated else None,
        )
    except BillingNotFoundError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
    except BillingConfigurationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except BillingEligibilityError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except BillingServiceError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(
        {
            "recorded": created,
            "invoice": {
                "id": str(invoice.id),
                "invoice_number": invoice.invoice_number,
                "status": invoice.status,
                "stripe_checkout_session_id": invoice.stripe_checkout_session_id,
            },
        },
        status=status.HTTP_200_OK,
    )


def create_confirmed_checkout_record(*, session_id, workspace=None, created_by=None):
    from .services import confirm_checkout_session

    return confirm_checkout_session(
        session_id,
        workspace=workspace,
        created_by=created_by,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def billing_webhook(request, provider):
    try:
        event, created = record_webhook_event(provider, request.data or {})
    except BillingServiceError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(
        {
            "recorded": created,
            "provider": provider,
            "event_id": event.event_id,
            "event_type": event.event_type,
        },
        status=status.HTTP_200_OK,
    )
