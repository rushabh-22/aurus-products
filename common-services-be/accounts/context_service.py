from collections import defaultdict
from dataclasses import dataclass

from django.core.exceptions import ObjectDoesNotExist

from accounts.menu_service import get_default_menu_for_roles, get_menu_items_for_context, get_primary_role
from products.models import (
    Product,
    UserProductPreference,
    UserProductRoleAssignment,
    UserWorkspacePreference,
    WorkspaceProduct,
)
from products.services import normalize_product_slug, serialize_product
from workspaces.models import WorkspaceMembership


class ContextDependencyError(Exception):
    def __init__(self, detail, *, status_code):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class ContextDependencies:
    workspace: object
    product: object
    role: object
    workspace_product: object


def ensure_workspace_live_entitlements(workspace):
    try:
        company_profile = workspace.company_profile
    except ObjectDoesNotExist:
        company_profile = None

    assignment = getattr(workspace, "plan_assignment", None)
    if company_profile is None or company_profile.status != "approved" or assignment is None:
        return

    selected_product_slugs = list((assignment.config_snapshot or {}).get("selected_product_slugs") or [])
    if not selected_product_slugs:
        selected_product_slugs = list(
            assignment.plan.plan_products.filter(is_enabled=True).values_list("product__slug", flat=True)
        )

    enabled_product_slugs = set(
        WorkspaceProduct.objects.filter(workspace=workspace, is_enabled=True).values_list("product__slug", flat=True)
    )
    owner_memberships = list(
        WorkspaceMembership.objects.filter(
            workspace=workspace,
            membership_type="owner",
            is_active=True,
        ).values("user_id")
    )
    owner_user_ids = [membership["user_id"] for membership in owner_memberships]
    owner_role_product_slugs = set(
        UserProductRoleAssignment.objects.filter(
            workspace=workspace,
            user_id__in=owner_user_ids,
            is_active=True,
        ).values_list("product__slug", flat=True)
    )

    expected_product_slugs = set(selected_product_slugs)
    if expected_product_slugs and expected_product_slugs.issubset(enabled_product_slugs) and expected_product_slugs.issubset(owner_role_product_slugs):
        return

    from billing.services import activate_workspace_plan

    activate_workspace_plan(
        workspace,
        assignment.plan,
        selected_product_slugs=selected_product_slugs or None,
        applied_by=assignment.applied_by,
    )


def serialize_user_profile(user):
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "full_name": user.full_name() if hasattr(user, "full_name") else user.get_full_name(),
        "mfa_enabled": getattr(user, "mfa_enabled", False),
    }


def get_memberships_for_user(user):
    return (
        WorkspaceMembership.objects.filter(user=user, is_active=True)
        .select_related("workspace")
        .order_by("workspace__name")
    )


def serialize_workspace_membership(membership):
    workspace = membership.workspace
    try:
        company_profile = workspace.company_profile
    except ObjectDoesNotExist:
        company_profile = None
    return {
        "id": str(workspace.id),
        "name": workspace.name,
        "slug": workspace.slug,
        "status": workspace.status,
        "membership_type": membership.membership_type,
        "logo_url": workspace.logo_url,
        "company_status": company_profile.status if company_profile else None,
    }


def _ordered_roles(roles):
    return sorted(
        roles or [],
        key=lambda role: (role.priority, role.name.lower(), role.pk),
    )


def _resolve_primary_role_name(roles):
    primary_role = get_primary_role(roles)
    return primary_role.name if primary_role else None


def _resolve_landing_route(user, workspace, product, access_mode, roles, menu_items):
    if access_mode == "demo":
        return product.demo_landing_route

    preference = (
        UserProductPreference.objects.filter(
            user=user,
            workspace=workspace,
            product=product,
            access_mode=access_mode,
        )
        .select_related("preferred_landing_menu")
        .first()
    )
    if preference and preference.preferred_landing_menu_id:
        return preference.preferred_landing_menu.url

    default_role_menu = get_default_menu_for_roles(roles)
    if default_role_menu is not None:
        return default_role_menu.menu.url

    if menu_items:
        return menu_items[0]["url"]
    return product.default_landing_route


