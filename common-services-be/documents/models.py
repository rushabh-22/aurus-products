import uuid
import base64
import hashlib

from django.conf import settings
from django.db import models
from django.utils import timezone
from cryptography.fernet import Fernet

from products.models import Product, ProductRecord
from workspaces.models import Workspace


def _get_fernet_key():
    hashed = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
    return base64.urlsafe_b64encode(hashed)


class DocumentCategory(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100, unique=True)
    icon = models.CharField(max_length=50, default="file")

    class Meta:
        verbose_name_plural = "Document categories"
        ordering = ["name"]

    def __str__(self):
        return self.name


class DocumentType(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100, unique=True)
    model = models.CharField(max_length=100, blank=True)
    schema = models.JSONField(null=True, blank=True)
    categories = models.ManyToManyField(DocumentCategory, blank=True, related_name="document_types")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class ProcessingTask(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("processing", "Processing"),
        ("completed", "Completed"),
        ("failed", "Failed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="document_tasks",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="document_tasks",
    )
    product_record = models.ForeignKey(
        ProductRecord,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="document_tasks",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_document_tasks",
    )
    remote_task_id = models.CharField(max_length=100, blank=True)
    idempotency_key = models.CharField(max_length=100, blank=True, db_index=True)
    request_payload = models.JSONField(default=dict, blank=True)
    callback_token = models.CharField(max_length=100, blank=True, db_index=True)
    remote_status = models.CharField(max_length=50, blank=True)
    file_url = models.URLField(max_length=500)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    requested_document_type = models.CharField(max_length=100, blank=True)
    detected_document_type = models.CharField(max_length=100, blank=True)
    result_data = models.JSONField(null=True, blank=True)
    raw_result_data = models.JSONField(null=True, blank=True)
    processing_time = models.FloatField(null=True, blank=True)
    error_message = models.TextField(blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def mark_completed(self):
        self.completed_at = timezone.now()


class DocumentBatch(models.Model):
    id = models.CharField(primary_key=True, max_length=64, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="document_batches",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="document_batches",
    )
    product_record = models.ForeignKey(
        ProductRecord,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="document_batches",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_document_batches",
    )
    source_system = models.CharField(max_length=40, default="upload")
    requested_total = models.PositiveIntegerField(default=1)
    metadata = models.JSONField(default=dict, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return self.id


class DocumentSourceConnection(models.Model):
    STATUS_CHOICES = [
        ("active", "Active"),
        ("needs_reauth", "Needs Reauth"),
        ("error", "Error"),
        ("revoked", "Revoked"),
    ]

    PROVIDER_CHOICES = [
        ("google_drive", "Google Drive"),
        ("sharepoint", "SharePoint"),
        ("box", "Box"),
        ("upload", "Upload"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="document_source_connections",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="document_source_connections",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_document_source_connections",
    )
    provider = models.CharField(max_length=40, choices=PROVIDER_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active")
    external_account_id = models.CharField(max_length=255, blank=True)
    external_account_email = models.EmailField(blank=True)
    access_token_encrypted = models.TextField(blank=True)
    refresh_token_encrypted = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    config = models.JSONField(default=dict, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    last_error = models.TextField(blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["provider", "-updated_at"]
        unique_together = ("workspace", "product", "provider")

    def __str__(self):
        return f"{self.workspace} / {self.product.slug} / {self.provider}"

    def _encrypt(self, value):
        if not value:
            return ""
        return Fernet(_get_fernet_key()).encrypt(str(value).encode()).decode()

    def _decrypt(self, value):
        if not value:
            return ""
        return Fernet(_get_fernet_key()).decrypt(value.encode()).decode()

    def set_access_token(self, value):
        self.access_token_encrypted = self._encrypt(value)

    def get_access_token(self):
        return self._decrypt(self.access_token_encrypted)

    def set_refresh_token(self, value):
        self.refresh_token_encrypted = self._encrypt(value)

    def get_refresh_token(self):
        return self._decrypt(self.refresh_token_encrypted)


class UploadedDocument(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("processing", "Processing"),
        ("completed", "Completed"),
        ("error", "Error"),
        ("quarantined", "Quarantined"),
    ]
    VALIDATED_STATUS_CHOICES = [
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="uploaded_documents",
    )
    product_record = models.ForeignKey(
        ProductRecord,
        on_delete=models.CASCADE,
        related_name="uploaded_documents",
        null=True,
        blank=True,
    )
    batch = models.ForeignKey(
        DocumentBatch,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="documents",
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_documents",
    )
    task = models.OneToOneField(
        ProcessingTask,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_document",
    )
    name = models.CharField(max_length=255)
    source_file_url = models.URLField(blank=True)
    file_url = models.URLField()
    file_size_bytes = models.BigIntegerField(default=0)
    storage_provider = models.CharField(max_length=30, default="passthrough")
    storage_key = models.CharField(max_length=255, blank=True)
    storage_metadata = models.JSONField(default=dict, blank=True)
    source_system = models.CharField(max_length=40, default="upload")
    external_source_id = models.CharField(max_length=255, blank=True, db_index=True)
    source_metadata = models.JSONField(default=dict, blank=True)
    document_type = models.ForeignKey(
        DocumentType,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_documents",
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    validated_status = models.CharField(
        max_length=20,
        choices=VALIDATED_STATUS_CHOICES,
        default="pending",
    )
    notes = models.TextField(blank=True)
    extracted_payload = models.JSONField(null=True, blank=True)
    raw_extracted_payload = models.JSONField(null=True, blank=True)
    upload_batch_id = models.CharField(max_length=64, blank=True, db_index=True)
    upload_batch_size = models.PositiveIntegerField(null=True, blank=True)
    batch_notified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["workspace", "source_system", "status"], name="docs_upd_ws_src_st_idx"),
        ]

    def __str__(self):
        return self.name
