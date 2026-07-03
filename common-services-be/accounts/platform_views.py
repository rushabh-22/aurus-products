from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
import os
import requests
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenRefreshView
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.context_service import (
    ContextDependencyError,
    build_session_payload,
    build_preferences_payload,
    build_product_preferences_payload,
    resolve_context_dependencies,
    resolve_workspace_for_user,
    save_user_product_preference,
    save_user_preference,
)
from accounts.models import Menu, Role
from accounts.platform_serializers import (
    ContextSerializer,
    GoogleLoginSerializer,
    LoginSerializer,
    PreferenceSerializer,
    ProductLandingPreferenceSerializer,
    RegisterSerializer,
)
from accounts.serializers import SafeTokenRefreshSerializer
from products.models import (
    Product,
    UserProductRoleAssignment,
    WorkspaceProduct,
)
from products.registry import ensure_default_products
from products.services import ProductAccessError, normalize_product_slug, resolve_workspace_product_access
from companies.models import CompanyProfile
from workspaces.models import Workspace, WorkspaceMembership


class SafePlatformTokenRefreshView(TokenRefreshView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = SafeTokenRefreshSerializer


def _token_payload(user):
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


def _google_client_ids():
    values = [
        os.getenv("GOOGLE_SIGN_IN_CLIENT_ID", ""),
        os.getenv("GOOGLE_CLIENT_ID", ""),
        os.getenv("GOOGLE_DRIVE_CLIENT_ID", ""),
    ]
    return {value.strip() for value in values if value and value.strip()}


def _verify_google_credential(credential):
    configured_client_ids = _google_client_ids()
    if not configured_client_ids:
        raise ValueError("Google sign-in is not configured on the backend.")

    response = requests.get(
        "https://oauth2.googleapis.com/tokeninfo",
        params={"id_token": credential},
        timeout=8,
    )
    if response.status_code != 200:
        raise ValueError("Google sign-in token could not be verified.")

    payload = response.json()
    if payload.get("aud") not in configured_client_ids:
        raise ValueError("Google sign-in token is for a different client.")
    if str(payload.get("email_verified", "")).lower() not in {"true", "1"}:
        raise ValueError("Google account email is not verified.")
    if not payload.get("email"):
        raise ValueError("Google sign-in token did not include an email.")
    return payload


def _create_google_workspace_if_requested(user, validated):
    workspace_name = str(validated.get("workspace_name") or validated.get("display_name") or "").strip()
    if not workspace_name:
        return None

    workspace = Workspace.objects.create(
        name=workspace_name,
        status="trial",
        created_by=user,
        metadata={
            "onboarding_state": "pending_review",
            "signup_provider": "google",
            "requested_product_slug": normalize_product_slug(validated.get("product_slug") or "provenza"),
        },
    )
    WorkspaceMembership.objects.create(
        user=user,
        workspace=workspace,
        membership_type="owner",
    )
    CompanyProfile.objects.create(
        workspace=workspace,
        onboarding_type="organization",
        display_name=str(validated.get("display_name") or workspace_name).strip() or workspace_name,
        legal_name=str(validated.get("legal_name") or validated.get("display_name") or workspace_name).strip(),
        company_type=str(validated.get("company_type") or "healthcare provider").strip(),
        agreement_accepted=validated.get("agreement_accepted", True),
        training_acknowledged=validated.get("training_acknowledged", True),
        purpose_acknowledged=validated.get("purpose_acknowledged", True),
        compliance_metadata={
            "signup_provider": "google",
            "requested_product_slug": normalize_product_slug(validated.get("product_slug") or "provenza"),
        },
    )
    return workspace


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register_view(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    ensure_default_products()

    User = get_user_model()
    validated = serializer.validated_data
    workspace_name = (validated.get("workspace_name") or "").strip()
    workspace_slug = (validated.get("workspace_slug") or "").strip()

    with transaction.atomic():
        user = User.objects.create_user(
            username=validated["email"],
            email=validated["email"],
            password=validated["password"],
            first_name=validated.get("first_name", ""),
            last_name=validated.get("last_name", ""),
        )

        workspace = None
        if workspace_name:
            workspace = Workspace.objects.create(
                name=workspace_name,
                slug=workspace_slug or "",
                created_by=user,
            )
            WorkspaceMembership.objects.create(
                user=user,
                workspace=workspace,
                membership_type="owner",
            )
            role_name = (validated.get("role_name") or "").strip()
            product_slug = normalize_product_slug(validated.get("product_slug"))
            if role_name and product_slug:
                product = Product.objects.filter(slug=product_slug).first()
                workspace_product = (
                    WorkspaceProduct.objects.filter(workspace=workspace, product=product, is_enabled=True).first()
                    if product is not None
                    else None
                )
                if product is not None and workspace_product is not None:
                    role = Role.objects.filter(product=product, name=role_name).first() or Role.objects.filter(
                        name=role_name,
                        product__isnull=True,
                    ).first()
                    if role is not None:
                        UserProductRoleAssignment.objects.get_or_create(
                            user=user,
                            workspace=workspace,
                            product=product,
                            role=role,
                        )
                        save_user_preference(
                            user,
                            workspace,
                            product=product,
                            access_mode="live",
                            role=role,
                        )

    session_payload = build_session_payload(user, workspace=workspace)
    response_payload = _token_payload(user)
    response_payload["session"] = session_payload
    return Response(response_payload, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_view(request):
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data

    User = get_user_model()
    identifier = validated["identifier"]
    user = User.objects.filter(
        Q(email__iexact=identifier) | Q(username__iexact=identifier)
    ).first()
    if user is None or not user.check_password(validated["password"]):
        return Response(
            {"detail": "Invalid credentials."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    workspace = resolve_workspace_for_user(
        user,
        workspace_id=validated.get("workspace_id"),
    )
    session_payload = build_session_payload(user, workspace=workspace)
    response_payload = _token_payload(user)
    response_payload["session"] = session_payload
    return Response(response_payload, status=status.HTTP_200_OK)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def google_login_view(request):
    serializer = GoogleLoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data

    try:
        google_payload = _verify_google_credential(validated["credential"])
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except requests.RequestException:
        return Response({"detail": "Google sign-in verification is currently unavailable."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    email = google_payload["email"].strip().lower()
    first_name = google_payload.get("given_name", "")
    last_name = google_payload.get("family_name", "")
    full_name = google_payload.get("name", "")

    User = get_user_model()
    workspace_requested = bool(str(validated.get("workspace_name") or "").strip())
    with transaction.atomic():
        user = User.objects.filter(Q(email__iexact=email) | Q(username__iexact=email)).first()
        created = False
        if user is None and not workspace_requested:
            return Response(
                {"detail": "Create a company profile before using Google login for this account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if user is None:
            user = User(
                username=email,
                email=email,
                first_name=first_name or (full_name.split(" ", 1)[0] if full_name else ""),
                last_name=last_name or (full_name.split(" ", 1)[1] if full_name and " " in full_name else ""),
                is_active=True,
            )
            user.set_unusable_password()
            user.save()
            created = True

        workspace = resolve_workspace_for_user(
            user,
            workspace_id=validated.get("workspace_id"),
        )
        if validated.get("workspace_name"):
            workspace = _create_google_workspace_if_requested(user, validated)

    if created and workspace is None:
        return Response(
            {"detail": "Create a company profile before using Google login for this account."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    session_payload = build_session_payload(user, workspace=workspace)
    response_payload = _token_payload(user)
    response_payload["session"] = session_payload
    return Response(response_payload, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def session_view(request):
    workspace = resolve_workspace_for_user(
        request.user,
        workspace_id=request.query_params.get("workspace_id"),
    )
    return Response(
        build_session_payload(request.user, workspace=workspace),
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def preferences_view(request):
    workspace = resolve_workspace_for_user(
        request.user,
        workspace_id=request.query_params.get("workspace_id"),
    )
    requested_context = None
    product_slug = request.query_params.get("product_slug") or request.query_params.get("product")
    access_mode = request.query_params.get("access_mode")
    role_name = request.query_params.get("role_name") or request.query_params.get("role")
    if product_slug and access_mode:
        requested_context = {
            "product_slug": normalize_product_slug(product_slug),
            "access_mode": access_mode,
            "role_name": role_name,
        }

    session_payload = build_session_payload(
        request.user,
        workspace=workspace,
        requested_context=requested_context,
    )
    session_payload["preferences"] = [
        *build_preferences_payload(request.user)
    ]
    session_payload["product_preferences"] = [
        *build_product_preferences_payload(request.user)
    ]
    return Response(session_payload, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def menus_view(request):
    workspace = resolve_workspace_for_user(
        request.user,
        workspace_id=request.query_params.get("workspace_id"),
    )
    requested_context = None
    product_slug = request.query_params.get("product_slug") or request.query_params.get("product")
    access_mode = request.query_params.get("access_mode")
    role_name = request.query_params.get("role_name") or request.query_params.get("role")
    if product_slug and access_mode:
        requested_context = {
            "product_slug": normalize_product_slug(product_slug),
            "access_mode": access_mode,
            "role_name": role_name,
        }

    session_payload = build_session_payload(
        request.user,
        workspace=workspace,
        requested_context=requested_context,
    )
    return Response(
        {
            "current_context": session_payload["current_context"],
            "saved_preference": session_payload["saved_preference"],
            "menu_items": session_payload["menu_items"],
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def switch_context_view(request):
    serializer = ContextSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data

    try:
        dependencies = resolve_context_dependencies(
            request.user,
            workspace_id=validated["workspace_id"],
            product_slug=validated["product_slug"],
            access_mode=validated["access_mode"],
            role_name=(validated.get("role_name") or "").strip() or None,
        )
    except ContextDependencyError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    if validated.get("save_as_default"):
        save_user_preference(
            request.user,
            dependencies.workspace,
            product=dependencies.product,
            access_mode=validated["access_mode"],
            role=dependencies.role,
        )

    return Response(
        build_session_payload(
            request.user,
            workspace=dependencies.workspace,
            requested_context={
                "product_slug": dependencies.product.slug,
                "access_mode": validated["access_mode"],
                "role_name": dependencies.role.name if dependencies.role else None,
            },
        ),
        status=status.HTTP_200_OK,
    )


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def update_default_context_view(request):
    serializer = PreferenceSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data

    try:
        dependencies = resolve_context_dependencies(
            request.user,
            workspace_id=validated["workspace_id"],
            product_slug=validated["product_slug"],
            access_mode=validated["access_mode"],
            role_name=(validated.get("role_name") or "").strip() or None,
        )
    except ContextDependencyError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    save_user_preference(
        request.user,
        dependencies.workspace,
        product=dependencies.product,
        access_mode=validated["access_mode"],
        role=dependencies.role,
    )
    return Response(
        build_session_payload(
            request.user,
            workspace=dependencies.workspace,
            requested_context={
                "product_slug": dependencies.product.slug,
                "access_mode": validated["access_mode"],
                "role_name": dependencies.role.name if dependencies.role else None,
            },
        ),
        status=status.HTTP_200_OK,
    )


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def update_product_landing_preference_view(request):
    serializer = ProductLandingPreferenceSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data

    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=validated["workspace_id"],
            product_slug=validated["product_slug"],
            require_enabled=True,
            require_live_access=validated["access_mode"] == "live",
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    access_mode = validated["access_mode"]
    if access_mode == "demo" and not product_access.product.is_demo_enabled:
        return Response(
            {"detail": "Demo access is not enabled for this product."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    preferred_landing_menu = None
    preferred_landing_menu_id = validated.get("preferred_landing_menu_id")
    if preferred_landing_menu_id is not None:
        preferred_landing_menu = Menu.objects.filter(
            pk=preferred_landing_menu_id,
            product=product_access.product,
            is_active=True,
        ).first()
        if preferred_landing_menu is None:
            return Response(
                {"detail": "Preferred landing menu not found for the selected product."},
                status=status.HTTP_404_NOT_FOUND,
            )

    save_user_product_preference(
        request.user,
        product_access.workspace,
        product=product_access.product,
        access_mode=access_mode,
        preferred_landing_menu=preferred_landing_menu,
    )
    return Response(
        build_session_payload(
            request.user,
            workspace=product_access.workspace,
            requested_context={
                "product_slug": product_access.product.slug,
                "access_mode": access_mode,
            },
        ),
        status=status.HTTP_200_OK,
    )
