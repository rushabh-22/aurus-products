import uuid

from django.conf import settings
from django.db import models

from products.models import Product
from workspaces.models import Workspace


class NotificationEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return self.code


class NotificationTemplate(models.Model):
    CHANNEL_CHOICES = [
        ("system", "In App"),
        ("email", "Email"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey(
        NotificationEvent,
        on_delete=models.CASCADE,
        related_name="templates",
    )
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default="system")
    subject = models.CharField(max_length=255, blank=True)
    body = models.TextField()
    is_active = models.BooleanField(default=True)

    class Meta:
        unique_together = ("event", "channel")

    def __str__(self):
        return f"{self.event.code} / {self.channel}"


class Notification(models.Model):
    CHANNEL_CHOICES = [
        ("system", "System"),
        ("email", "Email"),
    ]

    TYPE_CHOICES = [
        ("event", "Event"),
        ("broadcast", "Broadcast"),
        ("manual", "Manual"),
    ]
    DELIVERY_STATUS_CHOICES = [
        ("queued", "Queued"),
        ("sent", "Sent"),
        ("failed", "Failed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notifications",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_platform_notifications",
    )
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="received_platform_notifications",
    )
    event = models.ForeignKey(
        NotificationEvent,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notifications",
    )
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default="system")
    type = models.CharField(max_length=20, choices=TYPE_CHOICES, default="manual")
    title = models.CharField(max_length=255, blank=True)
    message = models.TextField()
    context = models.JSONField(default=dict, blank=True)
    is_read = models.BooleanField(default=False)
    is_sent = models.BooleanField(default=True)
    delivery_status = models.CharField(max_length=20, choices=DELIVERY_STATUS_CHOICES, default="sent")
    provider_message_id = models.CharField(max_length=255, blank=True)
    error_details = models.JSONField(default=dict, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(auto_now_add=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.recipient.email}: {self.title or self.message[:40]}"
