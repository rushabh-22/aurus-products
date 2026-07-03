from django.contrib import admin

from .models import SupplyWorkflow


@admin.register(SupplyWorkflow)
class SupplyWorkflowAdmin(admin.ModelAdmin):
    list_display = ("title", "workspace", "status", "created_by", "updated_at")
    list_filter = ("status", "workspace")
    search_fields = ("title", "workspace__name", "product_record__title")
    list_select_related = ("workspace", "created_by", "product_record")
    readonly_fields = ("created_at", "updated_at")
    raw_id_fields = ("product_record",)
