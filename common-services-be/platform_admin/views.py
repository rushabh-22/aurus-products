from decimal import Decimal, InvalidOperation
import re

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import Exists, Max, OuterRef, Q
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.context_service import save_user_preference
from accounts.menu_service import ensure_platform_menus, get_default_product_admin_role
from accounts.models import ClientAccount, LoanOfficerProfile, Menu, Role, RoleMenu
from billing.models import PricingPlan, PricingPlanProduct, PricingPlanVersion
from billing.serializers import PricingPlanSerializer
from companies.models import CompanyProfile
from companies.serializers import CompanyApprovalSerializer
from companies.services import update_company_approval
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.registry import ensure_default_products
from products.services import normalize_product_slug, serialize_product
from workspaces.models import WorkspaceMembership


PLATFORM_ADMIN_ROLE_CODES = {"dokrunch_admin", "aurus_admin"}
PLAN_WRITE_FIELDS = {
    "slug",
    "name",
    "description",
    "plan_type",
    "billing_cycle",
    "base_price",
    "setup_fee",
    "document_credits_per_month",
    "max_users",
    "max_storage_gb",
    "api_calls_per_month",
    "plan_features",
    "is_active",
    "is_featured",
}


class PlatformAdminValidationError(Exception):
    pass


def _no_store(response):
    response["Cache-Control"] = "no-store, max-age=0"
    response["Pragma"] = "no-cache"
    return response


def _admin_error(request):
    user = request.user
    if not user or not user.is_authenticated:
        return Response({"detail": "Authentication credentials were not provided."}, status=status.HTTP_401_UNAUTHORIZED)
    if user.is_staff or user.is_superuser:
        return None
    if user.roles.filter(Q(code__in=PLATFORM_ADMIN_ROLE_CODES) | Q(name__in=PLATFORM_ADMIN_ROLE_CODES)).exists():
        return None
    return Response({"detail": "Only Aurus platform admins can use this API."}, status=status.HTTP_403_FORBIDDEN)


def _clean_code(value, fallback=""):
    raw = str(value or "").strip().lower()
    if not raw:
        raw = str(fallback or "").strip().lower()
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", raw).strip("-_")
    return cleaned or slugify(fallback) or ""


def _bool_value(value, default=False):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _int_value(value, default=0):
    if value in (None, ""):
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _decimal_value(value, default="0.00"):
    if value in (None, ""):
        return Decimal(default)
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(default)


def _list_value(value):
    if value is None:
        return []
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    if isinstance(value, (list, tuple, set)):
        return list(value)
    return [value]


def _product_slugs_from_request(request):
    slugs = []
    raw_values = [
        request.data.get("product_slug") if hasattr(request, "data") else None,
        request.query_params.get("product_slug"),
    ]
    if hasattr(request, "data"):
        raw_values.extend(_list_value(request.data.get("product_slugs")))
    raw_values.extend(request.query_params.getlist("product_slugs"))
    for raw_value in raw_values:
        for raw_slug in _list_value(raw_value):
            slug = normalize_product_slug(raw_slug)
            if slug and slug not in slugs:
                slugs.append(slug)
    return slugs


def _get_product(product_slug):
    ensure_default_products()
    return get_object_or_404(Product, slug=normalize_product_slug(product_slug))


def _serialize_role(role):
    return {
        "id": role.id,
        "code": role.code,
        "name": role.name,
        "priority": role.priority,
        "is_seed": role.is_seed,
    }


def _serialize_menu(menu):
    return {
        "id": menu.id,
        "code": menu.code,
        "name": menu.name,
        "url": menu.url,
        "parent": menu.parent_id,
        "parent_code": menu.parent.code if menu.parent_id else None,
        "order": menu.order,
        "category": menu.category,
        "icon": menu.icon,
        "is_active": menu.is_active,
    }


def _serialize_role_menu(role_menu):
    return {
        "role_id": role_menu.role_id,
        "role_code": role_menu.role.code,
        "menu_id": role_menu.menu_id,
        "menu_code": role_menu.menu.code,
        "is_default_landing": role_menu.is_default_landing,
    }


