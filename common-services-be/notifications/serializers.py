from rest_framework import serializers

from .models import Notification


class SendNotificationSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    recipient_id = serializers.IntegerField(required=False)
    recipient_email = serializers.EmailField(required=False, allow_blank=True)
    product_slug = serializers.SlugField(required=False, allow_blank=True)
    title = serializers.CharField(required=False, allow_blank=True)
    message = serializers.CharField()
    context = serializers.JSONField(required=False, default=dict)
    channel = serializers.ChoiceField(choices=("system", "email"), required=False, default="system")
    type = serializers.ChoiceField(choices=("event", "broadcast", "manual"), required=False, default="manual")


class EmitNotificationEventSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    recipient_id = serializers.IntegerField(required=False)
    recipient_email = serializers.EmailField(required=False, allow_blank=True)
    product_slug = serializers.SlugField(required=False, allow_blank=True)
    event_code = serializers.CharField(max_length=100)
    context = serializers.JSONField(required=False, default=dict)
    channel = serializers.ChoiceField(choices=("system", "email"), required=False, default="system")


class MarkNotificationsReadSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)


class NotificationSerializer(serializers.ModelSerializer):
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    workspace_name = serializers.CharField(source="workspace.name", read_only=True)
    workspace_slug = serializers.CharField(source="workspace.slug", read_only=True)
    sender_email = serializers.EmailField(source="sender.email", read_only=True)
    sender_name = serializers.SerializerMethodField()
    event_code = serializers.CharField(source="event.code", read_only=True)

    def get_sender_name(self, obj):
        if obj.sender_id:
            full_name = obj.sender.full_name() if hasattr(obj.sender, "full_name") else obj.sender.get_full_name()
            return full_name or obj.sender.email or obj.sender.username
        return "System"

    class Meta:
        model = Notification
        fields = [
            "id",
            "workspace",
            "workspace_name",
            "workspace_slug",
            "product",
            "product_slug",
            "product_name",
            "sender",
            "sender_email",
            "sender_name",
            "recipient",
            "event",
            "event_code",
            "channel",
            "type",
            "title",
            "message",
            "context",
            "is_read",
            "is_sent",
            "delivery_status",
            "provider_message_id",
            "error_details",
            "read_at",
            "sent_at",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "workspace_name",
            "workspace_slug",
            "product_slug",
            "product_name",
            "sender_email",
            "sender_name",
            "event_code",
            "is_sent",
            "delivery_status",
            "provider_message_id",
            "error_details",
            "read_at",
            "sent_at",
            "created_at",
        ]
