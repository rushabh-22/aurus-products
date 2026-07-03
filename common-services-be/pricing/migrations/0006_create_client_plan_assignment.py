from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0013_add_user_security_fields"),
        ("pricing", "0005_stripe_demo_payment_tracking"),
    ]

    operations = [
        migrations.CreateModel(
            name="ClientPlanAssignment",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                (
                    "onboarding_type",
                    models.CharField(
                        choices=[("organization", "Organization"), ("individual", "Individual")],
                        default="organization",
                        max_length=20,
                    ),
                ),
                (
                    "config_snapshot",
                    models.JSONField(
                        blank=True,
                        default=dict,
                        help_text="Resolved plan config at the moment it was applied to the account.",
                    ),
                ),
                ("applied_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "applied_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="applied_client_plans",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "client_account",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="plan_assignment",
                        to="accounts.clientaccount",
                    ),
                ),
                (
                    "customer",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="client_plan_assignments",
                        to="pricing.customer",
                    ),
                ),
                (
                    "plan",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="client_assignments",
                        to="pricing.pricingplan",
                    ),
                ),
                (
                    "subscription",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="client_plan_assignment",
                        to="pricing.subscription",
                    ),
                ),
            ],
            options={
                "verbose_name": "Client Plan Assignment",
                "verbose_name_plural": "Client Plan Assignments",
                "ordering": ["-updated_at"],
            },
        ),
    ]
