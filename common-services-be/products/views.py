from django.db.models import Q
from django.utils.text import slugify
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.context_service import build_product_discovery_payload
from accounts.menu_service import serialize_menu_item
from accounts.models import Menu, Role
from billing.models import WorkspacePlanAssignment
from products.models import UserProductRoleAssignment, WorkspaceProduct
from products.registry import ensure_default_products
from workspaces.models import WorkspaceMembership

from .services import ProductAccessError, normalize_product_slug, resolve_workspace_membership


DEFAULT_SEAT_LIMIT = 4


def _no_store(response):
    response["Cache-Control"] = "no-store, max-age=0"
    response["Pragma"] = "no-cache"
    return response


def _positive_int_or_none(value):
    if value in (None, ""):
        return None
    try:
        parsed_value = int(value)
    except (TypeError, ValueError):
        return None
    return parsed_value if parsed_value > 0 else None


def _workspace_for_user(user, workspace_id=None):
    queryset = WorkspaceMembership.objects.select_related("workspace").filter(
        user=user,
        is_active=True,
    )
    if workspace_id:
        queryset = queryset.filter(workspace_id=workspace_id)
    membership = queryset.order_by("created_at").first()
    return membership.workspace if membership is not None else None


def _get_product(product_slug):
    ensure_default_products()
    slug = normalize_product_slug(product_slug or "loan")
    from .models import Product

    return Product.objects.filter(slug=slug).first()


def _role_code(value):
    raw_value = str(value or "").strip()
    return slugify(raw_value.replace("_", "-")) or raw_value.replace("_", "-")


def _get_product_role(product, role_name):
    normalized_role = str(role_name or "").strip()
    if not normalized_role or product is None:
        return None
    code = _role_code(normalized_role)
    return (
        Role.objects.filter(product=product)
        .filter(Q(name=normalized_role) | Q(code=code))
        .order_by("priority", "name")
        .first()
    )


def _has_global_role(user, role_name):
    if not getattr(user, "is_authenticated", False):
        return False
    if user.is_staff or user.is_superuser:
        return True
    return user.roles.filter(Q(name=role_name) | Q(code=_role_code(role_name))).exists()


def _workspace_product_enabled(workspace, product):
    if workspace is None or product is None:
        return False
    return WorkspaceProduct.objects.filter(
        workspace=workspace,
        product=product,
        is_enabled=True,
    ).exists()


def _user_has_role_access(user, workspace, product, role):
    if role is None:
        return False
    if _has_global_role(user, "dokrunch_admin"):
        return True
    if not _workspace_product_enabled(workspace, product):
        return False
    if UserProductRoleAssignment.objects.filter(
        user=user,
        workspace=workspace,
        product=product,
        role=role,
        is_active=True,
    ).exists():
        return True
    return user.roles.filter(id=role.id).exists()


def _menu_items_for_role(product, role):
    if product is None or role is None:
        return []
    menus = (
        Menu.objects.filter(product=product, is_active=True)
        .filter(role_menus__role=role)
        .select_related("parent")
        .distinct()
        .order_by("category", "order", "name")
    )
    return [serialize_menu_item(menu) for menu in menus]


def _all_product_menu_items(product):
    if product is None:
        return []
    menus = (
        Menu.objects.filter(product=product, is_active=True)
        .select_related("parent")
        .distinct()
        .order_by("category", "order", "name")
    )
    return [serialize_menu_item(menu) for menu in menus]


def _member_roles_for_product(member_user, workspace, product):
    assignments = (
        UserProductRoleAssignment.objects.filter(
            user=member_user,
            workspace=workspace,
            product=product,
            is_active=True,
        )
        .select_related("role")
        .order_by("role__priority", "role__name")
    )
    role_names = [assignment.role.name for assignment in assignments]
    if role_names:
        return role_names
    return list(
        member_user.roles.filter(Q(product=product) | Q(product__isnull=True))
        .order_by("priority", "name")
        .values_list("name", flat=True)
    )


def _loan_officer_profile_payload(member_user):
    try:
        profile = member_user.loan_officer_profile
    except Exception:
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


def _serialize_catalog_user(membership, product):
    member_user = membership.user
    role_names = _member_roles_for_product(member_user, membership.workspace, product)
    return {
        "id": member_user.id,
        "username": member_user.username,
        "email": member_user.email,
        "first_name": member_user.first_name,
        "last_name": member_user.last_name,
        "phone": getattr(member_user, "phone", ""),
        "role": role_names,
        "roles": role_names,
        "is_active": bool(member_user.is_active and membership.is_active),
        "membership_type": membership.membership_type,
        "created_at": membership.created_at.isoformat() if membership.created_at else None,
        "last_login": member_user.last_login.isoformat() if member_user.last_login else None,
        "loan_officer_profile": _loan_officer_profile_payload(member_user),
        "read_only": True,
    }


