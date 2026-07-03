from dataclasses import dataclass

from workspaces.models import WorkspaceMembership

from .models import Product, UserProductRoleAssignment, WorkspaceProduct


PRODUCT_SLUG_ALIAS = {
    "concord": "loan",
    "supply": "provenza",
}


def normalize_product_slug(product_slug=""):
    normalized = str(product_slug or "").strip().lower()
    return PRODUCT_SLUG_ALIAS.get(normalized, normalized)


class ProductAccessError(Exception):
    def __init__(self, detail, *, status_code):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class WorkspaceProductAccess:
    membership: object
    workspace: object
    product: object
    workspace_product: object


def serialize_product(product):
    return {
        "id": str(product.id),
        "slug": product.slug,
        "name": product.name,
        "status": product.status,
        "sort_order": product.sort_order,
        "is_demo_enabled": product.is_demo_enabled,
        "default_landing_route": product.default_landing_route,
        "demo_landing_route": product.demo_landing_route,
        "config": product.config,
    }


def resolve_workspace_membership(user, workspace_id):
    membership = (
        WorkspaceMembership.objects.select_related("workspace")
        .filter(workspace_id=workspace_id, user=user, is_active=True)
        .first()
    )
    if membership is None:
        raise ProductAccessError(
            "Workspace not found or not accessible.",
            status_code=404,
        )
    return membership


def has_live_product_access(user, workspace, product):
    return UserProductRoleAssignment.objects.filter(
        user=user,
        workspace=workspace,
        product=product,
        is_active=True,
    ).exists()


def resolve_workspace_product_access(
    *,
    user,
    workspace_id,
    product_slug,
    require_enabled=True,
    require_live_access=False,
):
    membership = resolve_workspace_membership(user, workspace_id)
    product = Product.objects.filter(slug=normalize_product_slug(product_slug)).first()
    if product is None:
        raise ProductAccessError("Product not found.", status_code=404)

    workspace_product = WorkspaceProduct.objects.filter(
        workspace=membership.workspace,
        product=product,
    ).first()
    if require_enabled and (workspace_product is None or not workspace_product.is_enabled):
        raise ProductAccessError(
            "Product is not enabled for this workspace.",
            status_code=400,
        )
    if require_live_access and not has_live_product_access(user, membership.workspace, product):
        raise ProductAccessError(
            "You do not have live access to that product.",
            status_code=403,
        )
    return WorkspaceProductAccess(
        membership=membership,
        workspace=membership.workspace,
        product=product,
        workspace_product=workspace_product,
    )


def resolve_workspace_optional_product(workspace, product_slug):
    if not product_slug:
        return None

    product = Product.objects.filter(slug=normalize_product_slug(product_slug)).first()
    if product is None:
        raise ProductAccessError("Product not found.", status_code=404)

    workspace_product = WorkspaceProduct.objects.filter(
        workspace=workspace,
        product=product,
        is_enabled=True,
    ).first()
    if workspace_product is None:
        raise ProductAccessError(
            "Product is not enabled for this workspace.",
            status_code=400,
        )
    return product