def _base_context_payload(workspace, product, access_mode, *, user, roles=None, is_default=False):
    ordered_roles = _ordered_roles(roles)
    menu_items = get_menu_items_for_context(product, access_mode, roles=ordered_roles)
    landing_route = _resolve_landing_route(user, workspace, product, access_mode, ordered_roles, menu_items)
    return {
        "workspace": {
            "id": str(workspace.id),
            "name": workspace.name,
            "slug": workspace.slug,
        },
        "product": serialize_product(product),
        "access_mode": access_mode,
        "role": _resolve_primary_role_name(ordered_roles),
        "roles": [role.name for role in ordered_roles],
        "landing_route": landing_route,
        "is_default": is_default,
        "menu_items": menu_items,
    }


def _build_live_role_context(user, workspace, product, role):
    return _base_context_payload(
        workspace,
        product,
        "live",
        user=user,
        roles=[role] if role is not None else [],
    )


def _serialize_product_preference(preference):
    return {
        "workspace_id": str(preference.workspace_id),
        "product_slug": preference.product.slug,
        "access_mode": preference.access_mode,
        "preferred_landing_menu_id": preference.preferred_landing_menu_id,
        "preferred_landing_menu_url": preference.preferred_landing_menu.url
        if preference.preferred_landing_menu_id
        else None,
        "updated_at": preference.updated_at.isoformat(),
    }


def _serialize_workspace_preference(preference):
    return {
        "workspace_id": str(preference.workspace_id),
        "product_slug": preference.product.slug,
        "access_mode": preference.access_mode,
        "role": preference.role.name if preference.role else None,
        "updated_at": preference.updated_at.isoformat(),
    }


def get_workspace_available_contexts(user, workspace):
    ensure_workspace_live_entitlements(workspace)
    workspace_products = {
        workspace_product.product_id: workspace_product
        for workspace_product in WorkspaceProduct.objects.filter(
            workspace=workspace,
            is_enabled=True,
        ).select_related("product")
    }
    grouped_assignments = defaultdict(list)
    assignments = (
        UserProductRoleAssignment.objects.filter(
            user=user,
            workspace=workspace,
            is_active=True,
            product_id__in=workspace_products.keys(),
        )
        .select_related("product", "role")
        .order_by("product__sort_order", "role__priority", "role__name")
    )
    for assignment in assignments:
        grouped_assignments[assignment.product_id].append(assignment)

    contexts = []
    for workspace_product in sorted(
        workspace_products.values(),
        key=lambda item: (item.product.sort_order, item.product.name.lower()),
    ):
        product = workspace_product.product
        live_roles = [assignment.role for assignment in grouped_assignments.get(product.id, [])]
        if live_roles:
            contexts.append(
                _base_context_payload(
                    workspace,
                    product,
                    "live",
                    user=user,
                    roles=live_roles,
                )
            )
        if product.is_demo_enabled:
            contexts.append(
                _base_context_payload(
                    workspace,
                    product,
                    "demo",
                    user=user,
                )
            )

    return contexts


def get_user_preference(user, workspace):
    return (
        UserWorkspacePreference.objects.filter(user=user, workspace=workspace)
        .select_related("product", "role")
        .first()
    )


def serialize_saved_preference(preference):
    if preference is None:
        return None

    roles = []
    if preference.access_mode == "live":
        if preference.role_id:
            roles = [preference.role]
        else:
            role_queryset = (
                UserProductRoleAssignment.objects.filter(
                    user=preference.user,
                    workspace=preference.workspace,
                    product=preference.product,
                    is_active=True,
                )
                .select_related("role")
                .order_by("role__priority", "role__name")
            )
            roles = [assignment.role for assignment in role_queryset]

    payload = _base_context_payload(
        preference.workspace,
        preference.product,
        preference.access_mode,
        user=preference.user,
        roles=roles,
        is_default=True,
    )
    payload["updated_at"] = preference.updated_at.isoformat()
    return payload


def context_matches_payload(context, *, product_slug, access_mode, role_name):
    if context["product"]["slug"] != normalize_product_slug(product_slug):
        return False
    if context["access_mode"] != access_mode:
        return False
    if role_name and access_mode == "live":
        return role_name in context["roles"]
    return True


