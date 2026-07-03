from decimal import Decimal

from django.db import migrations


STARTER_PLAN_PRICE = Decimal("29.00")


def update_zero_priced_starter_plans(apps, schema_editor):
    PricingPlan = apps.get_model("pricing", "PricingPlan")

    for plan in PricingPlan.objects.filter(name__iexact="Starter", base_price__lte=Decimal("0.00")).iterator():
        plan.base_price = STARTER_PLAN_PRICE
        plan.save(update_fields=["base_price", "updated_at"])


class Migration(migrations.Migration):

    dependencies = [
        ("pricing", "0007_plan_usage_quotas"),
    ]

    operations = [
        migrations.RunPython(update_zero_priced_starter_plans, migrations.RunPython.noop),
    ]
