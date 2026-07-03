from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("pricing", "0004_catalog_manage_plan_headers"),
    ]

    operations = [
        migrations.AddField(
            model_name="subscription",
            name="payment_source",
            field=models.CharField(
                choices=[("manual", "Manual"), ("stripe_demo", "Stripe Demo")],
                default="manual",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="subscription",
            name="stripe_subscription_id",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
        migrations.AddField(
            model_name="invoice",
            name="payment_source",
            field=models.CharField(
                choices=[("manual", "Manual"), ("stripe_demo", "Stripe Demo")],
                default="manual",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="invoice",
            name="stripe_checkout_session_id",
            field=models.CharField(blank=True, max_length=255, null=True, unique=True),
        ),
        migrations.AddField(
            model_name="invoice",
            name="stripe_customer_email",
            field=models.EmailField(blank=True, default="", max_length=254),
        ),
        migrations.AddField(
            model_name="invoice",
            name="stripe_payment_intent_id",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
        migrations.AddField(
            model_name="invoice",
            name="stripe_payment_status",
            field=models.CharField(blank=True, default="", max_length=40),
        ),
    ]
