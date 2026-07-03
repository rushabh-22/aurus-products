from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta
import os
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db.models import Q
from django.utils import timezone

from accounts.context_service import get_workspace_available_contexts, save_user_preference
from accounts.menu_service import serialize_menu_item
from accounts.models import LoanOfficerProfile, Menu, Role, RoleMenu
from products.models import UserWorkspacePreference
from products.services import normalize_product_slug, serialize_product

from .models import Workspace, WorkspaceInvite, WorkspaceMembership


class WorkspaceManagementError(Exception):
    def __init__(self, detail, *, status_code=400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class NormalizedAssignment:
    product: object
    roles: tuple


@dataclass(frozen=True)
class WorkspaceManagementScope:
    workspace: object
    mode: str
    manageable_products: tuple
    requested_product_slug: str | None
    manager_role_names: tuple
    can_modify_membership_type: bool
    can_toggle_member_status: bool

    @property
    def can_manage_all_products(self):
        return self.mode == "workspace"

    @property
    def manageable_product_slugs(self):
        return tuple(product.slug for product in self.manageable_products)


def _serialize_user(user):
    return {
        "id": user.id,
        "email": user.email,
        "username": user.username,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "full_name": user.full_name() if hasattr(user, "full_name") else user.get_full_name(),
        "phone": getattr(user, "phone", ""),
        "mfa_enabled": getattr(user, "mfa_enabled", False),
        "loan_officer_profile": _serialize_loan_officer_profile_for_user(user),
    }


def _serialize_loan_officer_profile_for_user(user):
    try:
        profile = user.loan_officer_profile
    except LoanOfficerProfile.DoesNotExist:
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


def _serialize_workspace(workspace):
    return {
        "id": str(workspace.id),
        "name": workspace.name,
        "slug": workspace.slug,
        "status": workspace.status,
    }


def _build_frontend_invite_url(invite):
    base_url = (
        os.getenv("REF_BASE_URL")
        or os.getenv("CONCORD_APP_URL")
        or "https://dokrunch-frontend-production.up.railway.app"
    ).strip()
    url_parts = urlsplit(base_url)
    path = url_parts.path.rstrip("/")
    if not path:
        path = "/invites/accept"
    elif not path.endswith("/invites/accept"):
        path = f"{path}/invites/accept"

    query = dict(parse_qsl(url_parts.query, keep_blank_values=True))
    query.update({
        "ref": str(invite.token),
        "invite_type": "workspace_member",
    })
    return urlunsplit((
        url_parts.scheme,
        url_parts.netloc,
        path,
        urlencode(query),
        url_parts.fragment,
    ))


def _role_is_product_admin(role):
    role_name = str(getattr(role, "name", "") or "").strip().lower()
    role_code = str(getattr(role, "code", "") or "").strip().lower()
    return role_name == "client_admin" or role_name.endswith("_admin") or role_code.endswith("admin")


def _enabled_products_for_workspace(workspace):
    workspace_products = list(
        workspace.workspace_products.filter(is_enabled=True)
        .select_related("product")
        .order_by("product__sort_order", "product__name")
    )
    return tuple(workspace_product.product for workspace_product in workspace_products)


def _get_active_member_assignments(user, workspace, *, product_slugs=None):
    from products.models import UserProductRoleAssignment

    assignments = (
        UserProductRoleAssignment.objects.filter(
            user=user,
            workspace=workspace,
            is_active=True,
        )
        .select_related("product", "role")
        .order_by("product__sort_order", "role__priority", "role__name")
    )
    if product_slugs is not None:
        assignments = assignments.filter(product__slug__in=product_slugs)

    grouped_roles = defaultdict(list)
    product_map = {}
    for assignment in assignments:
        grouped_roles[assignment.product.slug].append(assignment.role)
        product_map[assignment.product.slug] = assignment.product

    normalized = []
    for product_slug, roles in grouped_roles.items():
        normalized.append(
            NormalizedAssignment(
                product=product_map[product_slug],
                roles=tuple(roles),
            )
        )
    return normalized


def _merge_assignments(existing_assignments, scoped_assignments, manageable_product_slugs):
    manageable_product_slug_set = set(manageable_product_slugs)
    preserved_assignments = [
        assignment
        for assignment in existing_assignments
        if assignment.product.slug not in manageable_product_slug_set
    ]
    return [*preserved_assignments, *scoped_assignments]


def _ensure_member_default_context(user, workspace, assignments):
    if not assignments:
        return None

    current_preference = (
        UserWorkspacePreference.objects.filter(user=user, workspace=workspace)
        .select_related("product", "role")
        .first()
    )
    if current_preference is not None and current_preference.access_mode == "live":
        for assignment in assignments:
            if assignment.product.id != current_preference.product_id:
                continue
            if current_preference.role_id is None:
                return current_preference
            if any(role.id == current_preference.role_id for role in assignment.roles):
                return current_preference

    selected_assignment = sorted(
        assignments,
        key=lambda item: (item.product.sort_order, item.product.name.lower()),
    )[0]
    selected_role = sorted(
        selected_assignment.roles,
        key=lambda role: (role.priority, role.name.lower(), role.pk),
    )[0]
    return save_user_preference(
        user,
        workspace,
        product=selected_assignment.product,
        access_mode="live",
        role=selected_role,
    )


def _serialize_management_scope(scope):
    return {
        "mode": scope.mode,
        "requested_product_slug": scope.requested_product_slug,
        "manageable_product_slugs": list(scope.manageable_product_slugs),
        "manager_role_names": list(scope.manager_role_names),
        "can_manage_all_products": scope.can_manage_all_products,
        "can_modify_membership_type": scope.can_modify_membership_type,
        "can_toggle_member_status": scope.can_toggle_member_status,
    }


def resolve_workspace_management_scope(user, workspace_id, requested_product_slug=None):
    workspace = Workspace.objects.filter(id=workspace_id).first()
    if workspace is None:
        raise WorkspaceManagementError("Workspace not found.", status_code=404)

    membership = WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=user,
        is_active=True,
    ).first()
    if membership is None:
        raise WorkspaceManagementError("Workspace not found or not accessible.", status_code=404)

    enabled_products = _enabled_products_for_workspace(workspace)
    enabled_products_by_slug = {
        product.slug: product
        for product in enabled_products
    }
    normalized_requested_product_slug = normalize_product_slug(requested_product_slug) or None
    if (
        normalized_requested_product_slug
        and normalized_requested_product_slug not in enabled_products_by_slug
    ):
        raise WorkspaceManagementError(
            f"Product '{normalized_requested_product_slug}' is not enabled for this workspace.",
            status_code=400,
        )

    from products.models import UserProductRoleAssignment

    active_role_assignments = list(
        UserProductRoleAssignment.objects.filter(
            user=user,
            workspace=workspace,
            is_active=True,
        ).select_related("product", "role")
    )

    is_workspace_manager = (
        user.is_staff
        or user.is_superuser
        or membership.membership_type in {"owner", "admin"}
        or any(assignment.role.name == "client_admin" for assignment in active_role_assignments)
    )
    if is_workspace_manager:
        manager_role_names = tuple(
            sorted(
                {
                    assignment.role.name
                    for assignment in active_role_assignments
                    if _role_is_product_admin(assignment.role)
                }
            )
        )
        return WorkspaceManagementScope(
            workspace=workspace,
            mode="workspace",
            manageable_products=enabled_products,
            requested_product_slug=normalized_requested_product_slug,
            manager_role_names=manager_role_names,
            can_modify_membership_type=True,
            can_toggle_member_status=True,
        )

    if not normalized_requested_product_slug:
        raise WorkspaceManagementError(
            "Open Team & Roles from the product you administer.",
            status_code=403,
        )

    requested_product = enabled_products_by_slug[normalized_requested_product_slug]
    product_admin_assignments = [
        assignment
        for assignment in active_role_assignments
        if assignment.product_id == requested_product.id and _role_is_product_admin(assignment.role)
    ]
    if not product_admin_assignments:
        raise WorkspaceManagementError(
            "You do not have permission to manage team members for this product.",
            status_code=403,
        )

    return WorkspaceManagementScope(
        workspace=workspace,
        mode="product",
        manageable_products=(requested_product,),
        requested_product_slug=normalized_requested_product_slug,
        manager_role_names=tuple(sorted({assignment.role.name for assignment in product_admin_assignments})),
        can_modify_membership_type=False,
        can_toggle_member_status=False,
    )


