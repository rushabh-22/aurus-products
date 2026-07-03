from django.contrib import admin

from .models import (
    DocumentBatch,
    DocumentCategory,
    DocumentSourceConnection,
    DocumentType,
    ProcessingTask,
    UploadedDocument,
)


@admin.register(DocumentCategory)
class DocumentCategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "icon")
    search_fields = ("name", "icon")
    ordering = ("name",)


@admin.register(DocumentType)
class DocumentTypeAdmin(admin.ModelAdmin):
    list_display = ("name", "model", "category_list")
    search_fields = ("name", "model")
    filter_horizontal = ("categories",)
    ordering = ("name",)

    @admin.display(description="Categories")
    def category_list(self, obj):
        return ", ".join(obj.categories.values_list("name", flat=True)) or "-"


@admin.register(ProcessingTask)
class ProcessingTaskAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "workspace",
        "product",
        "status",
        "requested_document_type",
        "detected_document_type",
        "remote_task_id",
        "remote_status",
        "created_by",
        "updated_at",
    )
    list_filter = ("status", "product", "workspace")
    search_fields = (
        "id",
        "remote_task_id",
        "file_url",
        "requested_document_type",
        "detected_document_type",
        "idempotency_key",
        "callback_token",
    )
    list_select_related = ("workspace", "product", "product_record", "created_by")
    readonly_fields = ("created_at", "updated_at")
    raw_id_fields = ("product_record",)


@admin.register(UploadedDocument)
class UploadedDocumentAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "workspace",
        "product_name",
        "source_system",
        "status",
        "validated_status",
        "storage_provider",
        "document_type",
        "uploaded_by",
        "updated_at",
    )
    list_filter = ("status", "validated_status", "storage_provider", "workspace", "document_type", "source_system")
    search_fields = ("name", "file_url", "source_file_url", "storage_key", "upload_batch_id", "external_source_id")
    list_select_related = ("workspace", "product_record__product", "uploaded_by", "task", "document_type", "batch")
    readonly_fields = ("created_at", "updated_at")
    raw_id_fields = ("product_record", "task", "batch")

    @admin.display(description="Product")
    def product_name(self, obj):
        if obj.product_record_id and obj.product_record:
            return obj.product_record.product.name
        return "-"


@admin.register(DocumentBatch)
class DocumentBatchAdmin(admin.ModelAdmin):
    list_display = ("id", "workspace", "product", "source_system", "requested_total", "completed_at", "updated_at")
    list_filter = ("source_system", "workspace", "product")
    search_fields = ("id",)
    list_select_related = ("workspace", "product", "product_record", "created_by")
    readonly_fields = ("created_at", "updated_at", "completed_at")
    raw_id_fields = ("product_record",)


@admin.register(DocumentSourceConnection)
class DocumentSourceConnectionAdmin(admin.ModelAdmin):
    list_display = ("provider", "workspace", "product", "status", "external_account_email", "last_synced_at", "updated_at")
    list_filter = ("provider", "status", "workspace", "product")
    search_fields = ("external_account_email", "external_account_id")
    list_select_related = ("workspace", "product", "created_by")
    readonly_fields = ("created_at", "updated_at", "last_synced_at")
