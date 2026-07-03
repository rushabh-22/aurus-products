from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import WorkspaceMembership
from .serializers import (
    WorkspaceInviteAcceptSerializer,
    WorkspaceMemberCreateSerializer,
    WorkspaceMemberUpdateSerializer,
    WorkspaceMembershipSerializer,
)
from .services import (
    WorkspaceManagementError,
    accept_workspace_invite,
    build_workspace_member_catalog,
    build_workspace_members_payload,
    create_workspace_member,
    deactivate_workspace_member,
    get_workspace_invite,
    get_workspace_member,
    serialize_workspace_invite,
    serialize_workspace_member,
    update_workspace_member,
)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_workspaces(request):
    memberships = WorkspaceMembership.objects.filter(
        user=request.user,
        is_active=True,
    ).select_related("workspace")
    return Response(WorkspaceMembershipSerializer(memberships, many=True).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def workspace_detail(request, workspace_id):
    membership = get_object_or_404(
        WorkspaceMembership.objects.select_related("workspace"),
        workspace_id=workspace_id,
        user=request.user,
        is_active=True,
    )
    return Response(WorkspaceMembershipSerializer(membership).data)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def workspace_member_collection(request, workspace_id):
    requested_product_slug = request.query_params.get("product_slug")
    try:
        if request.method == "GET":
            return Response(
                build_workspace_members_payload(
                    request.user,
                    workspace_id,
                    requested_product_slug=requested_product_slug,
                )
            )

        serializer = WorkspaceMemberCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = create_workspace_member(
            request.user,
            workspace_id,
            serializer.validated_data,
            requested_product_slug=requested_product_slug,
        )
        return Response(payload, status=status.HTTP_201_CREATED)
    except WorkspaceManagementError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def workspace_member_catalog_view(request, workspace_id):
    requested_product_slug = request.query_params.get("product_slug")
    try:
        return Response(
            build_workspace_member_catalog(
                request.user,
                workspace_id,
                requested_product_slug=requested_product_slug,
            )
        )
    except WorkspaceManagementError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def workspace_member_detail(request, workspace_id, user_id):
    requested_product_slug = request.query_params.get("product_slug")
    try:
        if request.method == "GET":
            membership, scope = get_workspace_member(
                request.user,
                workspace_id,
                user_id,
                requested_product_slug=requested_product_slug,
            )
            return Response(
                serialize_workspace_member(
                    membership,
                    visible_product_slugs=None
                    if scope.can_manage_all_products
                    else scope.manageable_product_slugs,
                )
            )

        if request.method == "PUT":
            serializer = WorkspaceMemberUpdateSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            return Response(
                update_workspace_member(
                    request.user,
                    workspace_id,
                    user_id,
                    serializer.validated_data,
                    requested_product_slug=requested_product_slug,
                )
            )

        return Response(
            deactivate_workspace_member(
                request.user,
                workspace_id,
                user_id,
                requested_product_slug=requested_product_slug,
            ),
            status=status.HTTP_200_OK,
        )
    except WorkspaceManagementError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)


@api_view(["GET"])
@permission_classes([AllowAny])
def workspace_invite_detail(request, token):
    try:
        invite = get_workspace_invite(token, allow_expired=True)
        return Response(serialize_workspace_invite(invite))
    except WorkspaceManagementError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)


@api_view(["GET"])
@permission_classes([AllowAny])
def workspace_invite_resolve(request):
    ref_code = request.query_params.get("ref") or request.query_params.get("invite")
    if not ref_code:
        return Response({"detail": "The ref parameter is required."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        invite = get_workspace_invite(ref_code, allow_expired=True)
        return Response(serialize_workspace_invite(invite))
    except WorkspaceManagementError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)


@api_view(["POST"])
@permission_classes([AllowAny])
def workspace_invite_accept(request, token):
    serializer = WorkspaceInviteAcceptSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    actor = request.user if getattr(request.user, "is_authenticated", False) else None
    try:
        payload = accept_workspace_invite(token, serializer.validated_data, actor=actor)
        return Response(payload, status=status.HTTP_200_OK)
    except WorkspaceManagementError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