def _enabled_products_by_slug(workspace):
    return {
        workspace_product.product.slug: workspace_product.product
        for workspace_product in workspace.workspace_products.filter(is_enabled=True).select_related("product")
    }


def normalize_member_assignments(workspace, assignment_payload, *, allowed_product_slugs=None):
    assignment_payload = assignment_payload or []
    enabled_products = _enabled_products_by_slug(workspace)
    allowed_product_slug_set = set(allowed_product_slugs or [])
    normalized = []

    for assignment in assignment_payload:
        product_slug = normalize_product_slug(assignment["product_slug"])
        if allowed_product_slug_set and product_slug not in allowed_product_slug_set:
            raise WorkspaceManagementError(
                f"You can only manage product roles for: {', '.join(sorted(allowed_product_slug_set))}.",
                status_code=403,
            )
        product = enabled_products.get(product_slug)
        if product is None:
            raise WorkspaceManagementError(
                f"Product '{product_slug}' is not enabled for this workspace.",
                status_code=400,
            )

        unique_role_names = []
        for role_name in assignment.get("roles") or []:
            cleaned = str(role_name).strip()
            if cleaned and cleaned not in unique_role_names:
                unique_role_names.append(cleaned)
        if not unique_role_names:
            raise WorkspaceManagementError(
                f"At least one role is required for product '{product_slug}'.",
                status_code=400,
            )

        role_queryset = (
            Role.objects.filter(product=product, name__in=unique_role_names)
            .order_by("priority", "name")
        )
        roles = list(role_queryset)
        found_role_names = {role.name for role in roles}
        missing_role_names = [role_name for role_name in unique_role_names if role_name not in found_role_names]
        if missing_role_names:
            raise WorkspaceManagementError(
                f"Unknown role(s) for product '{product_slug}': {', '.join(missing_role_names)}.",
                status_code=400,
            )

        normalized.append(NormalizedAssignment(product=product, roles=tuple(roles)))

    return normalized


