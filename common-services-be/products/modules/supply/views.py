from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from products.models import Product, ProductRecord, WorkspaceProduct
from products.services import normalize_product_slug
from workspaces.models import WorkspaceMembership

from .models import SupplyWorkflow
from .serializers import SupplyWorkflowSerializer


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def supply_workflow_collection(request):
    if request.method == "GET":
        workspace_id = request.query_params.get("workspace_id")
        workspace = get_object_or_404(
            WorkspaceMembership.objects.select_related("workspace"),
            workspace_id=workspace_id,
            user=request.user,
            is_active=True,
        ).workspace
        queryset = SupplyWorkflow.objects.filter(workspace=workspace).select_related("product_record")
        return Response(SupplyWorkflowSerializer(queryset, many=True).data)

    workspace = get_object_or_404(
        WorkspaceMembership.objects.select_related("workspace"),
        workspace_id=request.data.get("workspace_id"),
        user=request.user,
        is_active=True,
    ).workspace
    product = Product.objects.get(slug=normalize_product_slug("provenza"))
    WorkspaceProduct.objects.get_or_create(workspace=workspace, product=product)
    product_record = ProductRecord.objects.create(
        workspace=workspace,
        product=product,
        external_ref=request.data.get("external_ref", ""),
        title=request.data["title"],
        created_by=request.user,
    )
    workflow = SupplyWorkflow.objects.create(
        workspace=workspace,
        product_record=product_record,
        created_by=request.user,
        title=request.data["title"],
        status=request.data.get("status") or "new",
        data=request.data.get("data") or {},
    )
    return Response(SupplyWorkflowSerializer(workflow).data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def supply_workflow_detail(request, workflow_id):
    workflow = get_object_or_404(
        SupplyWorkflow.objects.select_related("product_record", "workspace"),
        pk=workflow_id,
        workspace__memberships__user=request.user,
        workspace__memberships__is_active=True,
    )
    return Response(SupplyWorkflowSerializer(workflow).data)