def _seat_limit_for_workspace_product(workspace, product):
    assignment = (
        WorkspacePlanAssignment.objects.select_related("plan")
        .filter(workspace=workspace)
        .first()
    )
    if assignment is None:
        return DEFAULT_SEAT_LIMIT
    snapshot = assignment.config_snapshot if isinstance(assignment.config_snapshot, dict) else {}
    for product_entry in snapshot.get("products") or []:
        user_limit = _positive_int_or_none(product_entry.get("user_limit"))
        if product_entry.get("product_slug") == product.slug and user_limit is not None:
            return user_limit
    snapshot_limits = snapshot.get("limits") if isinstance(snapshot.get("limits"), dict) else {}
    snapshot_user_limit = _positive_int_or_none(snapshot.get("max_users"))
    if snapshot_user_limit is None:
        snapshot_user_limit = _positive_int_or_none(snapshot_limits.get("max_users"))
    if snapshot_user_limit is not None:
        return snapshot_user_limit
    return assignment.plan.max_users or DEFAULT_SEAT_LIMIT


def _sort_users(users, sort_field, sort_order):
    reverse = sort_order != "asc"
    if sort_field == "email":
        key = lambda item: (item.get("email") or "").lower()
    elif sort_field == "name":
        key = lambda item: f"{item.get('first_name') or ''} {item.get('last_name') or ''} {item.get('email') or ''}".lower()
    elif sort_field == "last_login":
        key = lambda item: item.get("last_login") or ""
    else:
        key = lambda item: item.get("created_at") or ""
    return sorted(users, key=key, reverse=reverse)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_products(request):
    try:
        membership = resolve_workspace_membership(
            request.user,
            request.query_params.get("workspace_id"),
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    return _no_store(Response(build_product_discovery_payload(request.user, membership.workspace)))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def catalog_menus(request):
    product = _get_product(request.query_params.get("product_slug") or request.query_params.get("product"))
    role_name = str(request.query_params.get("role") or request.query_params.get("role_name") or "").strip()
    workspace = _workspace_for_user(request.user, request.query_params.get("workspace_id"))

    if product is None or not role_name:
        return _no_store(Response({"role_found": False, "menu_items": []}))

    if role_name == "dokrunch_admin":
        has_access = _has_global_role(request.user, "dokrunch_admin")
        return _no_store(Response(
            {
                "role_found": has_access,
                "menu_items": _all_product_menu_items(product) if has_access else [],
            }
        ))

    role = _get_product_role(product, role_name)
    has_access = _user_has_role_access(request.user, workspace, product, role)
    return _no_store(Response(
        {
            "role_found": bool(role and has_access),
            "menu_items": _menu_items_for_role(product, role) if has_access else [],
        }
    ))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def catalog_clients(request):
    product = _get_product(request.query_params.get("product_slug") or request.query_params.get("product"))
    workspace = _workspace_for_user(request.user, request.query_params.get("workspace_id"))
    if product is None or workspace is None:
        return _no_store(Response({"detail": "Workspace or product was not found."}, status=404))
    if not _workspace_product_enabled(workspace, product):
        return _no_store(Response({"detail": "Product is not enabled for this workspace."}, status=400))

    memberships = list(
        WorkspaceMembership.objects.filter(workspace=workspace)
        .select_related("workspace", "user")
        .order_by("membership_type", "user__email")
    )
    all_users = [_serialize_catalog_user(membership, product) for membership in memberships]
    users = all_users

    search = str(request.query_params.get("search") or "").strip().lower()
    if search:
        users = [
            item
            for item in users
            if search in (item.get("email") or "").lower()
            or search in (item.get("username") or "").lower()
            or search in f"{item.get('first_name') or ''} {item.get('last_name') or ''}".lower()
        ]

    role_filter = str(request.query_params.get("role") or "").strip()
    if role_filter and role_filter != "all":
        users = [item for item in users if role_filter in (item.get("role") or [])]

    status_filter = str(request.query_params.get("status") or "").strip()
    if status_filter == "active":
        users = [item for item in users if item.get("is_active")]
    elif status_filter == "inactive":
        users = [item for item in users if not item.get("is_active")]

    users = _sort_users(
        users,
        str(request.query_params.get("sort") or "created_at"),
        str(request.query_params.get("order") or "desc"),
    )
    seat_limit = _seat_limit_for_workspace_product(workspace, product)
    active_count = sum(1 for item in all_users if item.get("is_active"))
    return _no_store(Response(
        {
            "users": users,
            "count": len(users),
            "total_count": len(users),
            "seat_limit": seat_limit,
            "seat_used": active_count,
            "seat_remaining": max(seat_limit - active_count, 0),
        }
    ))