def _assignment_snapshot(assignments):
    return [
        {
            "product_slug": assignment.product.slug,
            "roles": [role.name for role in assignment.roles],
        }
        for assignment in sorted(assignments, key=lambda item: (item.product.sort_order, item.product.name.lower()))
    ]


def replace_member_product_roles(user, workspace, assignments):
    from products.models import UserProductRoleAssignment

    existing_assignments = list(
        UserProductRoleAssignment.objects.filter(user=user, workspace=workspace).select_related("product", "role")
    )
    desired_role_keys = {
        (assignment.product.id, role.id)
        for assignment in assignments
        for role in assignment.roles
    }

    for existing_assignment in existing_assignments:
        is_active = (existing_assignment.product_id, existing_assignment.role_id) in desired_role_keys
        if existing_assignment.is_active != is_active:
            existing_assignment.is_active = is_active
            existing_assignment.save(update_fields=["is_active", "updated_at"])

    for assignment in assignments:
        for role in assignment.roles:
            UserProductRoleAssignment.objects.update_or_create(
                user=user,
                workspace=workspace,
                product=assignment.product,
                role=role,
                defaults={"is_active": True},
            )


def _assignment_role_names(assignments):
    return {
        role.name
        for assignment in assignments or []
        for role in assignment.roles
    }


