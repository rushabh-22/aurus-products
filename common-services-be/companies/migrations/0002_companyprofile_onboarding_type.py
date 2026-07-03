from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("companies", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="companyprofile",
            name="onboarding_type",
            field=models.CharField(
                choices=[("organization", "Organization"), ("individual", "Individual")],
                default="organization",
                max_length=20,
            ),
        ),
    ]
