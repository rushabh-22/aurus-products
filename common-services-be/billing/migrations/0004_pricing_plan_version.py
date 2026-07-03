import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def _serialize_datetime(value):
    return value.isoformat() if value else None


def _plan_snapshot(plan, plan_products):
    return {
        "id": str(plan.id),
        "slug": plan.slug,
        "name": plan.name,
        "description": plan.description,
        "plan_type": plan.plan_type,
        "billing_cycle": plan.billing_cycle,
        "base_price": str(plan.base_price),
        "setup_fee": str(plan.setup_fee),
        "document_credits_per_month": plan.document_credits_per_month,
        "max_users": plan.max_users,
        "max_storage_gb": plan.max_storage_gb,
        "api_calls_per_month": plan.api_calls_per_month,
        "plan_features": plan.plan_features,
        "is_active": plan.is_active,
        "is_featured": plan.is_featured,
        "version": plan.version,
        "created_at": _serialize_datetime(plan.created_at),
        "updated_at": _serialize_datetime(plan.updated_at),
        "products": [
            {
                "product_id": str(plan_product.product_id),
                "product_slug": plan_product.product.slug,
                "product_name": plan_product.product.name,
                "is_enabled": plan_product.is_enabled,
                "user_limit": plan_product.user_limit,
                "config": plan_product.config,
            }
            for plan_product in plan_products
        ],
    }


def create_initial_pricing_plan_versions(apps, schema_editor):
    PricingPlan = apps.get_model("billing", "PricingPlan")
    PricingPlanProduct = apps.get_model("billing", "PricingPlanProduct")
    PricingPlanVersion = apps.get_model("billing", "PricingPlanVersion")

    for plan in PricingPlan.objects.all().order_by("name"):
        plan.version = plan.version or 1
        plan.save(update_fields=["version"])
        plan_products = (
            PricingPlanProduct.objects.filter(plan=plan)
            .select_related("product")
            .order_by("product__sort_order", "product__name")
        )
        PricingPlanVersion.objects.get_or_create(
            plan_object_id=plan.id,
            version=plan.version,
            defaults={
                "plan": plan,
                "plan_slug": plan.slug,
                "change_type": "create",
                "snapshot": _plan_snapshot(plan, plan_products),
                "created_by_id": plan.created_by_id,
            },
        )


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("billing", "0003_alter_paymentsession_amount"),
    ]

    operations = [
        migrations.AddField(
            model_name="pricingplan",
            name="version",
            field=models.PositiveIntegerField(default=1),
        ),
        migrations.CreateModel(
            name="PricingPlanVersion",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("plan_object_id", models.UUIDField(db_index=True)),
                ("plan_slug", models.SlugField(db_index=True, max_length=100)),
                ("version", models.PositiveIntegerField()),
                (
                    "change_type",
                    models.CharField(
                        choices=[
                            ("create", "Create"),
                            ("update", "Update"),
                            ("delete", "Delete"),
                        ],
                        default="update",
                        max_length=20,
                    ),
                ),
                ("snapshot", models.JSONField(blank=True, default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="created_pricing_plan_versions",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "plan",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="versions",
                        to="billing.pricingplan",
                    ),
                ),
            ],
            options={
                "ordering": ["-version", "-created_at"],
            },
        ),
        migrations.AddConstraint(
            model_name="pricingplanversion",
            constraint=models.UniqueConstraint(
                fields=("plan_object_id", "version"),
                name="unique_pricing_plan_version",
            ),
        ),
        migrations.RunPython(create_initial_pricing_plan_versions, migrations.RunPython.noop),
    ]
