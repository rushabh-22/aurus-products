import django.utils.timezone
from django.db import migrations, models


BYTES_PER_GB = 1024 ** 3


def _build_plan_feature_rows(PricingPlanFeature, plan):
    feature_values = (
        PricingPlanFeature.objects.filter(plan=plan)
        .select_related("feature")
        .order_by("feature__display_order", "feature__label", "feature__key")
    )
    rows = []
    for feature_value in feature_values:
        if not feature_value.is_visible or not feature_value.feature.show_on_pricing_table:
            continue
        rows.append(
            {
                "key": feature_value.feature.key,
                "label": feature_value.feature.label,
                "type": feature_value.feature.value_type,
                "value": feature_value.value,
            }
        )
    return rows


def seed_plan_usage_quotas(apps, schema_editor):
    PricingCatalog = apps.get_model("pricing", "PricingCatalog")
    PricingFeature = apps.get_model("pricing", "PricingFeature")
    PricingPlan = apps.get_model("pricing", "PricingPlan")
    PricingPlanFeature = apps.get_model("pricing", "PricingPlanFeature")
    Subscription = apps.get_model("pricing", "Subscription")

    plan_presets = {
        "starter": {"max_users": 5, "max_storage_gb": 2, "api_calls_per_month": 5000, "api_access": True},
        "growth": {"max_users": 10, "max_storage_gb": 5, "api_calls_per_month": 10000, "api_access": True},
        "professional": {"max_users": 10, "max_storage_gb": 5, "api_calls_per_month": 10000, "api_access": True},
        "enterprise": {"max_users": 20, "max_storage_gb": 10, "api_calls_per_month": 12000, "api_access": True},
        "premium": {"max_users": 20, "max_storage_gb": 10, "api_calls_per_month": 12000, "api_access": True},
    }
    fallback_presets = [
        {"max_users": 5, "max_storage_gb": 2, "api_calls_per_month": 5000, "api_access": True},
        {"max_users": 10, "max_storage_gb": 5, "api_calls_per_month": 10000, "api_access": True},
        {"max_users": 20, "max_storage_gb": 10, "api_calls_per_month": 12000, "api_access": True},
    ]
    feature_defs = [
        ("max_users", "Users", "count"),
        ("max_storage_gb", "Storage (GB)", "count"),
        ("api_calls_per_month", "API Calls / Month", "count"),
    ]

    for catalog in PricingCatalog.objects.all():
        plans = list(PricingPlan.objects.filter(catalog=catalog).order_by("display_order", "base_price", "name"))
        if not plans:
            continue

        matched_plan_ids = set()
        for index, plan in enumerate(plans):
            preset = plan_presets.get(str(plan.name or "").strip().lower())
            if preset is None and index < len(fallback_presets):
                preset = fallback_presets[index]
            if preset is None:
                continue

            changed_fields = []
            for field_name, value in preset.items():
                if getattr(plan, field_name) != value:
                    setattr(plan, field_name, value)
                    changed_fields.append(field_name)
            if changed_fields:
                plan.save(update_fields=changed_fields + ["updated_at"])
            matched_plan_ids.add(plan.id)

        if not matched_plan_ids:
            continue

        next_display_order = (
            PricingFeature.objects.filter(catalog=catalog).aggregate(models.Max("display_order")).get("display_order__max")
            or 0
        )
        feature_map = {}
        for key, label, value_type in feature_defs:
            feature = PricingFeature.objects.filter(catalog=catalog, key=key).first()
            if feature is None:
                next_display_order += 1
                feature = PricingFeature.objects.create(
                    catalog=catalog,
                    key=key,
                    label=label,
                    value_type=value_type,
                    show_on_pricing_table=True,
                    display_order=next_display_order,
                )
            else:
                changed_fields = []
                if feature.label != label:
                    feature.label = label
                    changed_fields.append("label")
                if feature.value_type != value_type:
                    feature.value_type = value_type
                    changed_fields.append("value_type")
                if not feature.show_on_pricing_table:
                    feature.show_on_pricing_table = True
                    changed_fields.append("show_on_pricing_table")
                if changed_fields:
                    feature.save(update_fields=changed_fields + ["updated_at"])
            feature_map[key] = feature

        for plan in plans:
            for key, _, _ in feature_defs:
                PricingPlanFeature.objects.update_or_create(
                    plan=plan,
                    feature=feature_map[key],
                    defaults={
                        "value": getattr(plan, key),
                        "is_visible": True,
                    },
                )

            plan.plan_features = _build_plan_feature_rows(PricingPlanFeature, plan)
            plan.save(update_fields=["plan_features", "updated_at"])

    current_period_start = django.utils.timezone.now().date().replace(day=1)
    for subscription in Subscription.objects.all():
        changed_fields = []
        if not subscription.current_storage_bytes and subscription.current_storage_gb:
            subscription.current_storage_bytes = int(subscription.current_storage_gb) * BYTES_PER_GB
            changed_fields.append("current_storage_bytes")
        if not subscription.usage_period_start:
            subscription.usage_period_start = current_period_start
            changed_fields.append("usage_period_start")
        if changed_fields:
            subscription.save(update_fields=changed_fields + ["updated_at"])


class Migration(migrations.Migration):

    dependencies = [
        ("pricing", "0006_create_client_plan_assignment"),
    ]

    operations = [
        migrations.AddField(
            model_name="pricingplan",
            name="api_calls_per_month",
            field=models.PositiveIntegerField(default=5000),
        ),
        migrations.AddField(
            model_name="subscription",
            name="current_api_calls",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="subscription",
            name="current_storage_bytes",
            field=models.BigIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="subscription",
            name="usage_period_start",
            field=models.DateField(default=django.utils.timezone.now),
        ),
        migrations.RunPython(seed_plan_usage_quotas, migrations.RunPython.noop),
    ]
