import json

from django import forms
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.urls import reverse
from django.utils.html import format_html, format_html_join

from .models import (
    AuditLog,
    BOUND_FEATURE_FIELD_BY_KEY,
    Customer,
    Invoice,
    PricingCatalog,
    PricingFeature,
    PricingPlan,
    PricingPlanFeature,
    PricingSettings,
    Subscription,
    _normalize_feature_value,
)


def _is_dokrunch_admin(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    return bool(hasattr(user, "roles") and user.roles.filter(name="dokrunch_admin").exists())


def _can_view_pricing_admin(user):
    return bool(
        user
        and getattr(user, "is_authenticated", False)
        and getattr(user, "is_staff", False)
    )


def _ensure_bound_feature_rows(plan):
    if not plan.catalog_id:
        return

    bound_features = plan.catalog.features.filter(key__in=BOUND_FEATURE_FIELD_BY_KEY.keys())
    for feature in bound_features:
        field_name = BOUND_FEATURE_FIELD_BY_KEY[feature.key]
        PricingPlanFeature.objects.get_or_create(
            plan=plan,
            feature=feature,
            defaults={
                "value": getattr(plan, field_name),
                "is_visible": True,
            },
        )


def _sync_plan_feature_snapshot(plan):
    update_fields = []
    for feature_value in plan.feature_values.select_related("feature").all():
        field_name = BOUND_FEATURE_FIELD_BY_KEY.get(feature_value.feature.key)
        if field_name and getattr(plan, field_name) != feature_value.value:
            setattr(plan, field_name, feature_value.value)
            update_fields.append(field_name)

    current_snapshot = plan.get_configured_plan_features(include_hidden=False)
    if plan.plan_features != current_snapshot:
        plan.plan_features = current_snapshot
        update_fields.append("plan_features")

    if update_fields:
        plan.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))


class PricingPlanFeatureInlineForm(forms.ModelForm):
    value_input = forms.CharField(
        label="Value",
        required=False,
        help_text="Enter a number for count, text for label, or true/false for toggle features.",
    )

    class Meta:
        model = PricingPlanFeature
        fields = ("feature", "value_input", "is_visible")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance and self.instance.pk:
            current_value = self.instance.value
            if isinstance(current_value, bool):
                current_value = "true" if current_value else "false"
            self.initial["value_input"] = "" if current_value in (None, "") else str(current_value)

    def clean(self):
        cleaned = super().clean()
        feature = cleaned.get("feature") or getattr(self.instance, "feature", None)
        if feature is None:
            return cleaned

        cleaned["resolved_value"] = _normalize_feature_value(
            feature.value_type,
            cleaned.get("value_input"),
            feature.label or feature.key,
        )
        return cleaned

    def save(self, commit=True):
        obj = super().save(commit=False)
        if "resolved_value" in self.cleaned_data:
            obj.value = self.cleaned_data["resolved_value"]
        if commit:
            obj.save()
        return obj


class PricingPlanFeatureInline(admin.TabularInline):
    model = PricingPlanFeature
    form = PricingPlanFeatureInlineForm
    extra = 0
    fields = ("feature", "value_input", "is_visible")
    verbose_name = "Feature Value"
    verbose_name_plural = "Feature Values"

    def get_formset(self, request, obj=None, **kwargs):
        formset = super().get_formset(request, obj, **kwargs)
        if obj and obj.catalog_id:
            formset.form.base_fields["feature"].queryset = PricingFeature.objects.filter(
                catalog=obj.catalog
            ).order_by("display_order", "label", "key")
        else:
            formset.form.base_fields["feature"].queryset = PricingFeature.objects.none()
        return formset