def apply_member_profile_fields(member_user, workspace, validated_data, assignments=None):
    user_updated_fields = []
    if "phone" in validated_data and getattr(member_user, "phone", "") != validated_data["phone"]:
        member_user.phone = validated_data["phone"]
        user_updated_fields.append("phone")
    if user_updated_fields:
        member_user.save(update_fields=user_updated_fields)

    profile_fields = ("nmls_id", "business_address", "dre_number", "dre_expiry")
    has_profile_payload = any(field in validated_data for field in profile_fields)
    if "loan_officer" not in _assignment_role_names(assignments) and not has_profile_payload:
        return

    profile, _created = LoanOfficerProfile.objects.get_or_create(
        user=member_user,
        defaults={
            "company_name": workspace.name,
            "verification_status": "pending",
        },
    )
    profile_updated_fields = []
    field_map = {
        "nmls_id": "nmls_id",
        "business_address": "business_address",
        "dre_number": "dre_number",
        "dre_expiry": "dre_expiry",
    }
    for payload_field, model_field in field_map.items():
        if payload_field not in validated_data:
            continue
        next_value = validated_data[payload_field]
        if getattr(profile, model_field) != next_value:
            setattr(profile, model_field, next_value)
            profile_updated_fields.append(model_field)
    if not profile.company_name:
        profile.company_name = workspace.name
        profile_updated_fields.append("company_name")
    if profile_updated_fields:
        profile.save(update_fields=list(dict.fromkeys(profile_updated_fields)))


def revoke_pending_invites_for_member(workspace, email):
    WorkspaceInvite.objects.filter(
        workspace=workspace,
        email__iexact=email,
        status="pending",
    ).update(status="revoked", updated_at=timezone.now())


def serialize_workspace_invite(invite, *, visible_product_slugs=None):
    assignment_snapshot = invite.assignment_snapshot or []
    if visible_product_slugs is not None:
        visible_product_slug_set = set(visible_product_slugs)
        assignment_snapshot = [
            assignment
            for assignment in assignment_snapshot
            if assignment.get("product_slug") in visible_product_slug_set
        ]

    return {
        "id": str(invite.id),
        "workspace": _serialize_workspace(invite.workspace),
        "email": invite.email,
        "first_name": invite.first_name,
        "last_name": invite.last_name,
        "membership_type": invite.membership_type,
        "status": invite.status,
        "invite_token": str(invite.token),
        "ref_code": str(invite.token),
        "ref_url": _build_frontend_invite_url(invite),
        "invite_url": _build_frontend_invite_url(invite),
        "api_detail_url": f"/api/workspaces/invites/{invite.token}/",
        "api_accept_url": f"/api/workspaces/invites/{invite.token}/accept/",
        "invited_by_email": invite.invited_by.email if invite.invited_by_id else None,
        "expires_at": invite.expires_at.isoformat(),
        "accepted_at": invite.accepted_at.isoformat() if invite.accepted_at else None,
        "assignment_snapshot": assignment_snapshot,
        "created_at": invite.created_at.isoformat(),
        "updated_at": invite.updated_at.isoformat(),
    }


def serialize_workspace_member(membership, *, visible_product_slugs=None):
    from products.models import UserProductRoleAssignment

    visible_product_slug_set = set(visible_product_slugs or [])
    contexts = {
        context["product"]["slug"]: context
        for context in get_workspace_available_contexts(membership.user, membership.workspace)
        if context["access_mode"] == "live"
        and (not visible_product_slug_set or context["product"]["slug"] in visible_product_slug_set)
    }
    grouped_roles = defaultdict(list)
    assignments = (
        UserProductRoleAssignment.objects.filter(
            user=membership.user,
            workspace=membership.workspace,
            is_active=True,
        )
        .select_related("product", "role")
        .order_by("product__sort_order", "role__priority", "role__name")
    )
    if visible_product_slug_set:
        assignments = assignments.filter(product__slug__in=visible_product_slug_set)

    for assignment in assignments:
        grouped_roles[assignment.product].append(assignment.role)

    product_assignments = []
    for product, roles in grouped_roles.items():
        context = contexts.get(product.slug)
        product_assignments.append(
            {
                "product": serialize_product(product),
                "roles": [role.name for role in roles],
                "menu_items": context["menu_items"] if context else [],
                "landing_route": context["landing_route"] if context else product.default_landing_route,
            }
        )

    return {
        "workspace": _serialize_workspace(membership.workspace),
        "user": _serialize_user(membership.user),
        "membership_type": membership.membership_type,
        "is_active": membership.is_active,
        "product_assignments": product_assignments,
        "created_at": membership.created_at.isoformat(),
        "updated_at": membership.updated_at.isoformat(),
    }