def _serialize_product_config(product):
    roles = Role.objects.filter(product=product).order_by("priority", "name")
    menus = Menu.objects.filter(product=product).select_related("parent").order_by("category", "order", "name")
    role_menus = (
        RoleMenu.objects.filter(role__product=product, menu__product=product)
        .select_related("role", "menu")
        .order_by("role__priority", "menu__order", "menu__name")
    )
    return {
        "product": serialize_product(product),
        "roles": [_serialize_role(role) for role in roles],
        "menus": [_serialize_menu(menu) for menu in menus],
        "role_menus": [_serialize_role_menu(role_menu) for role_menu in role_menus],
    }


def _resolve_menus(product, menu_codes):
    codes = [_clean_code(code) for code in _list_value(menu_codes)]
    codes = [code for code in codes if code]
    menus = list(Menu.objects.filter(product=product, code__in=codes))
    found_codes = {menu.code for menu in menus}
    missing = sorted(set(codes) - found_codes)
    if missing:
        raise PlatformAdminValidationError(f"Unknown menu code(s): {', '.join(missing)}")
    return menus


def _resolve_roles(product, role_codes):
    codes = [_clean_code(code) for code in _list_value(role_codes)]
    codes = [code for code in codes if code]
    roles = list(Role.objects.filter(product=product, code__in=codes))
    found_codes = {role.code for role in roles}
    missing = sorted(set(codes) - found_codes)
    if missing:
        raise PlatformAdminValidationError(f"Unknown role code(s): {', '.join(missing)}")
    return roles


def _replace_role_menus(role, menu_codes, default_landing_menu_code=""):
    menus = _resolve_menus(role.product, menu_codes)
    menu_ids = [menu.id for menu in menus]
    default_code = _clean_code(default_landing_menu_code)

    RoleMenu.objects.filter(role=role).exclude(menu_id__in=menu_ids).delete()
    for menu in menus:
        RoleMenu.objects.update_or_create(
            role=role,
            menu=menu,
            defaults={"is_default_landing": bool(default_code and menu.code == default_code)},
        )


def _replace_menu_roles(menu, role_codes):
    roles = _resolve_roles(menu.product, role_codes)
    role_ids = [role.id for role in roles]
    RoleMenu.objects.filter(menu=menu).exclude(role_id__in=role_ids).delete()
    for role in roles:
        RoleMenu.objects.get_or_create(role=role, menu=menu, defaults={"is_default_landing": False})


