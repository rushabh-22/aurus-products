from rest_framework import serializers

from .models import (
    BillingSettings,
    BillingWebhookEvent,
    Customer,
    Invoice,
    PaymentSession,
    PricingPlan,
    PricingPlanProduct,
    Subscription,
    WorkspacePlanAssignment,
)


class PricingPlanSerializer(serializers.ModelSerializer):
    products = serializers.SerializerMethodField()

    class Meta:
        model = PricingPlan
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "plan_type",
            "billing_cycle",
            "base_price",
            "setup_fee",
            "document_credits_per_month",
            "max_users",
            "max_storage_gb",
            "api_calls_per_month",
            "plan_features",
            "products",
            "is_active",
            "is_featured",
            "version",
            "created_at",
            "updated_at",
        ]

    def get_products(self, obj):
        return [
            {
                "product_id": str(plan_product.product_id),
                "product_slug": plan_product.product.slug,
                "product_name": plan_product.product.name,
                "is_enabled": plan_product.is_enabled,
                "user_limit": plan_product.user_limit,
                "config": plan_product.config,
            }
            for plan_product in obj.plan_products.select_related("product").order_by("product__sort_order")
        ]


class CustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = "__all__"


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = PricingPlanSerializer(read_only=True)

    class Meta:
        model = Subscription
        fields = "__all__"


class WorkspacePlanAssignmentSerializer(serializers.ModelSerializer):
    plan = PricingPlanSerializer(read_only=True)
    customer = CustomerSerializer(read_only=True)
    subscription = SubscriptionSerializer(read_only=True)

    class Meta:
        model = WorkspacePlanAssignment
        fields = "__all__"


class InvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invoice
        fields = "__all__"


class BillingSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = BillingSettings
        fields = "__all__"


class PaymentSessionSerializer(serializers.ModelSerializer):
    plan = PricingPlanSerializer(read_only=True)
    customer = CustomerSerializer(read_only=True)

    class Meta:
        model = PaymentSession
        fields = "__all__"


class BillingWebhookEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = BillingWebhookEvent
        fields = "__all__"
