from django.contrib import admin

from .models import CompanyProfile


@admin.register(CompanyProfile)
class CompanyProfileAdmin(admin.ModelAdmin):
    list_display = (
        "display_name",
        "onboarding_type",
        "workspace",
        "status",
        "due_diligence_status",
        "approved_by",
        "approved_at",
        "updated_at",
    )
    list_filter = ("onboarding_type", "status", "due_diligence_status", "registration_country", "company_type")
    search_fields = ("display_name", "legal_name", "tax_id", "workspace__name")
    list_select_related = ("workspace", "approved_by")
    readonly_fields = ("created_at", "updated_at", "approved_at")
