from django.contrib import admin

from .models import (
    BillingSettings,
    BillingWebhookEvent,
    Customer,
    Invoice,
    PaymentSession,
    PricingPlan,
    PricingPlanProduct,
    PricingPlanVersion,
    Subscription,
    WorkspacePlanAssignment,
)


@admin.register(PricingPlan)
class PricingPlanAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "slug",
        "plan_type",
        "billing_cycle",
        "base_price",
        "document_credits_per_month",
        "max_users",
        "is_active",
        "is_featured",
        "version",
    )
    list_filter = ("plan_type", "billing_cycle", "is_active", "is_featured")
    search_fields = ("name", "slug", "description")
    ordering = ("name",)
    readonly_fields = ("version", "created_at", "updated_at")


@admin.register(PricingPlanProduct)
class PricingPlanProductAdmin(admin.ModelAdmin):
    list_display = ("plan", "product", "is_enabled", "user_limit", "updated_at")
    list_filter = ("plan", "product", "is_enabled")
    search_fields = ("plan__name", "product__name", "product__slug")
    list_select_related = ("plan", "product")
    readonly_fields = ("created_at", "updated_at")


@admin.register(PricingPlanVersion)
class PricingPlanVersionAdmin(admin.ModelAdmin):
    list_display = ("plan_slug", "version", "change_type", "created_by", "created_at")
    list_filter = ("change_type", "plan_slug")
    search_fields = ("plan_slug", "snapshot")
    readonly_fields = ("plan", "plan_object_id", "plan_slug", "version", "change_type", "snapshot", "created_by", "created_at")
    ordering = ("-created_at",)


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("name", "email", "workspace", "customer_type", "status", "updated_at")
    list_filter = ("customer_type", "status", "workspace")
    search_fields = ("name", "email", "company_name", "workspace__name")
    list_select_related = ("workspace", "created_by")
    readonly_fields = ("created_at", "updated_at")


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = (
        "customer",
        "plan",
        "status",
        "payment_source",
        "current_document_credits",
        "current_users",
        "updated_at",
    )
    list_filter = ("status", "payment_source", "plan")
    search_fields = ("customer__name", "customer__email", "plan__name", "stripe_subscription_id")
    list_select_related = ("customer", "plan", "created_by")
    readonly_fields = ("created_at", "updated_at")


@admin.register(WorkspacePlanAssignment)
class WorkspacePlanAssignmentAdmin(admin.ModelAdmin):
    list_display = ("workspace", "plan", "onboarding_type", "applied_by", "applied_at", "updated_at")
    list_filter = ("onboarding_type", "plan")
    search_fields = ("workspace__name", "plan__name", "customer__email")
    list_select_related = ("workspace", "plan", "customer", "subscription", "applied_by")
    readonly_fields = ("created_at", "updated_at")


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ("invoice_number", "subscription", "status", "total_amount", "payment_source", "paid_date")
    list_filter = ("status", "payment_source")
    search_fields = (
        "invoice_number",
        "stripe_checkout_session_id",
        "stripe_payment_intent_id",
        "stripe_customer_email",
    )
    list_select_related = ("subscription", "created_by")
    readonly_fields = ("created_at", "updated_at")


@admin.register(BillingSettings)
class BillingSettingsAdmin(admin.ModelAdmin):
    list_display = ("default_currency", "tax_rate", "trial_days", "trial_plan", "updated_at")
    readonly_fields = ("updated_at",)


@admin.register(PaymentSession)
class PaymentSessionAdmin(admin.ModelAdmin):
    list_display = ("provider", "provider_session_id", "workspace", "plan", "status", "amount", "currency", "updated_at")
    list_filter = ("provider", "status", "currency")
    search_fields = ("provider_session_id", "workspace__name", "customer__email", "plan__name")
    list_select_related = ("workspace", "customer", "plan", "created_by")
    readonly_fields = ("created_at", "updated_at")


@admin.register(BillingWebhookEvent)
class BillingWebhookEventAdmin(admin.ModelAdmin):
    list_display = ("provider", "event_id", "event_type", "processed_at", "created_at")
    list_filter = ("provider", "event_type")
    search_fields = ("event_id", "event_type")
    readonly_fields = ("created_at",)
