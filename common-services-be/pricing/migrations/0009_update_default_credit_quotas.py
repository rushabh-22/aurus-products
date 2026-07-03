from django.db import migrations


CREDIT_LIMITS_BY_PLAN = {
    "starter": 500,
    "growth": 1500,
    "enterprise": 3500,
}
CREDIT_FEATURE_KEY = "max_loan_applications"
CREDIT_FEATURE_LABEL = "Credits / Month"


def _update_feature_rows(feature_rows, desired_value):
    if not isinstance(feature_rows, list):
        return feature_rows, False

    updated_rows = []
    changed = False
    found_credit_row = False

    for row in feature_rows:
        if not isinstance(row, dict):
            updated_rows.append(row)
            continue

        current_row = dict(row)
        if current_row.get("key") == CREDIT_FEATURE_KEY:
            found_credit_row = True
            if current_row.get("label") != CREDIT_FEATURE_LABEL:
                current_row["label"] = CREDIT_FEATURE_LABEL
                changed = True
            if current_row.get("type") != "count":
                current_row["type"] = "count"
                changed = True
            if current_row.get("value") != desired_value:
                current_row["value"] = desired_value
                changed = True

        updated_rows.append(current_row)

    if not found_credit_row:
        updated_rows.append(
            {
                "key": CREDIT_FEATURE_KEY,
                "label": CREDIT_FEATURE_LABEL,
                "type": "count",
                "value": desired_value,
            }
        )
        changed = True

    return updated_rows, changed


def update_default_credit_quotas(apps, schema_editor):
    PricingPlan = apps.get_model("pricing", "PricingPlan")
    PricingFeature = apps.get_model("pricing", "PricingFeature")
    PricingPlanFeature = apps.get_model("pricing", "PricingPlanFeature")
    ClientPlanAssignment = apps.get_model("pricing", "ClientPlanAssignment")

    for feature in PricingFeature.objects.filter(key=CREDIT_FEATURE_KEY).iterator():
        if feature.label != CREDIT_FEATURE_LABEL:
            feature.label = CREDIT_FEATURE_LABEL
            feature.save(update_fields=["label", "updated_at"])

    for plan in PricingPlan.objects.iterator():
        desired_limit = CREDIT_LIMITS_BY_PLAN.get(str(plan.name or "").strip().lower())
        if desired_limit is None:
            continue

        update_fields = []
        if plan.max_loan_applications != desired_limit:
            plan.max_loan_applications = desired_limit
            update_fields.append("max_loan_applications")

        plan_features, plan_features_changed = _update_feature_rows(plan.plan_features, desired_limit)
        if plan_features_changed:
            plan.plan_features = plan_features
            update_fields.append("plan_features")

        if update_fields:
            plan.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

        for plan_feature in PricingPlanFeature.objects.filter(plan=plan, feature__key=CREDIT_FEATURE_KEY).iterator():
            if plan_feature.value != desired_limit:
                plan_feature.value = desired_limit
                plan_feature.save(update_fields=["value", "updated_at"])

    for assignment in ClientPlanAssignment.objects.select_related("plan").iterator():
        desired_limit = CREDIT_LIMITS_BY_PLAN.get(str(assignment.plan.name or "").strip().lower())
        if desired_limit is None:
            continue

        snapshot = assignment.config_snapshot if isinstance(assignment.config_snapshot, dict) else {}
        changed = False

        limits = snapshot.get("limits")
        if not isinstance(limits, dict):
            limits = {}
            changed = True
        if limits.get(CREDIT_FEATURE_KEY) != desired_limit:
            limits[CREDIT_FEATURE_KEY] = desired_limit
            changed = True
        snapshot["limits"] = limits

        feature_rows, feature_rows_changed = _update_feature_rows(snapshot.get("featureRows"), desired_limit)
        if feature_rows_changed:
            snapshot["featureRows"] = feature_rows
            changed = True

        if changed:
            assignment.config_snapshot = snapshot
            assignment.save(update_fields=["config_snapshot", "updated_at"])


class Migration(migrations.Migration):

    dependencies = [
        ("pricing", "0008_update_starter_plan_price"),
    ]

    operations = [
        migrations.RunPython(update_default_credit_quotas, migrations.RunPython.noop),
    ]
