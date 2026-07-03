from urllib.parse import urlparse

from rest_framework import serializers

from .constants import SOURCE_CHOICES, SOURCE_GOOGLE_DRIVE
from .models import DocumentBatch, ProcessingTask, UploadedDocument


class InternalServiceURLField(serializers.CharField):
    default_error_messages = {
        "invalid": "Enter a valid URL.",
    }

    def to_internal_value(self, data):
        value = super().to_internal_value(data).strip()
        if value == "":
            return value

        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            self.fail("invalid")
        return value


class DocumentUploadRequestSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField()
    record_id = serializers.UUIDField(required=False)
    external_ref = serializers.CharField(required=False, allow_blank=True)
    title = serializers.CharField(required=False, allow_blank=True)
    name = serializers.CharField(max_length=255)
    file_url = InternalServiceURLField()
    file_size_bytes = serializers.IntegerField(required=False, min_value=0, default=0)
    storage_provider = serializers.ChoiceField(
        choices=("auto", "passthrough", "cloudinary", "azure_blob"),
        required=False,
        default="auto",
    )
    storage_path = serializers.CharField(required=False, allow_blank=True)
    source_file_url = InternalServiceURLField(required=False, allow_blank=True)
    source_system = serializers.ChoiceField(required=False, choices=SOURCE_CHOICES, default="upload")
    external_source_id = serializers.CharField(required=False, allow_blank=True)
    source_metadata = serializers.JSONField(required=False, default=dict)
    document_type = serializers.CharField(required=False, allow_blank=True)
    azure_model_id = serializers.CharField(required=False, allow_blank=True)
    azure_model_label = serializers.CharField(required=False, allow_blank=True)
    file_format = serializers.CharField(required=False, allow_blank=True)
    upload_batch_id = serializers.CharField(required=False, allow_blank=True)
    upload_batch_size = serializers.IntegerField(required=False, min_value=1, default=1)
    idempotency_key = serializers.CharField(required=False, allow_blank=True)
    callback_token = serializers.CharField(required=False, allow_blank=True)
    callback_url = InternalServiceURLField(required=False, allow_blank=True)
    async_processing = serializers.BooleanField(required=False, default=True)
    skip_remote_processing = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        if not attrs.get("record_id") and not str(attrs.get("title") or "").strip():
            raise serializers.ValidationError({"title": "Either record_id or title is required."})
        return attrs


class DocumentResetRequestSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField()
    record_id = serializers.UUIDField(required=False)
    batch_id = serializers.CharField(required=False, allow_blank=True)
    status = serializers.ChoiceField(
        choices=("pending", "processing", "completed", "error", "quarantined"),
        required=False,
        allow_blank=True,
    )
    source_system = serializers.ChoiceField(
        choices=SOURCE_CHOICES,
        required=False,
    )


class DocumentResetResultSerializer(serializers.Serializer):
    deleted_documents = serializers.IntegerField()
    deleted_tasks = serializers.IntegerField()
    deleted_batches = serializers.IntegerField()
    deleted_document_ids = serializers.ListField(child=serializers.UUIDField())


class TaskFinalizeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=("pending", "processing", "completed", "failed", "quarantined"),
        required=False,
        default="completed",
    )
    doc_type = serializers.CharField(required=False, allow_blank=True)
    model_id = serializers.CharField(required=False, allow_blank=True)
    extracted_data = serializers.JSONField(required=False, default=dict)
    validated_data = serializers.JSONField(required=False, allow_null=True)
    raw_result_data = serializers.JSONField(required=False, allow_null=True)
    validated_status = serializers.ChoiceField(
        choices=("pending", "approved", "rejected"),
        required=False,
        allow_null=True,
    )
    validation_errors = serializers.JSONField(required=False, default=list)
    processing_time = serializers.FloatField(required=False, allow_null=True)
    error_message = serializers.CharField(required=False, allow_blank=True)
    remote_status = serializers.CharField(required=False, allow_blank=True)


class TaskCallbackSerializer(TaskFinalizeSerializer):
    callback_token = serializers.CharField(required=False, allow_blank=True)


class ProcessingTaskSerializer(serializers.ModelSerializer):
    model_id = serializers.SerializerMethodField()

    def get_model_id(self, obj):
        request_payload = getattr(obj, "request_payload", {}) or {}
        raw_result_data = getattr(obj, "raw_result_data", None) or {}
        analyze_result = raw_result_data.get("analyzeResult") if isinstance(raw_result_data, dict) else {}
        if isinstance(analyze_result, dict):
            analyzed_model_id = str(analyze_result.get("modelId") or analyze_result.get("model_id") or "").strip()
            if analyzed_model_id:
                return analyzed_model_id
        return str(request_payload.get("azure_model_id") or "").strip()

    class Meta:
        model = ProcessingTask
        fields = [
            "id",
            "workspace",
            "product",
            "product_record",
            "remote_task_id",
            "idempotency_key",
            "request_payload",
            "callback_token",
            "remote_status",
            "file_url",
            "status",
            "requested_document_type",
            "detected_document_type",
            "model_id",
            "result_data",
            "raw_result_data",
            "processing_time",
            "error_message",
            "completed_at",
            "created_at",
            "updated_at",
        ]


