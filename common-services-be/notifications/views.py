from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from products.services import ProductAccessError, resolve_workspace_membership, resolve_workspace_optional_product

from .models import Notification
from .serializers import (
    EmitNotificationEventSerializer,
    MarkNotificationsReadSerializer,
    NotificationSerializer,
    SendNotificationSerializer,
)
from .services import (
    NotificationServiceError,
    create_notification,
    emit_notification_event,
    resolve_notification_recipient,
)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_notifications(request):
    queryset = Notification.objects.filter(recipient=request.user).select_related(
        "workspace",
        "product",
        "sender",
        "event",
    )
    workspace_id = request.query_params.get("workspace_id")
    if workspace_id:
        queryset = queryset.filter(workspace_id=workspace_id)
    product_slug = (request.query_params.get("product_slug") or request.query_params.get("product") or "").strip()
    if product_slug:
        queryset = queryset.filter(product__slug=product_slug)
    return Response(NotificationSerializer(queryset, many=True).data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def send_notification(request):
    serializer = SendNotificationSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data
    try:
        membership = resolve_workspace_membership(
            request.user,
            validated["workspace_id"],
        )
        recipient = resolve_notification_recipient(
            membership.workspace,
            recipient_id=validated.get("recipient_id"),
            recipient_email=(validated.get("recipient_email") or "").strip(),
        )
        product = resolve_workspace_optional_product(
            membership.workspace,
            validated.get("product_slug"),
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    except NotificationServiceError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    notification = create_notification(
        workspace=membership.workspace,
        product=product,
        sender=request.user,
        recipient=recipient,
        title=validated.get("title") or "",
        message=validated["message"],
        context=validated.get("context") or {},
        channel=validated.get("channel") or "system",
        notification_type=validated.get("type") or "manual",
    )
    return Response(NotificationSerializer(notification).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def emit_event(request):
    serializer = EmitNotificationEventSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    validated = serializer.validated_data
    try:
        membership = resolve_workspace_membership(
            request.user,
            validated["workspace_id"],
        )
        recipient = resolve_notification_recipient(
            membership.workspace,
            recipient_id=validated.get("recipient_id"),
            recipient_email=(validated.get("recipient_email") or "").strip(),
        )
        product = resolve_workspace_optional_product(
            membership.workspace,
            validated.get("product_slug"),
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    except NotificationServiceError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    notification = emit_notification_event(
        workspace=membership.workspace,
        recipient=recipient,
        code=validated["event_code"],
        product=product,
        sender=request.user,
        context=validated.get("context") or {},
        channel=validated.get("channel") or "system",
    )
    return Response(NotificationSerializer(notification).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def mark_notifications_read(request):
    serializer = MarkNotificationsReadSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    ids = serializer.validated_data["ids"]
    updated = Notification.objects.filter(
        recipient=request.user,
        id__in=ids,
    ).update(is_read=True, read_at=timezone.now())
    return Response({"updated": updated})
