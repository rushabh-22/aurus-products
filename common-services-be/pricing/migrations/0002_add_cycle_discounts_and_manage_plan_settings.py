from decimal import Decimal

from django.db import migrations, models
from django.core.validators import MinValueValidator, MaxValueValidator


class Migration(migrations.Migration):

    dependencies = [
        ("pricing", "0002_add_plan_features"),
    ]

    operations = [
        migrations.AddField(
            model_name="pricingplan",
            name="monthly_discount_percent",
            field=models.DecimalField(
                decimal_places=2,
                default=Decimal("0.00"),
                max_digits=5,
                validators=[
                    MinValueValidator(Decimal("0.00")),
                    MaxValueValidator(Decimal("100.00")),
                ],
                help_text="Discount percentage for monthly billed plans.",
            ),
        ),
        migrations.AddField(
            model_name="pricingplan",
            name="yearly_discount_percent",
            field=models.DecimalField(
                decimal_places=2,
                default=Decimal("0.00"),
                max_digits=5,
                validators=[
                    MinValueValidator(Decimal("0.00")),
                    MaxValueValidator(Decimal("100.00")),
                ],
                help_text="Discount percentage for yearly billed plans.",
            ),
        ),
        migrations.AddField(
            model_name="pricingsettings",
            name="manage_plan_header_subtitle",
            field=models.TextField(
                blank=True,
                default="Choose the plan that fits your team and usage.",
            ),
        ),
        migrations.AddField(
            model_name="pricingsettings",
            name="manage_plan_header_title",
            field=models.CharField(
                default="Manage your subscription",
                max_length=160,
            ),
        ),
        migrations.AddField(
            model_name="pricingsettings",
            name="manage_plan_monthly_discount_label",
            field=models.CharField(blank=True, default="", max_length=120),
        ),
        migrations.AddField(
            model_name="pricingsettings",
            name="manage_plan_monthly_discount_percent",
            field=models.DecimalField(
                decimal_places=2,
                default=Decimal("0.00"),
                max_digits=5,
                validators=[
                    MinValueValidator(Decimal("0.00")),
                    MaxValueValidator(Decimal("100.00")),
                ],
            ),
        ),
        migrations.AddField(
            model_name="pricingsettings",
            name="manage_plan_yearly_discount_label",
            field=models.CharField(blank=True, default="", max_length=120),
        ),
        migrations.AddField(
            model_name="pricingsettings",
            name="manage_plan_yearly_discount_percent",
            field=models.DecimalField(
                decimal_places=2,
                default=Decimal("0.00"),
                max_digits=5,
                validators=[
                    MinValueValidator(Decimal("0.00")),
                    MaxValueValidator(Decimal("100.00")),
                ],
            ),
        ),
    ]
