from django.contrib import admin
from django.core.exceptions import PermissionDenied
from .models import (
    PricingPlan, Customer, Subscription, Invoice,
    PricingSettings, AuditLog
)


def _is_dokrunch_admin(user):
    return bool(hasattr(user, 'roles') and user.roles.filter(name='dokrunch_admin').exists())


@admin.register(PricingPlan)
class PricingPlanAdmin(admin.ModelAdmin):
    list_display = ['name', 'plan_type', 'base_price', 'billing_cycle', 'is_active', 'is_featured']
    list_filter = ['plan_type', 'billing_cycle', 'is_active', 'is_featured']
    search_fields = ['name', 'description']
    readonly_fields = ['id', 'created_at', 'updated_at']
    fieldsets = (
        ('Basic Information', {
            'fields': ('name', 'description', 'plan_type', 'billing_cycle')
        }),
        ('Pricing', {
            'fields': (
                'base_price', 'setup_fee',
                'monthly_discount_percent', 'yearly_discount_percent'
            )
        }),
    )


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ['name', 'email', 'customer_type', 'status', 'created_at']
    list_filter = ['customer_type', 'status', 'created_at']
    search_fields = ['name', 'email', 'company_name']
    readonly_fields = ['id', 'created_at', 'updated_at']


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = ['customer', 'plan', 'status', 'start_date', 'effective_price']
    list_filter = ['status', 'start_date', 'plan__plan_type']
    search_fields = ['customer__name', 'plan__name']
    readonly_fields = ['id', 'created_at', 'updated_at', 'effective_price']


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ['invoice_number', 'subscription', 'status', 'total_amount', 'due_date']
    list_filter = ['status', 'issue_date', 'due_date']
    search_fields = ['invoice_number', 'subscription__customer__name']
    readonly_fields = ['id', 'created_at', 'updated_at']


@admin.register(PricingSettings)
class PricingSettingsAdmin(admin.ModelAdmin):
    list_display = ['default_currency', 'tax_rate', 'trial_days', 'auto_renewal']
    readonly_fields = ['id', 'created_at', 'updated_at', 'updated_by']
    fieldsets = (
        ('General Settings', {
            'fields': ('default_currency', 'tax_rate')
        }),
        ('Trial Settings', {
            'fields': ('trial_days', 'trial_plan')
        }),
        ('Billing and UI Settings', {
            'fields': (
                'invoice_prefix',
                'invoice_notes',
                'payment_terms_days',
                'manage_plan_header_title',
                'manage_plan_header_subtitle',
                'manage_plan_monthly_discount_percent',
                'manage_plan_yearly_discount_percent',
                'manage_plan_monthly_discount_label',
                'manage_plan_yearly_discount_label',
                'auto_renewal'
            )
        }),
    )

    def has_add_permission(self, request):
        return _is_dokrunch_admin(request.user) and not PricingSettings.objects.exists()

    def has_change_permission(self, request, obj=None):
        return _is_dokrunch_admin(request.user)

    def has_delete_permission(self, request, obj=None):
        return False

    def has_view_permission(self, request, obj=None):
        return _is_dokrunch_admin(request.user)

    def has_module_permission(self, request):
        return _is_dokrunch_admin(request.user)

    def save_model(self, request, obj, form, change):
        if not _is_dokrunch_admin(request.user):
            raise PermissionDenied("Only dokrunch_admin users can save pricing settings.")

        obj.updated_by = request.user
        super().save_model(request, obj, form, change)


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ['action_type', 'description', 'timestamp', 'user']
    list_filter = ['action_type', 'timestamp']
    search_fields = ['description', 'user__username']
    readonly_fields = ['id', 'timestamp']