def resolve_workspace_for_user(user, workspace_id=None):
    memberships = list(get_memberships_for_user(user))
    if not memberships:
        return None
    if workspace_id:
        workspace_id = str(workspace_id)
        for membership in memberships:
            if str(membership.workspace_id) == workspace_id:
                return membership.workspace
        return None
    return memberships[0].workspace


def resolve_current_context(user, workspace, *, requested_context=None):
    available_contexts = get_workspace_available_contexts(user, workspace)
    if not available_contexts:
        return None, []

    if requested_context:
        requested_product_slug = normalize_product_slug(requested_context.get("product_slug"))
        if requested_context.get("access_mode") == "live" and requested_context.get("role_name"):
            assignments = (
                UserProductRoleAssignment.objects.filter(
                    user=user,
                    workspace=workspace,
                    product__slug=requested_product_slug,
                    role__name=requested_context.get("role_name"),
                    is_active=True,
                )
                .select_related("product", "role")
                .order_by("role__priority", "role__name")
            )
            selected_assignment = assignments.first()
            if selected_assignment is not None:
                return _build_live_role_context(
                    user,
                    workspace,
                    selected_assignment.product,
                    selected_assignment.role,
                ), available_contexts
        for context in available_contexts:
            if context_matches_payload(
                context,
                product_slug=requested_product_slug,
                access_mode=requested_context.get("access_mode"),
                role_name=requested_context.get("role_name"),
            ):
                return context, available_contexts

    preference = get_user_preference(user, workspace)
    if preference:
        if preference.access_mode == "live" and preference.role_id:
            payload = _build_live_role_context(
                user,
                workspace,
                preference.product,
                preference.role,
            )
            payload["is_default"] = True
            return payload, available_contexts
        for context in available_contexts:
            if context_matches_payload(
                context,
                product_slug=preference.product.slug,
                access_mode=preference.access_mode,
                role_name=preference.role.name if preference.role else None,
            ):
                context["is_default"] = True
                return context, available_contexts

    return available_contexts[0], available_contexts


def save_user_preference(user, workspace, *, product, access_mode, role=None):
    preference, _ = UserWorkspacePreference.objects.update_or_create(
        user=user,
        workspace=workspace,
        defaults={
            "product": product,
            "access_mode": access_mode,
            "role": role,
        },
    )
    return preference


def save_user_product_preference(
    user,
    workspace,
    *,
    product,
    access_mode,
    preferred_landing_menu=None,
):
    preference, _ = UserProductPreference.objects.update_or_create(
        user=user,
        workspace=workspace,
        product=product,
        access_mode=access_mode,
        defaults={"preferred_landing_menu": preferred_landing_menu},
    )
    return preference


def build_preferences_payload(user):
    return [
        _serialize_workspace_preference(preference)
        for preference in UserWorkspacePreference.objects.filter(user=user)
        .select_related("workspace", "product", "role")
        .order_by("workspace__name")
    ]


def build_product_preferences_payload(user):
    return [
        _serialize_product_preference(preference)
        for preference in UserProductPreference.objects.filter(user=user)
        .select_related("workspace", "product", "preferred_landing_menu")
        .order_by("workspace__name", "product__sort_order")
    ]


def build_session_payload(user, workspace=None, *, requested_context=None):
    memberships = list(get_memberships_for_user(user))
    active_workspace = workspace or (memberships[0].workspace if memberships else None)
    current_context = None
    available_contexts = []
    saved_preference = None
    if active_workspace is not None:
        current_context, available_contexts = resolve_current_context(
            user,
            active_workspace,
            requested_context=requested_context,
        )
        saved_preference = serialize_saved_preference(get_user_preference(user, active_workspace))

    active_workspace_payload = None
    if active_workspace is not None:
        active_membership = next(
            (membership for membership in memberships if membership.workspace_id == active_workspace.id),
            None,
        )
        if active_membership is not None:
            active_workspace_payload = serialize_workspace_membership(active_membership)

    return {
        "user": serialize_user_profile(user),
        "workspaces": [serialize_workspace_membership(membership) for membership in memberships],
        "active_workspace": active_workspace_payload,
        "current_context": current_context,
        "available_contexts": available_contexts,
        "saved_preference": saved_preference,
        "menu_items": current_context["menu_items"] if current_context else [],
    }


