from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.context_service import build_session_payload
from .models import CompanyProfile
from .serializers import CompanyApprovalSerializer, CompanyProfileSerializer, CompanyRegistrationSerializer
from .services import get_accessible_company, register_company, update_company_approval


def _serialize_company_response(company):
    return CompanyProfileSerializer(company).data


@api_view(["POST"])
@permission_classes([AllowAny])
def registration_collection(request):
    serializer = CompanyRegistrationSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    result = register_company(serializer.validated_data)
    refresh = RefreshToken.for_user(result.user)

    return Response(
        {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "session": build_session_payload(result.user, workspace=result.workspace),
            "user": {
                "id": result.user.id,
                "email": result.user.email,
                "first_name": result.user.first_name,
                "last_name": result.user.last_name,
            },
            "workspace": {
                "id": str(result.workspace.id),
                "name": result.workspace.name,
                "slug": result.workspace.slug,
                "status": result.workspace.status,
            },
            "company": _serialize_company_response(result.company),
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def company_detail(request, workspace_id):
    company = get_accessible_company(request.user, workspace_id)
    if company is None:
        return Response({"detail": "Company not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(_serialize_company_response(company), status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def approve_company(request, workspace_id):
    if not (request.user.is_staff or request.user.is_superuser):
        return Response({"detail": "Only platform admins can approve companies."}, status=status.HTTP_403_FORBIDDEN)

    company = get_object_or_404(
        CompanyProfile.objects.select_related("workspace"),
        workspace_id=workspace_id,
    )
    serializer = CompanyApprovalSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    company = update_company_approval(
        company,
        validated_data=serializer.validated_data,
        acted_by=request.user,
    )
    return Response(_serialize_company_response(company), status=status.HTTP_200_OK)
