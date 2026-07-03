import uuid

from django.conf import settings
from django.db import models

from products.models import ProductRecord
from workspaces.models import Workspace


class SupplyWorkflow(models.Model):
    STATUS_CHOICES = [
        ("new", "New"),
        ("active", "Active"),
        ("completed", "Completed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="supply_workflows",
    )
    product_record = models.OneToOneField(
        ProductRecord,
        on_delete=models.CASCADE,
        related_name="supply_workflow",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_supply_workflows",
    )
    title = models.CharField(max_length=255)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="new")
    data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return self.title