def build_workspace_members_payload(user, workspace_id, *, requested_product_slug=None):
    scope = resolve_workspace_management_scope(
        user,
        workspace_id,
        requested_product_slug=requested_product_slug,
    )
    visible_product_slugs = scope.manageable_product_slugs if not scope.can_manage_all_products else None
    members = [
        serialize_workspace_member(membership, visible_product_slugs=visible_product_slugs)
        for membership in WorkspaceMembership.objects.filter(workspace=scope.workspace)
        .select_related("user", "workspace")
        .filter(
            Q(
                user__product_role_assignments__workspace=scope.workspace,
                user__product_role_assignments__is_active=True,
                user__product_role_assignments__product__slug__in=scope.manageable_product_slugs,
            )
            if not scope.can_manage_all_products
            else Q()
        )
        .distinct()
        .order_by("membership_type", "user__email")
    ]
    invites = [
        serialize_workspace_invite(invite, visible_product_slugs=visible_product_slugs)
        for invite in WorkspaceInvite.objects.filter(workspace=scope.workspace)
        .select_related("workspace", "invited_by")
        .order_by("-created_at")
        if scope.can_manage_all_products
        or any(
            assignment.get("product_slug") in scope.manageable_product_slugs
            for assignment in (invite.assignment_snapshot or [])
        )
    ]
    return {
        "workspace": _serialize_workspace(scope.workspace),
        "management_scope": _serialize_management_scope(scope),
        "members": members,
        "invites": invites,
    }


def build_workspace_member_catalog(user, workspace_id, *, requested_product_slug=None):
    scope = resolve_workspace_management_scope(
        user,
        workspace_id,
        requested_product_slug=requested_product_slug,
    )
    products = []
    for workspace_product in scope.workspace.workspace_products.filter(
        is_enabled=True,
        product__slug__in=scope.manageable_product_slugs,
    ).select_related("product"):
        product = workspace_product.product
        roles = list(Role.objects.filter(product=product).order_by("priority", "name"))
        menus = list(Menu.objects.filter(product=product, is_active=True).select_related("parent").order_by("category", "order", "name"))
        role_menus = (
            RoleMenu.objects.filter(role__product=product)
            .select_related("role", "menu")
            .order_by("role__priority", "menu__order", "menu__name")
        )
        role_menu_map = defaultdict(list)
        for role_menu in role_menus:
            role_menu_map[role_menu.role.name].append(
                {
                    "menu_id": role_menu.menu.id,
                    "menu_code": role_menu.menu.code,
                    "menu_name": role_menu.menu.name,
                    "menu_url": role_menu.menu.url,
                    "is_default_landing": role_menu.is_default_landing,
                }
            )
        products.append(
            {
                "product": serialize_product(product),
                "roles": [
                    {
                        "id": role.id,
                        "name": role.name,
                        "code": role.code,
                        "priority": role.priority,
                    }
                    for role in roles
                ],
                "menus": [serialize_menu_item(menu) for menu in menus],
                "role_menus": role_menu_map,
            }
        )

    return {
        "workspace": _serialize_workspace(scope.workspace),
        "management_scope": _serialize_management_scope(scope),
        "products": products,
    }