class PricingCatalogAdminForm(forms.ModelForm):
    matrix_config = forms.CharField(required=False, widget=forms.HiddenInput())

    class Meta:
        model = PricingCatalog
        fields = "__all__"

    class Media:
        css = {"all": ("pricing/admin/pricing_catalog_matrix.css",)}
        js = ("pricing/admin/pricing_catalog_matrix.js",)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.seed_source_name = ""

        if self.is_bound:
            return

        if self.instance and self.instance.pk:
            matrix_config = self.instance.export_matrix_config()
            self.initial["matrix_config"] = json.dumps(matrix_config)
            return

        default_catalog = PricingCatalog.objects.filter(is_default=True).order_by("-updated_at").first()
        matrix_config = PricingCatalog.build_seed_matrix_config(default_catalog)
        if default_catalog is not None:
            self.seed_source_name = default_catalog.name
            self.initial.setdefault(
                "manage_plan_header_title",
                default_catalog.manage_plan_header_title,
            )
            self.initial.setdefault(
                "manage_plan_header_subtitle",
                default_catalog.manage_plan_header_subtitle,
            )

        self.initial["matrix_config"] = json.dumps(matrix_config)

    def clean_matrix_config(self):
        raw_matrix_config = self.cleaned_data.get("matrix_config")
        if not raw_matrix_config:
            raise forms.ValidationError("Add at least one pricing plan.")

        try:
            matrix_config = json.loads(raw_matrix_config)
        except json.JSONDecodeError as exc:
            raise forms.ValidationError(
                "The pricing matrix data could not be read. Reload the page and try again."
            ) from exc

        return PricingCatalog.validate_matrix_config(matrix_config)


@admin.register(PricingCatalog)
class PricingCatalogAdmin(admin.ModelAdmin):
    form = PricingCatalogAdminForm
    change_form_template = "admin/pricing/pricingcatalog/change_form.html"
    save_on_top = True

    list_display = [
        "name",
        "catalog_kind",
        "schedule_window",
        "priority",
        "live_status",
        "plan_count",
        "feature_count",
    ]
    list_filter = ["is_default", "is_active"]
    search_fields = ["name", "description"]
    readonly_fields = ["id", "created_at", "updated_at", "created_by", "live_status"]
    fieldsets = (
        (
            "Catalog",
            {
                "fields": (
                    "name",
                    "description",
                    "manage_plan_header_title",
                    "manage_plan_header_subtitle",
                    "is_default",
                    "is_active",
                    "priority",
                    "live_status",
                ),
                "description": (
                    "Use the matrix below to manage plan columns and feature rows from one place."
                ),
            },
        ),
        (
            "Schedule",
            {
                "fields": ("start_date", "end_date"),
                "description": "A scheduled catalog overrides the default catalog only during its date range.",
            },
        ),
        (
            "Metadata",
            {
                "fields": ("id", "created_at", "updated_at", "created_by"),
                "classes": ("collapse",),
            },
        ),
    )

    def catalog_kind(self, obj):
        return "Default" if obj.is_default else "Scheduled"

    def schedule_window(self, obj):
        if not obj.start_date and not obj.end_date:
            return "Always available"
        if obj.start_date and obj.end_date:
            return f"{obj.start_date:%b %d, %Y} to {obj.end_date:%b %d, %Y}"
        if obj.start_date:
            return f"Starts {obj.start_date:%b %d, %Y}"
        return f"Ends {obj.end_date:%b %d, %Y}"

    def live_status(self, obj):
        if obj is None or not getattr(obj, "pk", None):
            return "Draft"
        active_catalog = PricingCatalog.get_active_catalog()
        return "Live" if active_catalog and active_catalog.pk == obj.pk else "Not live"

    def plan_count(self, obj):
        count = obj.plans.count()
        if count <= 0:
            return "0 tiers"
        url = reverse("admin:pricing_pricingplan_changelist") + f"?catalog__id__exact={obj.id}"
        return format_html('<a href="{}">{} tiers</a>', url, count)

    def feature_count(self, obj):
        count = obj.features.count()
        if count <= 0:
            return "0 features"
        url = reverse("admin:pricing_pricingfeature_changelist") + f"?catalog__id__exact={obj.id}"
        return format_html('<a href="{}">{} features</a>', url, count)

    def has_add_permission(self, request):
        return _is_dokrunch_admin(request.user)

    def has_change_permission(self, request, obj=None):
        return _is_dokrunch_admin(request.user)

    def has_delete_permission(self, request, obj=None):
        return _is_dokrunch_admin(request.user)

    def has_view_permission(self, request, obj=None):
        return _can_view_pricing_admin(request.user)

    def has_module_permission(self, request):
        return _can_view_pricing_admin(request.user)

    def render_change_form(self, request, context, add=False, change=False, form_url="", obj=None):
        context["matrix_editor_schema"] = {
            "planTypes": [{"value": value, "label": label} for value, label in PricingPlan.PLAN_TYPES],
            "billingCycles": [{"value": value, "label": label} for value, label in PricingPlan.BILLING_CYCLES],
            "featureTypes": [
                {"value": value, "label": label}
                for value, label in PricingFeature._meta.get_field("value_type").choices
            ],
        }
        return super().render_change_form(request, context, add=add, change=change, form_url=form_url, obj=obj)

    def save_model(self, request, obj, form, change):
        if not _is_dokrunch_admin(request.user):
            raise PermissionDenied("Only dokrunch_admin users can save pricing catalogs.")

        if not obj.created_by_id:
            obj.created_by = request.user

        super().save_model(request, obj, form, change)
        obj.sync_matrix_config(
            form.cleaned_data["matrix_config"],
            created_by=request.user,
        )