def _resolve_parent_menu(product, payload):
    parent_code = _clean_code(payload.get("parent_code") or "")
    if parent_code:
        return Menu.objects.filter(product=product, code=parent_code).first()
    parent_id = payload.get("parent_id") or payload.get("parent")
    if parent_id in (None, ""):
        return None
    return Menu.objects.filter(product=product, id=parent_id).first()


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def product_detail(request, product_slug):
    error = _admin_error(request)
    if error:
        return error
    product = _get_product(product_slug)
    return _no_store(Response(_serialize_product_config(product), status=status.HTTP_200_OK))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def role_collection(request, product_slug):
    error = _admin_error(request)
    if error:
        return error
    product = _get_product(product_slug)
    code = _clean_code(request.data.get("code"), request.data.get("name"))
    if not request.data.get("name"):
        return Response({"detail": "Role name is required."}, status=status.HTTP_400_BAD_REQUEST)
    if Role.objects.filter(product=product, code=code).exists():
        return Response({"detail": "A role with this code already exists for this product."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        with transaction.atomic():
            role = Role.objects.create(
                product=product,
                code=code,
                name=str(request.data.get("name")).strip(),
                priority=_int_value(request.data.get("priority"), 100),
                is_seed=False,
            )
            if "menu_codes" in request.data:
                _replace_role_menus(role, request.data.get("menu_codes"), request.data.get("default_landing_menu_code", ""))
    except PlatformAdminValidationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except IntegrityError:
        return Response({"detail": "A role with this code already exists for this product."}, status=status.HTTP_400_BAD_REQUEST)

    cache.delete("valid_roles")
    return _no_store(Response(_serialize_role(role), status=status.HTTP_201_CREATED))


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def role_detail(request, product_slug, role_code):
    error = _admin_error(request)
    if error:
        return error
    product = _get_product(product_slug)
    role = get_object_or_404(Role, product=product, code=_clean_code(role_code))

    if request.method == "DELETE":
        role.delete()
        cache.delete("valid_roles")
        return _no_store(Response(status=status.HTTP_204_NO_CONTENT))

    try:
        with transaction.atomic():
            if "name" in request.data:
                role.name = str(request.data.get("name") or "").strip() or role.name
            if "code" in request.data:
                role.code = _clean_code(request.data.get("code"), role.name)
            if "priority" in request.data:
                role.priority = _int_value(request.data.get("priority"), role.priority)
            role.save()
            if "menu_codes" in request.data:
                _replace_role_menus(role, request.data.get("menu_codes"), request.data.get("default_landing_menu_code", ""))
    except PlatformAdminValidationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except IntegrityError:
        return Response({"detail": "A role with this code already exists for this product."}, status=status.HTTP_400_BAD_REQUEST)

    cache.delete("valid_roles")
    return _no_store(Response(_serialize_role(role), status=status.HTTP_200_OK))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def menu_collection(request, product_slug):
    error = _admin_error(request)
    if error:
        return error
    product = _get_product(product_slug)
    name = str(request.data.get("name") or "").strip()
    if not name:
        return Response({"detail": "Menu name is required."}, status=status.HTTP_400_BAD_REQUEST)
    code = _clean_code(request.data.get("code"), name)
    if Menu.objects.filter(product=product, code=code).exists():
        return Response({"detail": "A menu with this code already exists for this product."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        with transaction.atomic():
            menu = Menu.objects.create(
                product=product,
                code=code,
                name=name,
                url=str(request.data.get("url") or "/").strip() or "/",
                category=str(request.data.get("category") or "Main").strip(),
                icon=str(request.data.get("icon") or "circle").strip(),
                order=_int_value(request.data.get("order"), 0),
                parent=_resolve_parent_menu(product, request.data),
                is_active=_bool_value(request.data.get("is_active"), True),
            )
            if "role_codes" in request.data:
                _replace_menu_roles(menu, request.data.get("role_codes"))
    except PlatformAdminValidationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except IntegrityError:
        return Response({"detail": "A menu with this code already exists for this product."}, status=status.HTTP_400_BAD_REQUEST)

    return _no_store(Response(_serialize_menu(menu), status=status.HTTP_201_CREATED))


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def menu_detail(request, product_slug, menu_code):
    error = _admin_error(request)
    if error:
        return error
    product = _get_product(product_slug)
    menu = get_object_or_404(Menu, product=product, code=_clean_code(menu_code))

    if request.method == "DELETE":
        Menu.objects.filter(parent=menu).update(parent=None)
        menu.delete()
        return _no_store(Response(status=status.HTTP_204_NO_CONTENT))

    try:
        with transaction.atomic():
            if "name" in request.data:
                menu.name = str(request.data.get("name") or "").strip() or menu.name
            if "code" in request.data:
                menu.code = _clean_code(request.data.get("code"), menu.name)
            if "url" in request.data:
                menu.url = str(request.data.get("url") or "/").strip() or "/"
            if "category" in request.data:
                menu.category = str(request.data.get("category") or "Main").strip()
            if "icon" in request.data:
                menu.icon = str(request.data.get("icon") or "circle").strip()
            if "order" in request.data:
                menu.order = _int_value(request.data.get("order"), menu.order)
            if "parent_id" in request.data or "parent_code" in request.data or "parent" in request.data:
                menu.parent = _resolve_parent_menu(product, request.data)
            if "is_active" in request.data:
                menu.is_active = _bool_value(request.data.get("is_active"), menu.is_active)
            menu.save()
            if "role_codes" in request.data:
                _replace_menu_roles(menu, request.data.get("role_codes"))
    except PlatformAdminValidationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except IntegrityError:
        return Response({"detail": "A menu with this code already exists for this product."}, status=status.HTTP_400_BAD_REQUEST)

    return _no_store(Response(_serialize_menu(menu), status=status.HTTP_200_OK))


def _plan_defaults(payload, user=None, existing_plan=None):
    defaults = {}
    if "slug" in payload:
        defaults["slug"] = _clean_code(payload.get("slug"), payload.get("name")).replace("_", "-")
    if "name" in payload:
        defaults["name"] = str(payload.get("name") or "").strip()
    if "description" in payload:
        defaults["description"] = str(payload.get("description") or "")
    if "plan_type" in payload:
        defaults["plan_type"] = str(payload.get("plan_type") or "basic")
    if "billing_cycle" in payload:
        defaults["billing_cycle"] = str(payload.get("billing_cycle") or "monthly")
    if "base_price" in payload:
        defaults["base_price"] = _decimal_value(payload.get("base_price"))
    if "setup_fee" in payload:
        defaults["setup_fee"] = _decimal_value(payload.get("setup_fee"))
    if "document_credits_per_month" in payload:
        defaults["document_credits_per_month"] = _int_value(payload.get("document_credits_per_month"), 100)
    if "max_users" in payload:
        defaults["max_users"] = _int_value(payload.get("max_users"), 5)
    if "max_storage_gb" in payload:
        defaults["max_storage_gb"] = _int_value(payload.get("max_storage_gb"), 10)
    if "api_calls_per_month" in payload:
        defaults["api_calls_per_month"] = _int_value(payload.get("api_calls_per_month"), 5000)
    if "plan_features" in payload:
        features = payload.get("plan_features")
        defaults["plan_features"] = features if isinstance(features, list) else []
    if "is_active" in payload:
        defaults["is_active"] = _bool_value(payload.get("is_active"), True)
    if "is_featured" in payload:
        defaults["is_featured"] = _bool_value(payload.get("is_featured"), False)
    if existing_plan is None and user is not None and user.is_authenticated:
        defaults["created_by"] = user
    return defaults


def _sync_plan_products(plan, product_configs, fallback_product_slug=None):
    configs = product_configs
    if configs is None and fallback_product_slug:
        configs = [{"product_slug": fallback_product_slug, "is_enabled": True}]
    if isinstance(configs, dict):
        configs = [configs]
    if not configs:
        return

    for config in configs:
        product_slug = normalize_product_slug(config.get("product_slug") or config.get("product") or fallback_product_slug)
        if not product_slug:
            continue
        product = get_object_or_404(Product, slug=product_slug)
        user_limit = config.get("user_limit")
        PricingPlanProduct.objects.update_or_create(
            plan=plan,
            product=product,
            defaults={
                "is_enabled": _bool_value(config.get("is_enabled"), True),
                "user_limit": None if user_limit in (None, "") else _int_value(user_limit, plan.max_users),
                "config": config.get("config") if isinstance(config.get("config"), dict) else {},
            },
        )


def _serialize_datetime(value):
    return value.isoformat() if value else None


def _pricing_plan_snapshot(plan):
    products = plan.plan_products.select_related("product").order_by("product__sort_order", "product__name")
    return {
        "id": str(plan.id),
        "slug": plan.slug,
        "name": plan.name,
        "description": plan.description,
        "plan_type": plan.plan_type,
        "billing_cycle": plan.billing_cycle,
        "base_price": str(plan.base_price),
        "setup_fee": str(plan.setup_fee),
        "document_credits_per_month": plan.document_credits_per_month,
        "max_users": plan.max_users,
        "max_storage_gb": plan.max_storage_gb,
        "api_calls_per_month": plan.api_calls_per_month,
        "plan_features": plan.plan_features,
        "is_active": plan.is_active,
        "is_featured": plan.is_featured,
        "version": plan.version,
        "created_at": _serialize_datetime(plan.created_at),
        "updated_at": _serialize_datetime(plan.updated_at),
        "products": [
            {
                "product_id": str(plan_product.product_id),
                "product_slug": plan_product.product.slug,
                "product_name": plan_product.product.name,
                "is_enabled": plan_product.is_enabled,
                "user_limit": plan_product.user_limit,
                "config": plan_product.config,
            }
            for plan_product in products
        ],
    }


def _record_pricing_plan_version(plan, user, change_type, increment=False):
    latest_version = (
        PricingPlanVersion.objects.filter(plan_object_id=plan.id).aggregate(max_version=Max("version"))["max_version"]
        or 0
    )
    next_version = max(latest_version, plan.version or 1)
    if increment or not latest_version:
        next_version = next_version + 1 if increment else next_version
    if not next_version:
        next_version = 1
    if plan.version != next_version:
        plan.version = next_version
        plan.save(update_fields=["version", "updated_at"])

    return PricingPlanVersion.objects.create(
        plan=plan,
        plan_object_id=plan.id,
        plan_slug=plan.slug,
        version=plan.version,
        change_type=change_type,
        snapshot=_pricing_plan_snapshot(plan),
        created_by=user if user and user.is_authenticated else None,
    )


def _serialize_plan_version(version):
    created_by = version.created_by
    created_by_name = ""
    created_by_email = ""
    if created_by is not None:
        created_by_name = (created_by.get_full_name() or created_by.username or "").strip()
        created_by_email = created_by.email or ""
    return {
        "id": str(version.id),
        "plan_id": str(version.plan_object_id),
        "plan_slug": version.plan_slug,
        "version": version.version,
        "change_type": version.change_type,
        "snapshot": version.snapshot,
        "created_by": {
            "name": created_by_name,
            "email": created_by_email,
        },
        "created_at": _serialize_datetime(version.created_at),
    }


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def plan_collection(request):
    error = _admin_error(request)
    if error:
        return error

    product_slug = normalize_product_slug(request.query_params.get("product_slug") or request.data.get("product_slug"))
    if request.method == "GET":
        queryset = PricingPlan.objects.all()
        if product_slug:
            queryset = queryset.filter(plan_products__product__slug=product_slug)
        queryset = queryset.prefetch_related("plan_products__product").distinct().order_by("name")
        return _no_store(Response(PricingPlanSerializer(queryset, many=True).data, status=status.HTTP_200_OK))

    slug = _clean_code(request.data.get("slug"), request.data.get("name")).replace("_", "-")
    name = str(request.data.get("name") or "").strip()
    if not slug or not name:
        return Response({"detail": "Plan slug and name are required."}, status=status.HTTP_400_BAD_REQUEST)
    if PricingPlan.objects.filter(slug=slug).exists():
        return Response({"detail": "A pricing plan with this slug already exists."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        with transaction.atomic():
            defaults = _plan_defaults({key: request.data.get(key) for key in PLAN_WRITE_FIELDS if key in request.data}, request.user)
            defaults["slug"] = slug
            defaults["name"] = name
            plan = PricingPlan.objects.create(**defaults)
            _sync_plan_products(plan, request.data.get("product_configs"), product_slug)
            _record_pricing_plan_version(plan, request.user, "create")
    except IntegrityError:
        return Response({"detail": "A pricing plan with this slug already exists."}, status=status.HTTP_400_BAD_REQUEST)

    plan = PricingPlan.objects.prefetch_related("plan_products__product").get(pk=plan.pk)
    return _no_store(Response(PricingPlanSerializer(plan).data, status=status.HTTP_201_CREATED))


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def plan_detail(request, plan_id):
    error = _admin_error(request)
    if error:
        return error

    plan = get_object_or_404(PricingPlan, pk=plan_id)
    product_slug = normalize_product_slug(request.query_params.get("product_slug") or request.data.get("product_slug"))

    if request.method == "DELETE":
        try:
            with transaction.atomic():
                if product_slug and plan.plan_products.exclude(product__slug=product_slug).exists():
                    PricingPlanProduct.objects.filter(plan=plan, product__slug=product_slug).delete()
                    _record_pricing_plan_version(plan, request.user, "update", increment=True)
                else:
                    _record_pricing_plan_version(plan, request.user, "delete", increment=True)
                    plan.delete()
        except ProtectedError:
            return Response({"detail": "This pricing plan is assigned to a workspace and cannot be deleted."}, status=status.HTTP_400_BAD_REQUEST)
        return _no_store(Response(status=status.HTTP_204_NO_CONTENT))

    try:
        with transaction.atomic():
            defaults = _plan_defaults({key: request.data.get(key) for key in PLAN_WRITE_FIELDS if key in request.data}, request.user, plan)
            for field, value in defaults.items():
                setattr(plan, field, value)
            plan.save()
            _sync_plan_products(plan, request.data.get("product_configs"), product_slug)
            _record_pricing_plan_version(plan, request.user, "update", increment=True)
    except IntegrityError:
        return Response({"detail": "A pricing plan with this slug already exists."}, status=status.HTTP_400_BAD_REQUEST)

    plan = PricingPlan.objects.prefetch_related("plan_products__product").get(pk=plan.pk)
    return _no_store(Response(PricingPlanSerializer(plan).data, status=status.HTTP_200_OK))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def plan_versions(request, plan_id):
    error = _admin_error(request)
    if error:
        return error

    plan = get_object_or_404(PricingPlan, pk=plan_id)
    versions = PricingPlanVersion.objects.filter(plan_object_id=plan.id).select_related("created_by")
    return _no_store(Response([_serialize_plan_version(version) for version in versions], status=status.HTTP_200_OK))


def _owner_membership(workspace):
    return (
        WorkspaceMembership.objects.select_related("user")
        .filter(workspace=workspace, membership_type="owner", is_active=True)
        .order_by("created_at")
        .first()
    )


def _individual_verification(owner_user):
    if owner_user is None:
        return {}

    profile = None
    try:
        profile = owner_user.loan_officer_profile
    except LoanOfficerProfile.DoesNotExist:
        profile = None

    client_account = None
    if owner_user.client_id:
        client_account = (
            ClientAccount.objects.filter(client_id=owner_user.client_id)
            .only("verification_status", "verification_note", "verified_at")
            .first()
        )

    status = (
        (profile.verification_status if profile is not None else "")
        or (client_account.verification_status if client_account is not None else "")
        or ""
    )
    note = (
        (profile.verification_note if profile is not None else "")
        or (client_account.verification_note if client_account is not None else "")
        or ""
    )
    verified_at = (
        (profile.verified_at if profile is not None else None)
        or (client_account.verified_at if client_account is not None else None)
    )
    source = "profile" if profile is not None else ("client_account" if client_account is not None else "")

    return {
        "status": status,
        "note": note,
        "verified_at": verified_at,
        "source": source,
        "billing_status": "active" if status == "approved" else "pending_verification",
    }


def _enabled_products(workspace):
    return [
        {
            "id": str(workspace_product.product_id),
            "slug": workspace_product.product.slug,
            "name": workspace_product.product.name,
            "config": workspace_product.config,
        }
        for workspace_product in WorkspaceProduct.objects.filter(workspace=workspace, is_enabled=True)
        .select_related("product")
        .order_by("product__sort_order", "product__name")
    ]


def _serialize_company(company):
    owner = _owner_membership(company.workspace)
    owner_user = owner.user if owner else None
    individual_verification = (
        _individual_verification(owner_user)
        if company.onboarding_type == "individual"
        else {}
    )
    requested_product_slug = (
        (company.workspace.metadata or {}).get("requested_product_slug")
        or (company.compliance_metadata or {}).get("requested_product_slug")
        or ""
    )
    requested_product = Product.objects.filter(slug=normalize_product_slug(requested_product_slug)).first() if requested_product_slug else None
    return {
        "id": str(company.id),
        "workspace": {
            "id": str(company.workspace_id),
            "name": company.workspace.name,
            "slug": company.workspace.slug,
            "status": company.workspace.status,
            "logo_url": company.workspace.logo_url,
        },
        "onboarding_type": company.onboarding_type,
        "display_name": company.display_name,
        "legal_name": company.legal_name,
        "tax_id": company.tax_id,
        "registration_country": company.registration_country,
        "registration_state": company.registration_state,
        "hq_address": company.hq_address,
        "company_type": company.company_type,
        "is_women_owned": company.is_women_owned,
        "supplier_diversity_flags": company.supplier_diversity_flags,
        "compliance_metadata": company.compliance_metadata,
        "status": company.status,
        "due_diligence_status": company.due_diligence_status,
        "agreement_accepted": company.agreement_accepted,
        "training_acknowledged": company.training_acknowledged,
        "purpose_acknowledged": company.purpose_acknowledged,
        "approved_by": company.approved_by_id,
        "approved_by_email": company.approved_by.email if company.approved_by_id else None,
        "approved_at": company.approved_at.isoformat() if company.approved_at else None,
        "created_at": company.created_at.isoformat() if company.created_at else None,
        "updated_at": company.updated_at.isoformat() if company.updated_at else None,
        "individual_verification_status": individual_verification.get("status", ""),
        "individual_verification_note": individual_verification.get("note", ""),
        "individual_verified_at": (
            individual_verification["verified_at"].isoformat()
            if individual_verification.get("verified_at")
            else None
        ),
        "verification_source": individual_verification.get("source", ""),
        "billing_status": individual_verification.get("billing_status", ""),
        "owner_name": owner_user.full_name() if owner_user and hasattr(owner_user, "full_name") else (owner_user.get_full_name() if owner_user else ""),
        "owner_email": owner_user.email if owner_user else "",
        "requested_product_slug": requested_product.slug if requested_product else requested_product_slug,
        "requested_product_name": requested_product.name if requested_product else requested_product_slug,
        "enabled_products": _enabled_products(company.workspace),
    }


def _platform_client_company_queryset():
    owner_admin_assignment = UserProductRoleAssignment.objects.filter(
        workspace=OuterRef("workspace"),
        user__workspace_memberships__workspace=OuterRef("workspace"),
        user__workspace_memberships__membership_type="owner",
        user__workspace_memberships__is_active=True,
        is_active=True,
    ).filter(
        Q(role__name__in={"client_admin", "nexus_admin"})
        | Q(role__code__in={"client-admin", "nexus-admin"})
        | Q(role__name__endswith="_admin")
        | Q(role__code__endswith="-admin")
    )
    return (
        CompanyProfile.objects.select_related("workspace", "approved_by")
        .annotate(has_owner_admin_assignment=Exists(owner_admin_assignment))
        .filter(Q(onboarding_type="organization") | Q(has_owner_admin_assignment=True))
    )


def _sync_company_product_access(company, product_slugs, *, approved, acted_by):
    products = []
    if product_slugs:
        products = list(Product.objects.filter(slug__in=product_slugs).order_by("sort_order", "name"))

    if not products and not approved:
        WorkspaceProduct.objects.filter(workspace=company.workspace).update(is_enabled=False)
        UserProductRoleAssignment.objects.filter(workspace=company.workspace).update(is_active=False)
        return

    if not products:
        return

    if not approved:
        WorkspaceProduct.objects.filter(workspace=company.workspace, product__in=products).update(is_enabled=False)
        UserProductRoleAssignment.objects.filter(workspace=company.workspace, product__in=products).update(is_active=False)
        return

    ensure_platform_menus()
    owner = _owner_membership(company.workspace)
    first_assignment = None
    for product in products:
        WorkspaceProduct.objects.update_or_create(
            workspace=company.workspace,
            product=product,
            defaults={"is_enabled": True, "created_by": acted_by},
        )
        if owner is None:
            continue
        role = get_default_product_admin_role(product)
        if role is None:
            continue
        assignment, _ = UserProductRoleAssignment.objects.update_or_create(
            user=owner.user,
            workspace=company.workspace,
            product=product,
            role=role,
            defaults={"is_active": True},
        )
        if first_assignment is None:
            first_assignment = assignment

    if first_assignment is not None:
        save_user_preference(
            owner.user,
            company.workspace,
            product=first_assignment.product,
            access_mode="live",
            role=first_assignment.role,
        )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def company_collection(request):
    error = _admin_error(request)
    if error:
        return error

    queryset = _platform_client_company_queryset().order_by("-created_at")
    status_filter = request.query_params.get("status")
    if status_filter:
        queryset = queryset.filter(status=status_filter)
    product_slug = normalize_product_slug(request.query_params.get("product_slug"))
    if product_slug and request.query_params.get("only_enabled") in {"1", "true", "yes"}:
        queryset = queryset.filter(workspace__workspace_products__product__slug=product_slug).distinct()
    return _no_store(Response([_serialize_company(company) for company in queryset], status=status.HTTP_200_OK))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def company_detail(request, workspace_id):
    error = _admin_error(request)
    if error:
        return error

    company = get_object_or_404(
        _platform_client_company_queryset(),
        workspace_id=workspace_id,
    )
    return _no_store(Response(_serialize_company(company), status=status.HTTP_200_OK))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def company_approval(request, workspace_id):
    error = _admin_error(request)
    if error:
        return error

    company = get_object_or_404(
        _platform_client_company_queryset(),
        workspace_id=workspace_id,
    )
    serializer = CompanyApprovalSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    product_slugs = _product_slugs_from_request(request)

    with transaction.atomic():
        company = update_company_approval(
            company,
            validated_data=serializer.validated_data,
            acted_by=request.user,
        )
        _sync_company_product_access(
            company,
            product_slugs,
            approved=company.status == "approved",
            acted_by=request.user,
        )

    company = CompanyProfile.objects.select_related("workspace", "approved_by").get(pk=company.pk)
    return _no_store(Response(_serialize_company(company), status=status.HTTP_200_OK))