def create_workspace_member(user, workspace_id, validated_data, *, requested_product_slug=None):
    scope = resolve_workspace_management_scope(
        user,
        workspace_id,
        requested_product_slug=requested_product_slug,
    )
    assignments = normalize_member_assignments(
        scope.workspace,
        validated_data.get("assignments"),
        allowed_product_slugs=None if scope.can_manage_all_products else scope.manageable_product_slugs,
    )
    if not assignments:
        raise WorkspaceManagementError("Assign at least one product role before saving.", status_code=400)

    email = validated_data["email"].strip().lower()
    send_invite = validated_data.get("send_invite", True)
    requested_membership_type = validated_data.get("membership_type", "member")
    if not scope.can_modify_membership_type and requested_membership_type != "member":
        raise WorkspaceManagementError("Product admins can only create members with member access.", status_code=403)

    User = get_user_model()

    existing_membership = WorkspaceMembership.objects.filter(
        workspace=scope.workspace,
        user__email__iexact=email,
        is_active=True,
    ).select_related("user", "workspace").first()
    if existing_membership is not None and send_invite:
        raise WorkspaceManagementError("That user is already an active member of the workspace.", status_code=400)

    if send_invite:
        existing_user = User.objects.filter(email__iexact=email).first()
        existing_assignments = (
            _get_active_member_assignments(existing_user, scope.workspace)
            if existing_user is not None
            else []
        )
        final_assignments = (
            assignments
            if scope.can_manage_all_products
            else _merge_assignments(existing_assignments, assignments, scope.manageable_product_slugs)
        )
        invite = WorkspaceInvite.objects.filter(
            workspace=scope.workspace,
            email__iexact=email,
            status="pending",
        ).first()
        invite_defaults = {
            "user": existing_user,
            "first_name": validated_data.get("first_name", ""),
            "last_name": validated_data.get("last_name", ""),
            "membership_type": requested_membership_type,
            "assignment_snapshot": _assignment_snapshot(final_assignments),
            "invited_by": user,
            "expires_at": timezone.now() + timedelta(days=7),
        }
        if invite is None:
            invite = WorkspaceInvite.objects.create(
                workspace=scope.workspace,
                email=email,
                **invite_defaults,
            )
        else:
            for field, value in invite_defaults.items():
                setattr(invite, field, value)
            invite.save(
                update_fields=[
                    "user",
                    "first_name",
                    "last_name",
                    "membership_type",
                    "assignment_snapshot",
                    "invited_by",
                    "expires_at",
                    "updated_at",
                ]
            )
        return {
            "mode": "invite",
            "workspace": _serialize_workspace(scope.workspace),
            "management_scope": _serialize_management_scope(scope),
            "invite": serialize_workspace_invite(invite),
        }

    member_user = User.objects.filter(email__iexact=email).first()
    if member_user is None:
        password = validated_data.get("password") or ""
        if not password:
            raise WorkspaceManagementError("Password is required when creating a new member directly.", status_code=400)
        member_user = User.objects.create_user(
            username=email,
            email=email,
            password=password,
            first_name=validated_data.get("first_name", ""),
            last_name=validated_data.get("last_name", ""),
        )
    else:
        updated_fields = []
        first_name = validated_data.get("first_name")
        last_name = validated_data.get("last_name")
        password = validated_data.get("password") or ""
        if first_name is not None and member_user.first_name != first_name:
            member_user.first_name = first_name
            updated_fields.append("first_name")
        if last_name is not None and member_user.last_name != last_name:
            member_user.last_name = last_name
            updated_fields.append("last_name")
        if password:
            member_user.set_password(password)
            updated_fields.append("password")
        if updated_fields:
            member_user.save(update_fields=updated_fields)

    existing_member_membership = WorkspaceMembership.objects.filter(
        user=member_user,
        workspace=scope.workspace,
    ).first()
    membership_defaults = {
        "membership_type": (
            requested_membership_type
            if scope.can_modify_membership_type or existing_member_membership is None
            else existing_member_membership.membership_type
        ),
        "is_active": True,
    }
    membership, _ = WorkspaceMembership.objects.update_or_create(
        user=member_user,
        workspace=scope.workspace,
        defaults=membership_defaults,
    )
    existing_assignments = _get_active_member_assignments(member_user, scope.workspace)
    final_assignments = (
        assignments
        if scope.can_manage_all_products
        else _merge_assignments(existing_assignments, assignments, scope.manageable_product_slugs)
    )
    replace_member_product_roles(member_user, scope.workspace, final_assignments)
    apply_member_profile_fields(member_user, scope.workspace, validated_data, final_assignments)
    _ensure_member_default_context(member_user, scope.workspace, final_assignments)
    revoke_pending_invites_for_member(scope.workspace, email)
    membership.refresh_from_db()
    return {
        "mode": "member",
        "workspace": _serialize_workspace(scope.workspace),
        "management_scope": _serialize_management_scope(scope),
        "member": serialize_workspace_member(membership),
    }


