from django.urls import path

from .views import emit_event, list_notifications, mark_notifications_read, send_notification


urlpatterns = [
    path("", list_notifications, name="notification-list"),
    path("events/emit/", emit_event, name="notification-event-emit"),
    path("send/", send_notification, name="notification-send"),
    path("read/", mark_notifications_read, name="notification-read"),
]
