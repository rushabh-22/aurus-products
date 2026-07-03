import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def _get_table_column_names(schema_editor, table_name):
    with schema_editor.connection.cursor() as cursor:
        return {
            column.name
            for column in schema_editor.connection.introspection.get_table_description(
                cursor,
                table_name,
            )
        }


def _ensure_pricing_plan_created_by_column(PricingPlan, schema_editor):
    column_names = _get_table_column_names(schema_editor, PricingPlan._meta.db_table)
    if "created_by_id" not in column_names:
        # Some deployed databases predate the historical `created_by` FK even
        # though the migration state already includes it.
        schema_editor.add_field(PricingPlan, PricingPlan._meta.get_field("created_by"))
        column_names.add("created_by_id")
    return column_names


def assign_existing_plans_to_default_catalog(apps, schema_editor):
    PricingCatalog = apps.get_model("pricing", "PricingCatalog")
    PricingPlan = apps.get_model("pricing", "PricingPlan")
    db_alias = schema_editor.connection.alias

    column_names = _ensure_pricing_plan_created_by_column(PricingPlan, schema_editor)
    selected_fields = ["id", "base_price", "name"]
    if "created_by_id" in column_names:
        selected_fields.append("created_by")

    existing_plans = list(
        PricingPlan.objects.using(db_alias).only(*selected_fields).order_by("base_price", "name")
    )
    if not existing_plans:
        return

    created_by_id = next(
        (getattr(plan, "created_by_id", None) for plan in existing_plans if getattr(plan, "created_by_id", None)),
        None,
    )
    default_catalog = PricingCatalog.objects.using(db_alias).filter(is_default=True).first()
    if default_catalog is None:
        default_catalog = PricingCatalog.objects.using(db_alias).create(
            name="Default Pricing",
            description="Migrated default pricing catalog.",
            is_default=True,
            is_active=True,
            priority=0,
            created_by_id=created_by_id,
        )

    for index, plan in enumerate(existing_plans, start=1):
        PricingPlan.objects.using(db_alias).filter(pk=plan.pk).update(
            catalog_id=default_catalog.id,
            display_order=index,
        )


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("pricing", "0002_add_cycle_discounts_and_manage_plan_settings"),
    ]

    operations = [
        migrations.CreateModel(
            name="PricingCatalog",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=120, unique=True)),
                ("description", models.TextField(blank=True)),
                ("is_default", models.BooleanField(default=False, help_text="Fallback catalog used whenever no scheduled catalog is active.")),
                ("is_active", models.BooleanField(default=True)),
                ("start_date", models.DateField(blank=True, null=True)),
                ("end_date", models.DateField(blank=True, null=True)),
                ("priority", models.PositiveIntegerField(default=0, help_text="Higher priority wins if multiple scheduled catalogs overlap.")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="created_pricing_catalogs", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "verbose_name": "Pricing Catalog",
                "verbose_name_plural": "Pricing Catalogs",
                "ordering": ["-is_default", "-priority", "name"],
            },
        ),
        migrations.AddField(
            model_name="pricingplan",
            name="catalog",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="plans", to="pricing.pricingcatalog"),
        ),
        migrations.AddField(
            model_name="pricingplan",
            name="display_order",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AlterField(
            model_name="pricingplan",
            name="name",
            field=models.CharField(max_length=100),
        ),
        migrations.CreateModel(
            name="PricingFeature",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("key", models.SlugField(max_length=80)),
                ("label", models.CharField(max_length=120)),
                ("value_type", models.CharField(choices=[("count", "Count"), ("text", "Text"), ("boolean", "Boolean")], default="text", max_length=20)),
                ("display_order", models.PositiveIntegerField(default=0)),
                ("show_on_pricing_table", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("catalog", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="features", to="pricing.pricingcatalog")),
            ],
            options={
                "verbose_name": "Pricing Feature",
                "verbose_name_plural": "Pricing Features",
                "ordering": ["display_order", "label", "key"],
            },
        ),
        migrations.CreateModel(
            name="PricingPlanFeature",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("value", models.JSONField(default="")),
                ("is_visible", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("feature", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="plan_values", to="pricing.pricingfeature")),
                ("plan", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="feature_values", to="pricing.pricingplan")),
            ],
            options={
                "verbose_name": "Pricing Plan Feature",
                "verbose_name_plural": "Pricing Plan Features",
                "ordering": ["feature__display_order", "plan__display_order"],
            },
        ),
        migrations.RunPython(assign_existing_plans_to_default_catalog, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="pricingplan",
            constraint=models.UniqueConstraint(fields=("catalog", "name"), name="pricing_plan_unique_name_per_catalog"),
        ),
        migrations.AddConstraint(
            model_name="pricingfeature",
            constraint=models.UniqueConstraint(fields=("catalog", "key"), name="pricing_feature_unique_key_per_catalog"),
        ),
        migrations.AddConstraint(
            model_name="pricingplanfeature",
            constraint=models.UniqueConstraint(fields=("plan", "feature"), name="pricing_plan_feature_unique_plan_feature"),
        ),
    ]