def get_workspace_member(user, workspace_id, member_user_id, *, requested_product_slug=None):
    scope = resolve_workspace_management_scope(
        user,
        workspace_id,
        requested_product_slug=requested_product_slug,
    )
    membership = (
        WorkspaceMembership.objects.filter(workspace=scope.workspace, user_id=member_user_id)
        .select_related("user", "workspace")
        .first()
    )
    if membership is None:
        raise WorkspaceManagementError("Workspace member not found.", status_code=404)
    if not scope.can_manage_all_products:
        visible_assignments = _get_active_member_assignments(
            membership.user,
            scope.workspace,
            product_slugs=scope.manageable_product_slugs,
        )
        if not visible_assignments:
            raise WorkspaceManagementError("Workspace member not found.", status_code=404)
    return membership, scope


def update_workspace_member(user, workspace_id, member_user_id, validated_data, *, requested_product_slug=None):
    membership, scope = get_workspace_member(
        user,
        workspace_id,
        member_user_id,
        requested_product_slug=requested_product_slug,
    )
    assignments = None
    if "assignments" in validated_data:
        assignments = normalize_member_assignments(
            membership.workspace,
            validated_data.get("assignments"),
            allowed_product_slugs=None if scope.can_manage_all_products else scope.manageable_product_slugs,
        )

    updated_fields = []
    if "membership_type" in validated_data and membership.membership_type != validated_data["membership_type"]:
        if not scope.can_modify_membership_type:
            raise WorkspaceManagementError("Product admins cannot change workspace membership type.", status_code=403)
        membership.membership_type = validated_data["membership_type"]
        updated_fields.append("membership_type")
    if "is_active" in validated_data and membership.is_active != validated_data["is_active"]:
        if not scope.can_toggle_member_status:
            raise WorkspaceManagementError("Product admins cannot change workspace member status.", status_code=403)
        membership.is_active = validated_data["is_active"]
        updated_fields.append("is_active")
    if updated_fields:
        membership.save(update_fields=[*updated_fields, "updated_at"])

    member_user = membership.user
    user_updated_fields = []
    if "first_name" in validated_data and member_user.first_name != validated_data["first_name"]:
        member_user.first_name = validated_data["first_name"]
        user_updated_fields.append("first_name")
    if "last_name" in validated_data and member_user.last_name != validated_data["last_name"]:
        member_user.last_name = validated_data["last_name"]
        user_updated_fields.append("last_name")
    if user_updated_fields:
        member_user.save(update_fields=user_updated_fields)

    if assignments is not None:
        existing_assignments = _get_active_member_assignments(member_user, membership.workspace)
        final_assignments = (
            assignments
            if scope.can_manage_all_products
            else _merge_assignments(existing_assignments, assignments, scope.manageable_product_slugs)
        )
        replace_member_product_roles(
            member_user,
            membership.workspace,
            final_assignments if membership.is_active else [],
        )
        if membership.is_active:
            _ensure_member_default_context(member_user, membership.workspace, final_assignments)
    elif "is_active" in validated_data and not membership.is_active and scope.can_toggle_member_status:
        replace_member_product_roles(member_user, membership.workspace, [])
    if any(
        field in validated_data
        for field in ("phone", "nmls_id", "business_address", "dre_number", "dre_expiry")
    ):
        active_assignments = assignments
        if active_assignments is None:
            active_assignments = _get_active_member_assignments(member_user, membership.workspace)
        apply_member_profile_fields(member_user, membership.workspace, validated_data, active_assignments)

    membership.refresh_from_db()
    return serialize_workspace_member(
        membership,
        visible_product_slugs=None if scope.can_manage_all_products else scope.manageable_product_slugs,
    )


