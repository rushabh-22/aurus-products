import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from accounts.models import Menu, Role
from workspaces.models import Workspace


class Product(models.Model):
    STATUS_CHOICES = [
        ("active", "Active"),
        ("preview", "Preview"),
        ("archived", "Archived"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=60, unique=True)
    name = models.CharField(max_length=120)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active")
    sort_order = models.PositiveIntegerField(default=0)
    is_demo_enabled = models.BooleanField(default=True)
    default_landing_route = models.CharField(max_length=255, default="/")
    demo_landing_route = models.CharField(max_length=255, default="/demo")
    module_path = models.CharField(max_length=255, blank=True)
    config = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self):
        return self.name

    @property
    def resolved_module_path(self):
        return self.module_path or f"products.modules.{self.slug}"


class WorkspaceProduct(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="workspace_products",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="workspace_products",
    )
    is_enabled = models.BooleanField(default=True)
    config = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_workspace_products",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["workspace__name", "product__sort_order", "product__name"]
        unique_together = ("workspace", "product")

    def __str__(self):
        return f"{self.workspace.name} -> {self.product.name}"


class UserProductRoleAssignment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="product_role_assignments",
    )
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="product_role_assignments",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="role_assignments",
    )
    role = models.ForeignKey(
        Role,
        on_delete=models.CASCADE,
        related_name="product_assignments",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["workspace__name", "product__sort_order", "role__name"]
        unique_together = ("user", "workspace", "product", "role")

    def clean(self):
        super().clean()
        if not WorkspaceProduct.objects.filter(
            workspace=self.workspace,
            product=self.product,
            is_enabled=True,
        ).exists():
            raise ValidationError("The product is not enabled for this workspace.")
        if self.role.product_id and self.role.product_id != self.product_id:
            raise ValidationError("The selected role does not belong to this product.")

    def __str__(self):
        return f"{self.user.email} -> {self.workspace.name} / {self.product.slug} / {self.role.name}"


class UserWorkspacePreference(models.Model):
    ACCESS_MODE_CHOICES = [
        ("live", "Live"),
        ("demo", "Demo"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="workspace_preferences",
    )
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="user_preferences",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="workspace_preferences",
    )
    access_mode = models.CharField(max_length=20, choices=ACCESS_MODE_CHOICES)
    role = models.ForeignKey(
        Role,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="workspace_preferences",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user", "workspace")

    def clean(self):
        super().clean()
        if not WorkspaceProduct.objects.filter(
            workspace=self.workspace,
            product=self.product,
            is_enabled=True,
        ).exists():
            raise ValidationError("The product is not enabled for this workspace.")
        if self.role_id and self.role.product_id and self.role.product_id != self.product_id:
            raise ValidationError({"role": "The selected role does not belong to this product."})
        if self.access_mode == "demo":
            self.role = None


class UserProductPreference(models.Model):
    ACCESS_MODE_CHOICES = UserWorkspacePreference.ACCESS_MODE_CHOICES

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="product_preferences",
    )
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="product_preferences",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="user_preferences",
    )
    access_mode = models.CharField(max_length=20, choices=ACCESS_MODE_CHOICES, default="live")
    preferred_landing_menu = models.ForeignKey(
        Menu,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="preferred_by_users",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["workspace__name", "product__sort_order", "user__email"]
        unique_together = ("user", "workspace", "product", "access_mode")

    def clean(self):
        super().clean()
        if not WorkspaceProduct.objects.filter(
            workspace=self.workspace,
            product=self.product,
            is_enabled=True,
        ).exists():
            raise ValidationError("The product is not enabled for this workspace.")
        if (
            self.preferred_landing_menu_id
            and self.preferred_landing_menu.product_id
            and self.preferred_landing_menu.product_id != self.product_id
        ):
            raise ValidationError(
                {"preferred_landing_menu": "The selected landing menu does not belong to this product."}
            )


class ProductRecord(models.Model):
    STATUS_CHOICES = [
        ("new", "New"),
        ("active", "Active"),
        ("completed", "Completed"),
        ("archived", "Archived"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="product_records",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="records",
    )
    external_ref = models.CharField(max_length=120, blank=True, db_index=True)
    title = models.CharField(max_length=255)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="new")
    metadata = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_product_records",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "title"]

    def __str__(self):
        return f"{self.product.name}: {self.title}"
