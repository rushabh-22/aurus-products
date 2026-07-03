from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from unittest.mock import Mock, patch

from notifications.models import Notification
from notifications.services import create_notification
from products.models import Product, WorkspaceProduct
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


class NotificationFlowTests(TestCase):
    def setUp(self):
        ensure_default_products()
        self.client = APIClient()
        self.sender = get_user_model().objects.create_user(
            username="sender@example.com",
            email="sender@example.com",
            password="pass1234",
        )
        self.recipient = get_user_model().objects.create_user(
            username="recipient@example.com",
            email="recipient@example.com",
            password="pass1234",
        )
        self.workspace = Workspace.objects.create(name="Notify Org", created_by=self.sender)
        WorkspaceMembership.objects.create(user=self.sender, workspace=self.workspace, membership_type="owner")
        WorkspaceMembership.objects.create(user=self.recipient, workspace=self.workspace, membership_type="member")
        self.loan = Product.objects.get(slug="loan")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=self.loan, is_enabled=True)
        self.client.force_authenticate(user=self.sender)

    def test_send_notification_accepts_recipient_email(self):
        response = self.client.post(
            "/api/notifications/send/",
            {
                "workspace_id": str(self.workspace.id),
                "recipient_email": "recipient@example.com",
                "product_slug": "loan",
                "title": "Demo alert",
                "message": "A new document is ready for review.",
                "context": {"source": "postman"},
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        notification = Notification.objects.get()
        self.assertEqual(notification.recipient, self.recipient)
        self.assertEqual(notification.title, "Demo alert")
        self.assertEqual(notification.delivery_status, "sent")

    def test_emit_event_renders_notification(self):
        response = self.client.post(
            "/api/notifications/events/emit/",
            {
                "workspace_id": str(self.workspace.id),
                "recipient_email": "recipient@example.com",
                "event_code": "postman_demo_notification",
                "context": {"message": "Rendered event message"},
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        notification = Notification.objects.get()
        self.assertEqual(notification.type, "event")
        self.assertEqual(notification.recipient, self.recipient)

    def test_send_notification_rejects_product_not_enabled_for_workspace(self):
        nexus = Product.objects.get(slug="nexus")
        response = self.client.post(
            "/api/notifications/send/",
            {
                "workspace_id": str(self.workspace.id),
                "recipient_email": "recipient@example.com",
                "product_slug": nexus.slug,
                "title": "Invalid product",
                "message": "This should fail.",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_list_notifications_can_filter_by_product_slug(self):
        nexus = Product.objects.get(slug="nexus")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=nexus, is_enabled=True)
        create_notification(
            workspace=self.workspace,
            recipient=self.recipient,
            product=self.loan,
            sender=self.sender,
            title="Loan alert",
            message="Loan update",
        )
        create_notification(
            workspace=self.workspace,
            recipient=self.recipient,
            product=nexus,
            sender=self.sender,
            title="Nexus alert",
            message="Nexus update",
        )

        self.client.force_authenticate(user=self.recipient)
        response = self.client.get(
            f"/api/notifications/?workspace_id={self.workspace.id}&product_slug=loan"
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload), 1)
        self.assertEqual(payload[0]["title"], "Loan alert")
        self.assertEqual(payload[0]["product_slug"], "loan")

    def test_send_notification_broadcasts_serialized_socket_payload(self):
        mocked_layer = Mock()
        with patch("notifications.services.get_channel_layer", return_value=mocked_layer), patch(
            "notifications.services.async_to_sync",
            side_effect=lambda fn: fn,
        ):
            response = self.client.post(
                "/api/notifications/send/",
                {
                    "workspace_id": str(self.workspace.id),
                    "recipient_email": "recipient@example.com",
                    "product_slug": "loan",
                    "title": "Socket alert",
                    "message": "Push this update.",
                },
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        mocked_layer.group_send.assert_called_once()
        target_group, event = mocked_layer.group_send.call_args.args
        self.assertEqual(target_group, f"user_{self.recipient.id}")
        self.assertEqual(event["notification"]["product_slug"], "loan")
        self.assertEqual(event["notification"]["title"], "Socket alert")
        self.assertEqual(event["notification"]["recipient"], self.recipient.id)