def deactivate_workspace_member(user, workspace_id, member_user_id, *, requested_product_slug=None):
    membership, scope = get_workspace_member(
        user,
        workspace_id,
        member_user_id,
        requested_product_slug=requested_product_slug,
    )
    if not scope.can_toggle_member_status:
        raise WorkspaceManagementError("Product admins cannot deactivate workspace members.", status_code=403)
    if membership.is_active:
        membership.is_active = False
        membership.save(update_fields=["is_active", "updated_at"])
    replace_member_product_roles(membership.user, membership.workspace, [])
    membership.refresh_from_db()
    return serialize_workspace_member(membership)


def get_workspace_invite(token, *, allow_expired=False):
    try:
        invite = WorkspaceInvite.objects.filter(token=token).select_related("workspace", "invited_by", "user").first()
    except (TypeError, ValueError, ValidationError):
        raise WorkspaceManagementError("Invite not found.", status_code=404)
    if invite is None:
        raise WorkspaceManagementError("Invite not found.", status_code=404)
    if invite.status == "pending" and invite.expires_at <= timezone.now():
        invite.status = "expired"
        invite.save(update_fields=["status", "updated_at"])
    if not allow_expired and invite.status != "pending":
        raise WorkspaceManagementError("Invite is no longer active.", status_code=400)
    return invite


def accept_workspace_invite(token, validated_data, *, actor=None):
    invite = get_workspace_invite(token)
    User = get_user_model()
    email = (validated_data.get("email") or invite.email).strip().lower()
    if email != invite.email.lower():
        raise WorkspaceManagementError("Invite email does not match.", status_code=400)

    if actor is not None and getattr(actor, "is_authenticated", False) and actor.email.lower() == invite.email.lower():
        member_user = actor
    else:
        member_user = User.objects.filter(email__iexact=invite.email).first()
        password = validated_data.get("password") or ""
        if member_user is None:
            if not password:
                raise WorkspaceManagementError("Password is required to accept this invite.", status_code=400)
            member_user = User.objects.create_user(
                username=invite.email,
                email=invite.email,
                password=password,
                first_name=validated_data.get("first_name") or invite.first_name,
                last_name=validated_data.get("last_name") or invite.last_name,
            )
        elif password and not member_user.check_password(password):
            raise WorkspaceManagementError("Invalid password for the invited user.", status_code=403)

    updated_user_fields = []
    first_name = validated_data.get("first_name")
    last_name = validated_data.get("last_name")
    if first_name and member_user.first_name != first_name:
        member_user.first_name = first_name
        updated_user_fields.append("first_name")
    elif invite.first_name and not member_user.first_name:
        member_user.first_name = invite.first_name
        updated_user_fields.append("first_name")
    if last_name and member_user.last_name != last_name:
        member_user.last_name = last_name
        updated_user_fields.append("last_name")
    elif invite.last_name and not member_user.last_name:
        member_user.last_name = invite.last_name
        updated_user_fields.append("last_name")
    if updated_user_fields:
        member_user.save(update_fields=updated_user_fields)

    if validated_data.get("enroll_mfa") and not member_user.mfa_enabled:
        member_user.mfa_enabled = True
        member_user.save(update_fields=["mfa_enabled"])

    membership, _ = WorkspaceMembership.objects.update_or_create(
        user=member_user,
        workspace=invite.workspace,
        defaults={
            "membership_type": invite.membership_type,
            "is_active": True,
        },
    )
    assignments = normalize_member_assignments(invite.workspace, invite.assignment_snapshot)
    invite_product_slugs = {assignment.product.slug for assignment in assignments}
    existing_assignments = _get_active_member_assignments(member_user, invite.workspace)
    assignments = [
        *[
            assignment
            for assignment in existing_assignments
            if assignment.product.slug not in invite_product_slugs
        ],
        *assignments,
    ]
    replace_member_product_roles(member_user, invite.workspace, assignments)
    _ensure_member_default_context(member_user, invite.workspace, assignments)

    invite.status = "accepted"
    invite.accepted_at = timezone.now()
    invite.user = member_user
    invite.save(update_fields=["status", "accepted_at", "user", "updated_at"])
    membership.refresh_from_db()
    return {
        "workspace": _serialize_workspace(invite.workspace),
        "invite": serialize_workspace_invite(invite),
        "member": serialize_workspace_member(membership),
    }