def build_product_discovery_payload(user, workspace):
    available_contexts = get_workspace_available_contexts(user, workspace)
    live_context_map = {
        context["product"]["id"]: context
        for context in available_contexts
        if context["access_mode"] == "live"
    }
    demo_context_map = {
        context["product"]["id"]: context
        for context in available_contexts
        if context["access_mode"] == "demo"
    }
    workspace_products = list(
        WorkspaceProduct.objects.filter(
            workspace=workspace,
            is_enabled=True,
        ).select_related("product")
    )

    products = []
    for workspace_product in sorted(
        workspace_products,
        key=lambda item: (item.product.sort_order, item.product.name.lower()),
    ):
        product = workspace_product.product
        product_id = str(product.id)
        live_context = live_context_map.get(product_id)
        demo_context = demo_context_map.get(product_id)
        products.append(
            {
                "product": serialize_product(product),
                "demo_available": product.is_demo_enabled,
                "live_contexts": [
                    {
                        "access_mode": live_context["access_mode"],
                        "role": live_context["role"],
                        "roles": live_context["roles"],
                        "landing_route": live_context["landing_route"],
                        "menu_items": live_context["menu_items"],
                    }
                ]
                if live_context
                else [],
                "demo_context": {
                    "access_mode": demo_context["access_mode"],
                    "landing_route": demo_context["landing_route"],
                    "menu_items": demo_context["menu_items"],
                }
                if demo_context
                else None,
            }
        )

    return {
        "workspace": {
            "id": str(workspace.id),
            "name": workspace.name,
            "slug": workspace.slug,
        },
        "products": products,
        "available_contexts": available_contexts,
    }


def resolve_context_dependencies(user, *, workspace_id, product_slug, access_mode, role_name=None):
    workspace = resolve_workspace_for_user(user, workspace_id=workspace_id)
    if workspace is None:
        raise ContextDependencyError(
            "Workspace not found or not accessible.",
            status_code=404,
        )

    ensure_workspace_live_entitlements(workspace)

    product = Product.objects.filter(slug=normalize_product_slug(product_slug)).first()
    if product is None:
        raise ContextDependencyError("Product not found.", status_code=404)

    workspace_product = WorkspaceProduct.objects.filter(
        workspace=workspace,
        product=product,
        is_enabled=True,
    ).first()
    if workspace_product is None:
        raise ContextDependencyError(
            "Product is not enabled for this workspace.",
            status_code=400,
        )

    role = None
    if access_mode == "live":
        assignments = (
            UserProductRoleAssignment.objects.filter(
                user=user,
                workspace=workspace,
                product=product,
                is_active=True,
            )
            .select_related("role")
            .order_by("role__priority", "role__name")
        )
        if not assignments.exists():
            raise ContextDependencyError(
                "You do not have live access to that product.",
                status_code=403,
            )
        if role_name:
            selected_assignment = assignments.filter(role__name=role_name).first()
            if selected_assignment is None:
                raise ContextDependencyError(
                    "You do not have live access to that product role.",
                    status_code=403,
                )
            role = selected_assignment.role
        else:
            primary_assignment = assignments.first()
            role = primary_assignment.role if primary_assignment else None
    elif not product.is_demo_enabled:
        raise ContextDependencyError(
            "Demo access is not enabled for this product.",
            status_code=400,
        )

    return ContextDependencies(
        workspace=workspace,
        product=product,
        role=role,
        workspace_product=workspace_product,
    )


def resolve_request_context(user, *, workspace_id=None, product_slug=None, access_mode=None, role_name=None):
    workspace = resolve_workspace_for_user(user, workspace_id=workspace_id)
    if workspace is None:
        return None

    requested_context = None
    if product_slug and access_mode:
        requested_context = {
            "product_slug": normalize_product_slug(product_slug),
            "access_mode": access_mode,
            "role_name": role_name,
        }
    current_context, _ = resolve_current_context(
        user,
        workspace,
        requested_context=requested_context,
    )
    return current_context
