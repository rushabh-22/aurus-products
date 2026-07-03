from django.contrib import admin

from .models import Notification, NotificationEvent, NotificationTemplate


@admin.register(NotificationEvent)
class NotificationEventAdmin(admin.ModelAdmin):
    list_display = ("code", "description", "created_at")
    search_fields = ("code", "description")
    ordering = ("code",)
    readonly_fields = ("created_at",)


@admin.register(NotificationTemplate)
class NotificationTemplateAdmin(admin.ModelAdmin):
    list_display = ("event", "channel", "is_active")
    list_filter = ("channel", "is_active")
    search_fields = ("event__code", "subject", "body")


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "recipient",
        "product",
        "workspace",
        "channel",
        "type",
        "delivery_status",
        "is_read",
        "sent_at",
    )
    list_filter = ("channel", "type", "delivery_status", "is_read", "product", "workspace")
    search_fields = ("title", "message", "recipient__email", "sender__email")
    list_select_related = ("workspace", "product", "sender", "recipient", "event")
    readonly_fields = ("sent_at", "created_at", "read_at")
