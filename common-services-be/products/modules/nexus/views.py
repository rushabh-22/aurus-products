from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from products.models import ProductRecord
from products.services import ProductAccessError, resolve_workspace_product_access

from .models import NexusWorkflow
from .reconciliation import build_reconciliation_groups
from .serializers import NexusWorkflowSerializer
from documents.models import UploadedDocument


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def nexus_workflow_collection(request):
    if request.method == "GET":
        try:
            product_access = resolve_workspace_product_access(
                user=request.user,
                workspace_id=request.query_params.get("workspace_id"),
                product_slug="nexus",
                require_enabled=True,
                require_live_access=True,
            )
        except ProductAccessError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)

        queryset = NexusWorkflow.objects.filter(workspace=product_access.workspace).select_related("product_record")
        return Response(NexusWorkflowSerializer(queryset, many=True).data)

    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=request.data.get("workspace_id"),
            product_slug="nexus",
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    product_record = ProductRecord.objects.create(
        workspace=product_access.workspace,
        product=product_access.product,
        external_ref=request.data.get("external_ref", ""),
        title=request.data["title"],
        created_by=request.user,
    )
    workflow = NexusWorkflow.objects.create(
        workspace=product_access.workspace,
        product_record=product_record,
        created_by=request.user,
        title=request.data["title"],
        status=request.data.get("status") or "new",
        data=request.data.get("data") or {},
    )
    return Response(NexusWorkflowSerializer(workflow).data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def nexus_workflow_detail(request, workflow_id):
    workflow = get_object_or_404(
        NexusWorkflow.objects.select_related("product_record", "workspace"),
        pk=workflow_id,
        workspace__memberships__user=request.user,
        workspace__memberships__is_active=True,
    )
    try:
        resolve_workspace_product_access(
            user=request.user,
            workspace_id=workflow.workspace_id,
            product_slug="nexus",
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    return Response(NexusWorkflowSerializer(workflow).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def nexus_reconciliation_collection(request):
    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=request.query_params.get("workspace_id"),
            product_slug="nexus",
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    queryset = (
        UploadedDocument.objects.filter(
            workspace=product_access.workspace,
            product_record__product=product_access.product,
        )
        .select_related("document_type", "task")
        .order_by("-updated_at")
    )

    record_id = request.query_params.get("record_id")
    if record_id:
        queryset = queryset.filter(product_record_id=record_id)

    groups = build_reconciliation_groups(queryset)
    return Response(groups, status=status.HTTP_200_OK)
