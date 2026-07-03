import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("workspaces", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="CompanyProfile",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("display_name", models.CharField(max_length=160)),
                ("legal_name", models.CharField(blank=True, max_length=200)),
                ("tax_id", models.CharField(blank=True, max_length=64)),
                ("registration_country", models.CharField(blank=True, max_length=100)),
                ("registration_state", models.CharField(blank=True, max_length=100)),
                ("hq_address", models.TextField(blank=True)),
                ("company_type", models.CharField(blank=True, max_length=100)),
                ("is_women_owned", models.BooleanField(default=False)),
                ("supplier_diversity_flags", models.JSONField(blank=True, default=list)),
                ("compliance_metadata", models.JSONField(blank=True, default=dict)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("pending_review", "Pending Review"),
                            ("approved", "Approved"),
                            ("rejected", "Rejected"),
                            ("suspended", "Suspended"),
                        ],
                        default="pending_review",
                        max_length=30,
                    ),
                ),
                (
                    "due_diligence_status",
                    models.CharField(
                        choices=[
                            ("not_started", "Not Started"),
                            ("in_progress", "In Progress"),
                            ("approved", "Approved"),
                            ("rejected", "Rejected"),
                        ],
                        default="not_started",
                        max_length=30,
                    ),
                ),
                ("agreement_accepted", models.BooleanField(default=False)),
                ("training_acknowledged", models.BooleanField(default=False)),
                ("purpose_acknowledged", models.BooleanField(default=False)),
                ("approved_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "approved_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="approved_company_profiles",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "workspace",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="company_profile",
                        to="workspaces.workspace",
                    ),
                ),
            ],
            options={"ordering": ["display_name"]},
        ),
    ]