@admin.register(PricingFeature)
class PricingFeatureAdmin(admin.ModelAdmin):
    list_display = [
        "label",
        "key",
        "catalog_link",
        "value_type",
        "show_on_pricing_table",
        "display_order",
    ]
    list_filter = ["catalog", "value_type", "show_on_pricing_table"]
    search_fields = ["label", "key", "catalog__name"]
    readonly_fields = ["id", "created_at", "updated_at"]
    fieldsets = (
        (
            "Feature",
            {
                "fields": ("catalog", "display_order", "key", "label", "value_type", "show_on_pricing_table"),
                "description": (
                    "Use stable keys like max_users, max_loan_applications, max_storage_gb, api_calls_per_month, "
                    "api_access, advanced_analytics, priority_support, white_label, and custom_integrations when you want "
                    "those values to sync to plan limits automatically."
                ),
            },
        ),
        ("Metadata", {"fields": ("id", "created_at", "updated_at"), "classes": ("collapse",)}),
    )

    def catalog_link(self, obj):
        url = reverse("admin:pricing_pricingcatalog_change", args=[obj.catalog_id])
        return format_html('<a href="{}">{}</a>', url, obj.catalog.name)


@admin.register(PricingPlan)
class PricingPlanAdmin(admin.ModelAdmin):
    inlines = [PricingPlanFeatureInline]

    list_display = [
        "name",
        "catalog_link",
        "plan_type",
        "billing_cycle",
        "base_price",
        "monthly_price",
        "is_active",
        "is_featured",
        "subscription_count",
    ]
    list_filter = ["catalog", "plan_type", "billing_cycle", "is_active", "is_featured"]
    search_fields = ["name", "description", "catalog__name"]
    readonly_fields = [
        "id",
        "created_at",
        "updated_at",
        "monthly_price",
        "created_by",
        "plan_features_preview",
    ]
    fieldsets = (
        (
            "Plan",
            {
                "fields": ("catalog", "display_order", "name", "description", "plan_type", "billing_cycle"),
                "description": "This is a classic Django page. Use the Feature Values table below to fill row values for this plan.",
            },
        ),
        (
            "Pricing",
            {
                "fields": (
                    "base_price",
                    "setup_fee",
                    "monthly_discount_percent",
                    "yearly_discount_percent",
                    "monthly_price",
                )
            },
        ),
        (
            "Fallback Limits",
            {
                "fields": (
                    "max_loan_applications",
                    "max_users",
                    "max_storage_gb",
                    "api_calls_per_month",
                    "api_access",
                    "advanced_analytics",
                    "priority_support",
                    "white_label",
                    "custom_integrations",
                ),
                "description": (
                    "Optional fallback values. If matching feature rows exist in the catalog, saved feature values below "
                    "will sync back into these fields automatically."
                ),
            },
        ),
        ("Status", {"fields": ("is_active", "is_featured")}),
        ("Current Snapshot", {"fields": ("plan_features_preview",)}),
        (
            "Metadata",
            {"fields": ("id", "created_at", "updated_at", "created_by"), "classes": ("collapse",)},
        ),
    )

    def catalog_link(self, obj):
        if not obj.catalog_id:
            return "Unassigned"
        url = reverse("admin:pricing_pricingcatalog_change", args=[obj.catalog_id])
        return format_html('<a href="{}">{}</a>', url, obj.catalog.name)

    def plan_features_preview(self, obj):
        if obj is None or not getattr(obj, "pk", None):
            return "Save the plan to preview its configured features."
        rows = obj.get_configured_plan_features(include_hidden=False)
        if not rows:
            return "No configured features"
        return format_html_join(
            format_html("<br>"),
            "{}: {}",
            ((row["label"], row["value"]) for row in rows),
        )

    def subscription_count(self, obj):
        count = obj.subscriptions.count()
        if count > 0:
            url = reverse("admin:pricing_subscription_changelist") + f"?plan__id__exact={obj.id}"
            return format_html('<a href="{}">{} subscriptions</a>', url, count)
        return "0 subscriptions"

    def has_add_permission(self, request):
        return _is_dokrunch_admin(request.user)

    def has_change_permission(self, request, obj=None):
        return _is_dokrunch_admin(request.user)

    def has_delete_permission(self, request, obj=None):
        return _is_dokrunch_admin(request.user)

    def save_model(self, request, obj, form, change):
        if not _is_dokrunch_admin(request.user):
            raise PermissionDenied("Only dokrunch_admin users can save pricing plans.")

        if not obj.created_by_id:
            obj.created_by = request.user

        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        _ensure_bound_feature_rows(form.instance)
        _sync_plan_feature_snapshot(form.instance)


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = [
        "name",
        "email",
        "company_name",
        "customer_type",
        "status",
        "subscription_count",
        "created_at",
    ]
    list_filter = ["customer_type", "status", "created_at"]
    search_fields = ["name", "email", "company_name"]
    readonly_fields = ["id", "created_at", "updated_at"]

    fieldsets = (
        (
            "Basic Information",
            {"fields": ("name", "email", "phone", "company_name", "customer_type", "status")},
        ),
        (
            "Address",
            {
                "fields": ("address_line1", "address_line2", "city", "state", "postal_code", "country"),
                "classes": ("collapse",),
            },
        ),
        ("Billing", {"fields": ("billing_email", "tax_id"), "classes": ("collapse",)}),
        (
            "Metadata",
            {"fields": ("id", "created_at", "updated_at", "created_by"), "classes": ("collapse",)},
        ),
    )

    def subscription_count(self, obj):
        count = obj.subscriptions.count()
        if count > 0:
            url = reverse("admin:pricing_subscription_changelist") + f"?customer__id__exact={obj.id}"
            return format_html('<a href="{}">{} subscriptions</a>', url, count)
        return "0 subscriptions"


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = [
        "customer_name",
        "plan_name",
        "status",
        "payment_source",
        "effective_price",
        "start_date",
        "end_date",
        "usage_percentage",
    ]
    list_filter = ["status", "payment_source", "plan__catalog", "plan__plan_type", "start_date"]
    search_fields = ["customer__name", "plan__name", "stripe_subscription_id"]
    readonly_fields = [
        "id",
        "created_at",
        "updated_at",
        "effective_price",
        "usage_percentage",
        "payment_source",
        "stripe_subscription_id",
    ]

    fieldsets = (
        (
            "Subscription Details",
            {"fields": ("customer", "plan", "status", "start_date", "end_date", "trial_end_date")},
        ),
        ("Pricing", {"fields": ("custom_price", "discount_percentage", "effective_price")}),
        (
            "Payment Tracking",
            {"fields": ("payment_source", "stripe_subscription_id"), "classes": ("collapse",)},
        ),
        (
            "Usage Tracking",
            {
                "fields": (
                    "current_loan_applications",
                    "current_users",
                    "current_storage_gb",
                    "current_storage_bytes",
                    "current_api_calls",
                    "usage_period_start",
                    "usage_percentage",
                )
            },
        ),
        (
            "Metadata",
            {"fields": ("id", "created_at", "updated_at", "created_by"), "classes": ("collapse",)},
        ),
    )

    def customer_name(self, obj):
        return obj.customer.name

    def plan_name(self, obj):
        return obj.plan.name

    def usage_percentage(self, obj):
        if obj.plan.max_loan_applications > 0:
            percentage = (obj.current_loan_applications / obj.plan.max_loan_applications) * 100
            color = "red" if percentage > 90 else "orange" if percentage > 70 else "green"
            return format_html('<span style="color: {};">{:.1f}%</span>', color, percentage)
        return "N/A"


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = [
        "invoice_number",
        "customer_name",
        "plan_name",
        "status",
        "payment_source",
        "total_amount",
        "issue_date",
        "due_date",
        "paid_date",
    ]
    list_filter = ["status", "payment_source", "issue_date", "due_date"]
    search_fields = [
        "invoice_number",
        "subscription__customer__name",
        "stripe_checkout_session_id",
        "stripe_payment_intent_id",
        "stripe_customer_email",
    ]
    readonly_fields = [
        "id",
        "created_at",
        "updated_at",
        "payment_source",
        "stripe_checkout_session_id",
        "stripe_payment_intent_id",
        "stripe_payment_status",
        "stripe_customer_email",
    ]

    fieldsets = (
        (
            "Invoice Details",
            {"fields": ("subscription", "invoice_number", "status", "issue_date", "due_date", "paid_date")},
        ),
        ("Amounts", {"fields": ("subtotal", "tax_amount", "discount_amount", "total_amount")}),
        (
            "Stripe Tracking",
            {
                "fields": (
                    "payment_source",
                    "stripe_checkout_session_id",
                    "stripe_payment_intent_id",
                    "stripe_payment_status",
                    "stripe_customer_email",
                ),
                "classes": ("collapse",),
            },
        ),
        ("Notes", {"fields": ("notes",), "classes": ("collapse",)}),
        ("Metadata", {"fields": ("id", "created_at", "updated_at", "created_by"), "classes": ("collapse",)}),
    )

    def customer_name(self, obj):
        return obj.subscription.customer.name

    def plan_name(self, obj):
        return obj.subscription.plan.name


