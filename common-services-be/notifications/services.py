from collections import UserDict
import uuid

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.utils import timezone
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync

from workspaces.models import WorkspaceMembership

from .models import Notification, NotificationEvent, NotificationTemplate


class NotificationServiceError(Exception):
    def __init__(self, detail, *, status_code=400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


class SafeFormatDict(UserDict):
    def __missing__(self, key):
        return "{" + key + "}"


class BaseNotificationChannelAdapter:
    channel = "system"

    def deliver(self, notification):
        return {
            "delivery_status": "sent",
            "provider_message_id": "",
            "error_details": {},
        }


class SystemNotificationChannelAdapter(BaseNotificationChannelAdapter):
    channel = "system"


class EmailNotificationChannelAdapter(BaseNotificationChannelAdapter):
    channel = "email"

    def deliver(self, notification):
        if not notification.recipient.email:
            return {
                "delivery_status": "failed",
                "provider_message_id": "",
                "error_details": {"detail": "Recipient email is required for email notifications."},
            }

        from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "") or "no-reply@dokrunch.local"
        subject = notification.title or (
            notification.event.code if notification.event_id else "DoKrunch Notification"
        )
        try:
            send_mail(
                subject=subject,
                message=notification.message,
                from_email=from_email,
                recipient_list=[notification.recipient.email],
                fail_silently=False,
            )
            return {
                "delivery_status": "sent",
                "provider_message_id": f"email-{uuid.uuid4().hex}",
                "error_details": {},
            }
        except Exception as exc:
            return {
                "delivery_status": "failed",
                "provider_message_id": "",
                "error_details": {"detail": str(exc)},
            }


CHANNEL_ADAPTERS = {
    "system": SystemNotificationChannelAdapter(),
    "email": EmailNotificationChannelAdapter(),
}


def get_channel_adapter(channel):
    return CHANNEL_ADAPTERS.get(channel, CHANNEL_ADAPTERS["system"])


def render_notification_template(template, context):
    context = context or {}
    subject = (template.subject or "").format_map(SafeFormatDict(context))
    body = (template.body or "").format_map(SafeFormatDict(context))
    return subject, body


def resolve_notification_recipient(workspace, *, recipient_id=None, recipient_email=None):
    recipient = None
    User = get_user_model()
    if recipient_id:
        recipient = User.objects.filter(pk=recipient_id).first()
    elif recipient_email:
        recipient = User.objects.filter(email__iexact=recipient_email).first()

    if recipient is None:
        raise NotificationServiceError(
            "Provide a valid recipient_id or recipient_email.",
            status_code=400,
        )

    recipient_membership_exists = WorkspaceMembership.objects.filter(
        workspace=workspace,
        user=recipient,
        is_active=True,
    ).exists()
    if not recipient_membership_exists:
        raise NotificationServiceError(
            "Recipient does not belong to the selected workspace.",
            status_code=400,
        )
    return recipient


def dispatch_notification(notification):
    delivery_result = get_channel_adapter(notification.channel).deliver(notification)
    notification.delivery_status = delivery_result["delivery_status"]
    notification.provider_message_id = delivery_result.get("provider_message_id", "")
    notification.error_details = delivery_result.get("error_details", {})
    notification.is_sent = notification.delivery_status == "sent"
    if notification.is_sent and not notification.sent_at:
        notification.sent_at = timezone.now()
    notification.save(
        update_fields=[
            "delivery_status",
            "provider_message_id",
            "error_details",
            "is_sent",
            "sent_at",
        ]
    )
    broadcast_notification(notification)
    return notification


def serialize_notification_for_socket(notification):
    sender_name = "System"
    sender_email = ""
    if notification.sender_id:
        sender_name = (
            notification.sender.full_name()
            if hasattr(notification.sender, "full_name")
            else notification.sender.get_full_name()
        ) or notification.sender.email or notification.sender.username
        sender_email = notification.sender.email or ""

    return {
        "id": str(notification.id),
        "workspace": str(notification.workspace_id),
        "workspace_name": notification.workspace.name,
        "workspace_slug": notification.workspace.slug,
        "product": str(notification.product_id) if notification.product_id else None,
        "product_slug": notification.product.slug if notification.product_id else None,
        "product_name": notification.product.name if notification.product_id else None,
        "sender": notification.sender_id,
        "sender_email": sender_email,
        "sender_name": sender_name,
        "recipient": notification.recipient_id,
        "event": str(notification.event_id) if notification.event_id else None,
        "event_code": notification.event.code if notification.event_id else None,
        "channel": notification.channel,
        "type": notification.type,
        "title": notification.title,
        "message": notification.message,
        "context": notification.context,
        "is_read": notification.is_read,
        "is_sent": notification.is_sent,
        "delivery_status": notification.delivery_status,
        "provider_message_id": notification.provider_message_id,
        "error_details": notification.error_details,
        "read_at": notification.read_at.isoformat() if notification.read_at else None,
        "sent_at": notification.sent_at.isoformat() if notification.sent_at else None,
        "created_at": notification.created_at.isoformat() if notification.created_at else None,
    }


def broadcast_notification(notification):
    channel_layer = get_channel_layer()
    if channel_layer is None:
        return

    async_to_sync(channel_layer.group_send)(
        f"user_{notification.recipient_id}",
        {
            "type": "notification.message",
            "notification": serialize_notification_for_socket(notification),
        },
    )


def create_notification(
    *,
    workspace,
    recipient,
    message,
    product=None,
    sender=None,
    event=None,
    title="",
    context=None,
    channel="system",
    notification_type="manual",
    provider_message_id="",
    error_details=None,
    dispatch=True,
):
    notification = Notification.objects.create(
        workspace=workspace,
        product=product,
        sender=sender,
        recipient=recipient,
        event=event,
        channel=channel,
        type=notification_type,
        title=title,
        message=message,
        context=context or {},
        is_sent=False,
        delivery_status="queued",
        provider_message_id=provider_message_id,
        error_details=error_details or {},
    )
    if dispatch:
        return dispatch_notification(notification)
    return notification


def emit_notification_event(*, workspace, recipient, code, product=None, sender=None, context=None, channel="system"):
    context = context or {}
    event, _ = NotificationEvent.objects.get_or_create(code=code)
    template = NotificationTemplate.objects.filter(
        event=event,
        channel=channel,
        is_active=True,
    ).first()
    if template is not None:
        title, message = render_notification_template(template, context)
    else:
        title = code.replace("_", " ").title()
        message = context.get("message") or title

    return create_notification(
        workspace=workspace,
        recipient=recipient,
        product=product,
        sender=sender,
        event=event,
        title=title,
        message=message,
        context=context,
        channel=channel,
        notification_type="event",
    )
