from django.contrib import admin

from .models import LoanApplication


@admin.register(LoanApplication)
class LoanApplicationAdmin(admin.ModelAdmin):
    list_display = ("loan_id", "workspace", "applicant", "amount", "status", "updated_at")
    list_filter = ("status", "workspace")
    search_fields = ("loan_id", "workspace__name", "applicant__email", "product_record__title")
    list_select_related = ("workspace", "applicant", "created_by", "product_record")
    readonly_fields = ("created_at", "updated_at")
    raw_id_fields = ("product_record",)