@admin.register(PricingSettings)
class PricingSettingsAdmin(admin.ModelAdmin):
    list_display = ["default_currency", "tax_rate", "trial_days", "updated_at"]
    readonly_fields = ["id", "created_at", "updated_at", "updated_by"]

    fieldsets = (
        ("General Settings", {"fields": ("default_currency", "tax_rate")}),
        ("Trial Settings", {"fields": ("trial_days", "trial_plan")}),
        ("Billing Settings", {"fields": ("invoice_prefix", "invoice_notes", "payment_terms_days")}),
        (
            "Feature Settings",
            {"fields": ("allow_custom_pricing", "require_approval_for_custom", "auto_renewal")},
        ),
        (
            "Manage Plan UI",
            {
                "fields": (
                    "manage_plan_monthly_discount_percent",
                    "manage_plan_yearly_discount_percent",
                    "manage_plan_monthly_discount_label",
                    "manage_plan_yearly_discount_label",
                ),
                "description": "Global fallback labels/discounts. Header title and subtitle now come from the active Pricing Catalog.",
            },
        ),
        (
            "Metadata",
            {"fields": ("id", "created_at", "updated_at", "updated_by"), "classes": ("collapse",)},
        ),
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
    list_display = ["action_type", "description_short", "user_name", "timestamp", "related_objects"]
    list_filter = ["action_type", "timestamp"]
    search_fields = ["description", "user__username"]
    readonly_fields = ["id", "timestamp"]
    date_hierarchy = "timestamp"

    fieldsets = (
        ("Action Details", {"fields": ("action_type", "description", "timestamp", "user")}),
        ("Related Objects", {"fields": ("plan", "customer", "subscription", "invoice"), "classes": ("collapse",)}),
        ("Changes", {"fields": ("changes",), "classes": ("collapse",)}),
        ("Request Info", {"fields": ("ip_address", "user_agent"), "classes": ("collapse",)}),
        ("Metadata", {"fields": ("id",), "classes": ("collapse",)}),
    )

    def description_short(self, obj):
        return obj.description[:50] + "..." if len(obj.description) > 50 else obj.description

    def user_name(self, obj):
        return obj.user.get_full_name() if obj.user else "System"

    def related_objects(self, obj):
        objects = []
        if obj.plan:
            objects.append(f"Plan: {obj.plan.name}")
        if obj.customer:
            objects.append(f"Customer: {obj.customer.name}")
        if obj.subscription:
            objects.append(f"Subscription: {obj.subscription.id}")
        if obj.invoice:
            objects.append(f"Invoice: {obj.invoice.invoice_number}")
        return ", ".join(objects) if objects else "None"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


admin.site.site_header = "Pricing Management"
admin.site.site_title = "Pricing Admin"
admin.site.index_title = "Pricing Administration"
