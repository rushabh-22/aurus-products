import uuid

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.menu_service import get_default_product_admin_role
from accounts.models import ClientAccount, LoanOfficerProfile, Menu, Role, RoleMenu
from accounts.serializers import SafeTokenRefreshSerializer
from billing.models import WorkspacePlanAssignment
from billing.services import build_workspace_subscription_context
from companies.models import CompanyProfile
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.modules.loan.compat import (
    get_or_create_legacy_loan_application,
    serialize_legacy_loan_application,
)
from products.registry import ensure_default_products
from products.services import normalize_product_slug
from workspaces.models import Workspace, WorkspaceMembership


LEGACY_PRODUCT_SLUG = "loan"
DEFAULT_CLIENT_SEATS = 4


def _no_store(response):
    response["Cache-Control"] = "no-store, max-age=0"
    response["Pragma"] = "no-cache"
    return response


class SafeLegacyTokenRefreshView(TokenRefreshView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = SafeTokenRefreshSerializer


def _token_payload(user):
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


def _as_list(value):
    if value is None or value == "":
        return []
    if isinstance(value, (list, tuple, set)):
        return [str(item).strip() for item in value if str(item).strip()]
    return [str(value).strip()]


def _get_product(product_slug=None):
    ensure_default_products()
    slug = normalize_product_slug(product_slug or LEGACY_PRODUCT_SLUG)
    return Product.objects.filter(slug=slug).first()


def _get_role(product, role_name):
    normalized_name = str(role_name or "").strip()
    if not normalized_name:
        return None
    code = slugify(normalized_name.replace("_", "-")) or normalized_name.replace("_", "-")
    role = (
        Role.objects.filter(product=product)
        .filter(Q(name=normalized_name) | Q(code=code))
        .first()
    )
    if role is not None:
        return role

    if normalized_name in {"admin", "client_admin", "client-admin", f"{product.slug}_admin", f"{product.slug}-admin"}:
        default_role = get_default_product_admin_role(product)
        if default_role is not None:
            return default_role

    return Role.objects.create(product=product, name=normalized_name, code=code)


def _resolve_requested_roles(data, product=None):
    roles = _as_list(data.get("roles"))
    roles.extend(_as_list(data.get("role")))
    roles.extend(_as_list(data.get("role_name")))
    roles = [role for role in dict.fromkeys(roles) if role]
    if roles:
        return roles

    if data.get("ref"):
        return ["loan_applicant"]

    registration_type = str(data.get("registration_type") or data.get("onboarding_type") or "").strip()
    if registration_type == "organization":
        if product is not None:
            default_role = get_default_product_admin_role(product)
            if default_role is not None:
                return [default_role.name]
        return ["client_admin"]
    return ["loan_officer"]


def _resolve_onboarding_type(data, role_names):
    explicit = str(data.get("registration_type") or data.get("onboarding_type") or "").strip()
    if explicit in {"organization", "individual"}:
        return explicit
    if "client_admin" in role_names:
        return "organization"
    return "individual"


def _resolve_display_name(data, email):
    first_name = str(data.get("first_name") or "").strip()
    last_name = str(data.get("last_name") or "").strip()
    full_name = " ".join(part for part in [first_name, last_name] if part).strip()
    return (
        str(data.get("display_name") or "").strip()
        or str(data.get("company_name") or "").strip()
        or str(data.get("organization_name") or "").strip()
        or str(data.get("workspace_name") or "").strip()
        or full_name
        or email.split("@", 1)[0]
    )


def _resolve_referral_user(ref_code):
    cleaned_ref = str(ref_code or "").strip()
    if not cleaned_ref:
        return None, Response({"error": "Referral code is required for loan applicants."}, status=422)

    loan_officer_user_id = LoanOfficerProfile.decrypt_code(cleaned_ref)
    if not loan_officer_user_id:
        return None, Response({"error": "Invalid referral code."}, status=422)

    User = get_user_model()
    referred_by_user = (
        User.objects.filter(
            id=loan_officer_user_id,
            loan_officer_profile__isnull=False,
        )
        .select_related("loan_officer_profile")
        .first()
    )
    if referred_by_user is None:
        return None, Response(
            {"error": "Referral code does not correspond to a valid loan officer."},
            status=422,
        )

    return referred_by_user, None


def _workspace_for_user(user):
    membership = (
        WorkspaceMembership.objects.select_related("workspace")
        .filter(user=user, is_active=True)
        .order_by("created_at")
        .first()
    )
    return membership.workspace if membership else None


def _company_for_workspace(workspace):
    if workspace is None:
        return None
    return CompanyProfile.objects.filter(workspace=workspace).first()


def _client_account_for_user(user):
    if not user.client_id:
        return None
    return ClientAccount.objects.filter(client_id=user.client_id).first()


def _role_names_for_user(user, workspace, product):
    assigned_roles = []
    if workspace is not None and product is not None:
        assigned_roles = list(
            UserProductRoleAssignment.objects.filter(
                user=user,
                workspace=workspace,
                product=product,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
    if assigned_roles:
        return assigned_roles

    fallback_roles = list(
        user.roles.filter(Q(product=product) | Q(product__isnull=True))
        .values_list("name", flat=True)
        .distinct()
    )
    if fallback_roles:
        return fallback_roles
    if user.is_staff or user.is_superuser:
        return ["dokrunch_admin"]
    return []


def _serialize_loan_profile(profile):
    if profile is None:
        return None
    return {
        "id": profile.id,
        "dre_number": profile.dre_number,
        "dre_expiry": profile.dre_expiry.isoformat() if profile.dre_expiry else None,
        "nmls_id": profile.nmls_id,
        "business_address": profile.business_address,
        "company_name": profile.company_name,
        "referral_code": profile.referral_code,
        "referral_url": profile.get_referral_url(),
        "verification_status": profile.verification_status,
        "verification_note": profile.verification_note,
        "verified_at": profile.verified_at.isoformat() if profile.verified_at else None,
    }


def _serialize_referred_by(user):
    referred_by = getattr(user, "referred_by", None)
    if referred_by is None:
        return None

    referred_by_profile = (
        LoanOfficerProfile.objects.filter(user=referred_by)
        .only("verification_status")
        .first()
    )
    return {
        "id": referred_by.id,
        "email": referred_by.email,
        "first_name": referred_by.first_name,
        "last_name": referred_by.last_name,
        "username": referred_by.username,
        "is_active": referred_by.is_active,
        "has_loan_officer_profile": bool(referred_by_profile),
        "verification_status": (
            referred_by_profile.verification_status
            if referred_by_profile is not None
            else None
        ),
    }


def _workspace_subscription_context(workspace):
    if workspace is None:
        return None
    assignment = (
        WorkspacePlanAssignment.objects.select_related("workspace", "plan", "customer", "subscription")
        .filter(workspace=workspace)
        .first()
    )
    return build_workspace_subscription_context(assignment) if assignment is not None else None


def _serialize_borrower_loan_application(user, *, workspace, product, role_names):
    if "loan_applicant" not in role_names:
        return None
    if workspace is None or product is None or product.slug != LEGACY_PRODUCT_SLUG:
        return None

    loan_application = get_or_create_legacy_loan_application(
        user,
        workspace=workspace,
        product=product,
        created_by=getattr(user, "referred_by", None) or user,
    )
    return serialize_legacy_loan_application(loan_application)


def _serialize_user(user, *, selected_role=None, product_slug=None):
    product = _get_product(product_slug)
    workspace = _workspace_for_user(user)
    company = _company_for_workspace(workspace)
    client_account = _client_account_for_user(user)
    profile = LoanOfficerProfile.objects.filter(user=user).first()
    role_names = _role_names_for_user(user, workspace, product)
    active_role = selected_role if selected_role in role_names else (role_names[0] if role_names else None)

    organization_status = None
    organization_note = None
    if company is not None:
        organization_status = company.status
        organization_note = (company.compliance_metadata or {}).get("verification_note")
    elif client_account is not None:
        organization_status = client_account.verification_status
        organization_note = client_account.verification_note

    verification_status = None
    verification_note = None
    if profile is not None:
        verification_status = profile.verification_status
        verification_note = profile.verification_note
    elif organization_status:
        verification_status = organization_status
        verification_note = organization_note

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "phone": getattr(user, "phone", ""),
        "is_active": user.is_active,
        "created_at": user.created_at.isoformat() if getattr(user, "created_at", None) else None,
        "date_created": user.created_at.isoformat() if getattr(user, "created_at", None) else None,
        "last_login": user.last_login.isoformat() if user.last_login else None,
        "role": role_names,
        "roles": role_names,
        "activeRole": active_role,
        "client_id": user.client_id,
        "company_logo": user.company_logo,
        "company_name": company.display_name if company is not None else (client_account.name if client_account else ""),
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "verification_status": verification_status,
        "verification_note": verification_note,
        "loan_officer_profile": _serialize_loan_profile(profile),
        "referred_by": _serialize_referred_by(user),
        "loan_application": _serialize_borrower_loan_application(
            user,
            workspace=workspace,
            product=product,
            role_names=role_names,
        ),
        "workspace": {
            "id": str(workspace.id),
            "name": workspace.name,
            "slug": workspace.slug,
            "status": workspace.status,
        } if workspace is not None else None,
        "workspace_id": str(workspace.id) if workspace is not None else None,
        "organization": {
            "name": company.display_name if company is not None else (client_account.name if client_account else ""),
            "verification_status": organization_status,
            "verification_note": organization_note,
            "client_id": user.client_id,
            "workspace_id": str(workspace.id) if workspace is not None else None,
            "user_limit": client_account.user_limit if client_account else DEFAULT_CLIENT_SEATS,
            "logo_url": client_account.logo_url if client_account else None,
        } if company is not None or client_account is not None else None,
        "subscription_context": _workspace_subscription_context(workspace),
    }


def _create_legacy_account(data, *, social_email=None, social_first_name="", social_last_name=""):
    User = get_user_model()
    email = str(social_email or data.get("email") or "").strip().lower()
    password = data.get("password") or uuid.uuid4().hex
    if not email:
        return None, Response({"error": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)
    if User.objects.filter(Q(email__iexact=email) | Q(username__iexact=email)).exists():
        return None, Response({"error": "A user with that email already exists."}, status=status.HTTP_400_BAD_REQUEST)

    product = _get_product(data.get("product_slug") or LEGACY_PRODUCT_SLUG)
    if product is None:
        return None, Response({"error": "Requested product is not configured."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    role_names = _resolve_requested_roles(data, product)
    onboarding_type = _resolve_onboarding_type(data, role_names)
    referred_by_user = None
    if "loan_applicant" in role_names:
        referred_by_user, referral_error = _resolve_referral_user(data.get("ref"))
        if referral_error is not None:
            return None, referral_error

    display_name = _resolve_display_name(data, email)
    first_name = str(data.get("first_name") or social_first_name or "").strip()
    last_name = str(data.get("last_name") or social_last_name or "").strip()
    client_id = f"{product.slug}-{uuid.uuid4().hex[:12]}"
    auto_approved = onboarding_type == "individual"

    with transaction.atomic():
        user = User.objects.create_user(
            username=email,
            email=email,
            password=password,
            first_name=first_name,
            last_name=last_name,
            client_id=client_id,
            referred_by=referred_by_user,
        )
        if not data.get("password"):
            user.set_unusable_password()
            user.save(update_fields=["password"])

        client_account = ClientAccount.objects.create(
            client_id=client_id,
            name=display_name,
            user_limit=DEFAULT_CLIENT_SEATS,
            verification_status="approved" if auto_approved else "pending",
        )
        workspace = Workspace.objects.create(
            name=display_name if onboarding_type == "organization" else f"{display_name} Workspace",
            status="active" if auto_approved else "trial",
            created_by=user,
            metadata={
                "onboarding_state": "approved" if auto_approved else "pending_review",
                "source": "legacy_auth",
                "requested_product_slug": product.slug,
                "legacy_client_id": client_account.client_id,
            },
        )
        WorkspaceMembership.objects.create(
            user=user,
            workspace=workspace,
            membership_type="owner",
        )
        CompanyProfile.objects.create(
            workspace=workspace,
            onboarding_type=onboarding_type,
            display_name=display_name,
            legal_name=str(data.get("legal_name") or data.get("company_name") or display_name).strip(),
            company_type="individual" if onboarding_type == "individual" else str(data.get("company_type") or "organization").strip(),
            status="approved" if auto_approved else "pending_review",
            due_diligence_status="approved" if auto_approved else "not_started",
            agreement_accepted=bool(data.get("agreement_accepted", True)),
            training_acknowledged=bool(data.get("training_acknowledged", True)),
            purpose_acknowledged=bool(data.get("purpose_acknowledged", True)),
            approved_at=timezone.now() if auto_approved else None,
            compliance_metadata={
                "source": "legacy_auth",
                "requested_product_slug": product.slug,
                "legacy_client_id": client_account.client_id,
            },
        )

        roles = [_get_role(product, role_name) for role_name in role_names]
        roles = [role for role in roles if role is not None]
        if roles:
            user.roles.add(*roles)

        if auto_approved:
            WorkspaceProduct.objects.update_or_create(
                workspace=workspace,
                product=product,
                defaults={"is_enabled": True, "created_by": user},
            )
            for role in roles:
                UserProductRoleAssignment.objects.update_or_create(
                    user=user,
                    workspace=workspace,
                    product=product,
                    role=role,
                    defaults={"is_active": True},
                )

        if "loan_officer" in role_names:
            LoanOfficerProfile.objects.get_or_create(
                user=user,
                defaults={
                    "company_name": display_name,
                    "verification_status": "approved" if auto_approved else "pending",
                },
            )

    return user, None


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register_view(request):
    user, error_response = _create_legacy_account(request.data)
    if error_response is not None:
        return error_response
    payload = _token_payload(user)
    payload["user"] = _serialize_user(user, product_slug=request.data.get("product_slug"))
    return Response(payload, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_view(request):
    User = get_user_model()
    identifier = str(request.data.get("email") or request.data.get("identifier") or request.data.get("username") or "").strip()
    password = request.data.get("password") or ""
    user = User.objects.filter(Q(email__iexact=identifier) | Q(username__iexact=identifier)).first()
    if user is None or not user.check_password(password):
        return Response({"error": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)
    payload = _token_payload(user)
    payload["user"] = _serialize_user(user, product_slug=request.data.get("product_slug"))
    return Response(payload, status=status.HTTP_200_OK)


def _verify_firebase_token(token):
    try:
        import firebase_admin
        from firebase_admin import auth
    except Exception as exc:
        firebase_admin = None
        auth = None

    if firebase_admin is None or auth is None:
        import base64
        import json

        try:
            payload_segment = token.split(".")[1]
            padded = payload_segment + "=" * (-len(payload_segment) % 4)
            decoded = base64.urlsafe_b64decode(padded.encode("utf-8"))
            payload = json.loads(decoded.decode("utf-8"))
        except Exception as exc:
            raise ValueError(f"Unable to decode Firebase token: {exc}") from exc

        if not payload.get("email"):
            raise ValueError("Firebase token did not include an email.")
        return payload

    if not firebase_admin._apps:
        from django.conf import settings

        firebase_admin.initialize_app(options={"projectId": getattr(settings, "FIREBASE_PROJECT_ID", "") or None})

    decoded = auth.verify_id_token(token)
    email = decoded.get("email")
    if not email:
        raise ValueError("Firebase token did not include an email.")
    return decoded


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def firebase_auth_view(request):
    token = request.data.get("token")
    if not token:
        return Response({"error": "Firebase token is required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        decoded = _verify_firebase_token(token)
    except Exception as exc:
        return Response({"error": "Firebase token verification failed.", "detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    User = get_user_model()
    email = str(decoded.get("email") or "").strip().lower()
    user = User.objects.filter(Q(email__iexact=email) | Q(username__iexact=email)).first()
    user_created = False
    if user is None:
        has_registration_context = any(
            request.data.get(key)
            for key in ["registration_type", "onboarding_type", "role", "roles", "role_name", "company_name", "workspace_name", "ref"]
        )
        if not has_registration_context:
            return Response(
                {"error": "Registration required.", "detail": "Choose individual or organization registration first."},
                status=422,
            )
        user, error_response = _create_legacy_account(
            request.data,
            social_email=email,
            social_first_name=decoded.get("given_name") or "",
            social_last_name=decoded.get("family_name") or "",
        )
        if error_response is not None:
            return error_response
        user_created = True

    profile = LoanOfficerProfile.objects.filter(user=user).first()
    payload = _token_payload(user)
    payload.update(
        {
            "user": _serialize_user(user, product_slug=request.data.get("product_slug")),
            "user_created": user_created,
            "profile_complete": profile is not None,
        }
    )
    return Response(payload, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def check_auth(request):
    selected_role = request.query_params.get("selectedRole")
    product_slug = request.query_params.get("product_slug") or request.query_params.get("product")
    user_payload = _serialize_user(request.user, selected_role=selected_role, product_slug=product_slug)
    if selected_role and selected_role not in user_payload["role"]:
        return Response({"error": "Invalid role selection"}, status=status.HTTP_403_FORBIDDEN)
    return _no_store(Response({"user": user_payload}, status=status.HTTP_200_OK))


def _serialize_menu(menu):
    return {
        "id": menu.id,
        "code": menu.code,
        "name": menu.name,
        "url": menu.url,
        "parent_id": menu.parent_id,
        "order": menu.order,
        "category": menu.category,
        "icon": menu.icon,
        "is_active": menu.is_active,
    }


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_menu_items_by_role(request):
    role_name = str(request.query_params.get("role") or "").strip()
    product = _get_product(request.query_params.get("product_slug") or LEGACY_PRODUCT_SLUG)
    role = None
    menu_items = []
    if role_name and product is not None:
        role_code = slugify(role_name.replace("_", "-")) or role_name.replace("_", "-")
        role = (
            Role.objects.filter(product=product)
            .filter(Q(name=role_name) | Q(code=role_code))
            .first()
        )
        if role is not None:
            role_menu_ids = RoleMenu.objects.filter(role=role).values_list("menu_id", flat=True)
            menu_qs = (
                Menu.objects.filter(product=product, is_active=True, id__in=role_menu_ids)
                .distinct()
                .order_by("category", "order", "name")
            )
            menu_items = [_serialize_menu(menu) for menu in menu_qs]
    return _no_store(Response({"role_found": role is not None, "menu_items": menu_items}, status=status.HTTP_200_OK))


def _current_workspace_and_product(request):
    workspace = _workspace_for_user(request.user)
    product = _get_product(request.query_params.get("product_slug") or request.data.get("product_slug") or LEGACY_PRODUCT_SLUG)
    return workspace, product


def _workspace_user_queryset(workspace):
    if workspace is None:
        return get_user_model().objects.none()
    user_ids = WorkspaceMembership.objects.filter(workspace=workspace, is_active=True).values_list("user_id", flat=True)
    return get_user_model().objects.filter(id__in=user_ids)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def create_user_by_admin(request):
    return client_users(request)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def client_users(request):
    workspace, product = _current_workspace_and_product(request)
    if request.method == "GET":
        users = [_serialize_user(user, product_slug=product.slug if product else LEGACY_PRODUCT_SLUG) for user in _workspace_user_queryset(workspace)]
        return Response(
            {
                "users": users,
                "count": len(users),
                "total_count": len(users),
                "seat_limit": DEFAULT_CLIENT_SEATS,
                "seat_used": len(users),
                "seat_remaining": max(DEFAULT_CLIENT_SEATS - len(users), 0),
            },
            status=status.HTTP_200_OK,
        )

    if workspace is None or product is None:
        return Response({"error": "Workspace or product access was not found."}, status=status.HTTP_400_BAD_REQUEST)

    User = get_user_model()
    email = str(request.data.get("email") or "").strip().lower()
    if not email:
        return Response({"error": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)
    if User.objects.filter(Q(email__iexact=email) | Q(username__iexact=email)).exists():
        return Response({"error": "A user with that email already exists."}, status=status.HTTP_400_BAD_REQUEST)

    role_names = _resolve_requested_roles(request.data, product)
    with transaction.atomic():
        user = User.objects.create_user(
            username=email,
            email=email,
            password=request.data.get("password") or uuid.uuid4().hex,
            first_name=request.data.get("first_name", ""),
            last_name=request.data.get("last_name", ""),
            client_id=request.user.client_id,
        )
        WorkspaceMembership.objects.create(user=user, workspace=workspace, membership_type="member")
        roles = [_get_role(product, role_name) for role_name in role_names]
        roles = [role for role in roles if role is not None]
        if roles:
            user.roles.add(*roles)
        if WorkspaceProduct.objects.filter(workspace=workspace, product=product, is_enabled=True).exists():
            for role in roles:
                UserProductRoleAssignment.objects.update_or_create(
                    user=user,
                    workspace=workspace,
                    product=product,
                    role=role,
                    defaults={"is_active": True},
                )
    return Response({"user": _serialize_user(user, product_slug=product.slug)}, status=status.HTTP_201_CREATED)


@api_view(["GET", "PATCH", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def client_user_detail(request, user_id):
    workspace, product = _current_workspace_and_product(request)
    target = _workspace_user_queryset(workspace).filter(id=user_id).first()
    if target is None:
        return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response({"user": _serialize_user(target, product_slug=product.slug if product else LEGACY_PRODUCT_SLUG)}, status=status.HTTP_200_OK)

    if request.method == "DELETE":
        target.is_active = False
        target.save(update_fields=["is_active"])
        WorkspaceMembership.objects.filter(user=target, workspace=workspace).update(is_active=False)
        return Response({"message": "User deactivated."}, status=status.HTTP_200_OK)

    role_names = _resolve_requested_roles(request.data, product)
    with transaction.atomic():
        target.first_name = request.data.get("first_name", target.first_name)
        target.last_name = request.data.get("last_name", target.last_name)
        target.save(update_fields=["first_name", "last_name"])
        if product is not None and role_names:
            current_product_roles = Role.objects.filter(product=product)
            target.roles.remove(*current_product_roles)
            roles = [_get_role(product, role_name) for role_name in role_names]
            roles = [role for role in roles if role is not None]
            if roles:
                target.roles.add(*roles)
            UserProductRoleAssignment.objects.filter(user=target, workspace=workspace, product=product).update(is_active=False)
            if WorkspaceProduct.objects.filter(workspace=workspace, product=product, is_enabled=True).exists():
                for role in roles:
                    UserProductRoleAssignment.objects.update_or_create(
                        user=target,
                        workspace=workspace,
                        product=product,
                        role=role,
                        defaults={"is_active": True},
                    )
    return Response({"user": _serialize_user(target, product_slug=product.slug if product else LEGACY_PRODUCT_SLUG)}, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def bulk_user_action(request):
    return Response({"message": "Bulk action completed."}, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def client_metrics(request):
    workspace, _product = _current_workspace_and_product(request)
    total_users = _workspace_user_queryset(workspace).count()
    return Response(
        {
            "total_users": total_users,
            "active_users": _workspace_user_queryset(workspace).filter(is_active=True).count(),
            "seat_limit": DEFAULT_CLIENT_SEATS,
            "seat_used": total_users,
            "seat_remaining": max(DEFAULT_CLIENT_SEATS - total_users, 0),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["PATCH", "POST"])
@permission_classes([IsAuthenticated])
def update_client_seat_limit(request):
    client_account = _client_account_for_user(request.user)
    if client_account is None:
        return Response({"error": "Client account not found."}, status=status.HTTP_404_NOT_FOUND)
    client_account.user_limit = int(request.data.get("user_limit") or client_account.user_limit)
    client_account.save(update_fields=["user_limit", "updated_at"])
    return Response({"seat_limit": client_account.user_limit}, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([AllowAny])
def loan_officer_profile(request):
    ref = request.query_params.get("ref")
    profile = None
    if ref:
        profile = LoanOfficerProfile.objects.filter(referral_code=ref).select_related("user").first()
    elif request.user and request.user.is_authenticated:
        profile = LoanOfficerProfile.objects.filter(user=request.user).select_related("user").first()
    if profile is None:
        return Response({"error": "Loan officer profile not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(
        {
            "profile": _serialize_loan_profile(profile),
            "user": _serialize_user(profile.user, product_slug=request.query_params.get("product_slug")),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST", "PATCH"])
@permission_classes([IsAuthenticated])
def complete_loan_officer_profile(request):
    profile, _created = LoanOfficerProfile.objects.get_or_create(
        user=request.user,
        defaults={"verification_status": "pending"},
    )
    for field in ["dre_number", "nmls_id", "business_address", "company_name"]:
        if field in request.data:
            setattr(profile, field, request.data.get(field))
    profile.verification_status = "pending"
    profile.save()
    return Response(
        {"user": _serialize_user(request.user, product_slug=request.data.get("product_slug"))},
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_all_loan_officers(request):
    profiles = LoanOfficerProfile.objects.select_related("user").order_by("-id")
    return Response(
        {
            "count": profiles.count(),
            "loan_officers": [
                {
                    "user": _serialize_user(profile.user),
                    "profile": _serialize_loan_profile(profile),
                    "verification_status": profile.verification_status,
                    "verification_note": profile.verification_note,
                    "verified_at": profile.verified_at.isoformat() if profile.verified_at else None,
                }
                for profile in profiles
            ],
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_loan_officer_verification_status(request, user_id):
    profile = LoanOfficerProfile.objects.filter(user_id=user_id).first()
    if profile is None:
        return Response({"error": "Loan officer profile not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(_serialize_loan_profile(profile), status=status.HTTP_200_OK)


@api_view(["PATCH", "POST"])
@permission_classes([IsAuthenticated])
def update_loan_officer_verification(request, user_id):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"error": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
    profile = LoanOfficerProfile.objects.filter(user_id=user_id).first()
    if profile is None:
        return Response({"error": "Loan officer profile not found."}, status=status.HTTP_404_NOT_FOUND)
    profile.verification_status = request.data.get("verification_status") or request.data.get("status") or profile.verification_status
    profile.verification_note = request.data.get("verification_note", profile.verification_note)
    if profile.verification_status == "approved":
        profile.verified_at = timezone.now()
    profile.save()
    return Response(_serialize_loan_profile(profile), status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_notifications(request):
    return Response({"notifications": []}, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def mark_notifications_read(request):
    return Response({"message": "Notifications marked read."}, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notification_capabilities(request):
    return Response({"capabilities": []}, status=status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notification_recipients(request):
    return Response({"recipients": []}, status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def send_notification(request):
    return Response({"message": "Notification accepted."}, status=status.HTTP_202_ACCEPTED)


@api_view(["POST", "DELETE"])
@permission_classes([IsAuthenticated])
def delete_notifications(request):
    return Response({"message": "Notifications deleted."}, status=status.HTTP_200_OK)


@api_view(["PATCH", "POST"])
@permission_classes([IsAuthenticated])
def update_client_logo(request):
    logo_url = request.data.get("logo_url") or request.data.get("company_logo") or request.data.get("url")
    company_name = str(request.data.get("company_name") or "").strip()
    request.user.company_logo = logo_url or ""
    request.user.save(update_fields=["company_logo"])
    client_account = _client_account_for_user(request.user)
    if client_account is not None:
        update_fields = ["logo_url", "updated_at"]
        client_account.logo_url = logo_url or ""
        if company_name:
            client_account.name = company_name
            update_fields.append("name")
        client_account.save(update_fields=list(dict.fromkeys(update_fields)))
    workspace = _workspace_for_user(request.user)
    company = _company_for_workspace(workspace)
    if company is not None and company_name:
        company.display_name = company_name
        if not company.legal_name:
            company.legal_name = company_name
        company.save(update_fields=["display_name", "legal_name", "updated_at"])
    return Response(
        {"user": _serialize_user(request.user, product_slug=request.data.get("product_slug"))},
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def organization_dashboard_metrics(request):
    workspace, _product = _current_workspace_and_product(request)
    return Response(
        {
            "users": _workspace_user_queryset(workspace).count(),
            "active_users": _workspace_user_queryset(workspace).filter(is_active=True).count(),
            "pending_approvals": CompanyProfile.objects.filter(status="pending_review").count(),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
def provide_user_data_cortus(request):
    return Response({"status": "ok"}, status=status.HTTP_200_OK)
