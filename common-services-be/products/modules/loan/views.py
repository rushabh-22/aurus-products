from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from products.models import ProductRecord
from products.services import ProductAccessError, resolve_workspace_product_access

from .models import LoanApplication
from .serializers import LoanApplicationSerializer


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def loan_application_collection(request):
    if request.method == "GET":
        try:
            product_access = resolve_workspace_product_access(
                user=request.user,
                workspace_id=request.query_params.get("workspace_id"),
                product_slug="loan",
                require_enabled=True,
                require_live_access=True,
            )
        except ProductAccessError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)

        queryset = LoanApplication.objects.filter(workspace=product_access.workspace).select_related(
            "product_record",
            "applicant",
        )
        return Response(LoanApplicationSerializer(queryset, many=True).data)

    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=request.data.get("workspace_id"),
            product_slug="loan",
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    product_record = ProductRecord.objects.create(
        workspace=product_access.workspace,
        product=product_access.product,
        external_ref=request.data.get("external_ref", ""),
        title=request.data.get("title") or request.data.get("loan_id"),
        created_by=request.user,
    )
    loan_application = LoanApplication.objects.create(
        workspace=product_access.workspace,
        product_record=product_record,
        applicant_id=request.data.get("applicant_id"),
        created_by=request.user,
        loan_id=request.data["loan_id"],
        amount=request.data.get("amount") or 0,
        status=request.data.get("status") or "new",
        data=request.data.get("data") or {},
    )
    return Response(
        LoanApplicationSerializer(loan_application).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def loan_application_detail(request, application_id):
    application = get_object_or_404(
        LoanApplication.objects.select_related("product_record", "workspace"),
        pk=application_id,
        workspace__memberships__user=request.user,
        workspace__memberships__is_active=True,
    )
    try:
        resolve_workspace_product_access(
            user=request.user,
            workspace_id=application.workspace_id,
            product_slug="loan",
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    return Response(LoanApplicationSerializer(application).data)