class UploadedDocumentSerializer(serializers.ModelSerializer):
    document_type_name = serializers.CharField(source="document_type.name", read_only=True)
    task = ProcessingTaskSerializer(read_only=True)
    batch_id = serializers.CharField(read_only=True)

    class Meta:
        model = UploadedDocument
        fields = [
            "id",
            "workspace",
            "product_record",
            "batch",
            "batch_id",
            "uploaded_by",
            "task",
            "name",
            "source_file_url",
            "file_url",
            "file_size_bytes",
            "storage_provider",
            "storage_key",
            "storage_metadata",
            "source_system",
            "external_source_id",
            "source_metadata",
            "document_type",
            "document_type_name",
            "status",
            "validated_status",
            "notes",
            "extracted_payload",
            "raw_extracted_payload",
            "upload_batch_id",
            "upload_batch_size",
            "batch_notified",
            "created_at",
            "updated_at",
        ]


class DocumentBatchSerializer(serializers.Serializer):
    batch_id = serializers.CharField()
    workspace_id = serializers.UUIDField()
    product_slug = serializers.CharField()
    source_system = serializers.CharField()
    total = serializers.IntegerField()
    requested_total = serializers.IntegerField()
    pending = serializers.IntegerField()
    processing = serializers.IntegerField()
    completed = serializers.IntegerField()
    failed = serializers.IntegerField()
    quarantined = serializers.IntegerField()
    is_terminal = serializers.BooleanField()
    document_ids = serializers.ListField(child=serializers.UUIDField())
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()
    completed_at = serializers.DateTimeField(allow_null=True)


class SourceSummaryItemSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    configured = serializers.BooleanField()
    available = serializers.BooleanField(required=False)
    status = serializers.CharField()
    pending_count = serializers.IntegerField()
    scope = serializers.CharField(required=False, allow_blank=True)
    scope_label = serializers.CharField(required=False, allow_blank=True)
    workspace_name = serializers.CharField(required=False, allow_blank=True)
    account_email = serializers.CharField(required=False, allow_blank=True)


class DocumentTypeCatalogItemSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    model = serializers.CharField(allow_blank=True)
    schema = serializers.JSONField(required=False, allow_null=True)
    categories = serializers.ListField(child=serializers.CharField(), required=False)


class AnalysisModelCatalogItemSerializer(serializers.Serializer):
    model_id = serializers.CharField()
    display_name = serializers.CharField()
    description = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    model_type = serializers.CharField()
    source = serializers.CharField(required=False, allow_blank=True)
    created_on = serializers.DateTimeField(required=False, allow_null=True)
    expires_on = serializers.DateTimeField(required=False, allow_null=True)
    tags = serializers.JSONField(required=False)
    is_custom = serializers.BooleanField(required=False)
    is_prebuilt = serializers.BooleanField(required=False)


class GoogleDriveConnectSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField(default="nexus")
    origin = serializers.CharField(required=False, allow_blank=True)
    folder_id = serializers.CharField(required=False, allow_blank=True)


class GoogleDriveFileListSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField(default="nexus")
    folder_id = serializers.CharField(required=False, allow_blank=True)


class GoogleDriveSyncSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField(default="nexus")
    folder_id = serializers.CharField(required=False, allow_blank=True)
    record_id = serializers.UUIDField(required=False)
    title = serializers.CharField(required=False, allow_blank=True)
    document_type = serializers.CharField(required=False, allow_blank=True)
    azure_model_id = serializers.CharField(required=False, allow_blank=True)
    azure_model_label = serializers.CharField(required=False, allow_blank=True)
    file_ids = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        allow_empty=True,
    )
    upload_batch_id = serializers.CharField(required=False, allow_blank=True)
    upload_batch_size = serializers.IntegerField(required=False, min_value=1)

    def validate(self, attrs):
        if attrs.get("product_slug") and attrs["product_slug"] != "nexus":
            raise serializers.ValidationError({"product_slug": "Google Drive sync is currently enabled for Nexus only."})
        if not attrs.get("record_id") and not str(attrs.get("title") or "").strip():
            attrs["title"] = "Google Drive Sync"
        return attrs
