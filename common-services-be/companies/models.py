import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from workspaces.models import Workspace


class CompanyProfile(models.Model):
    ONBOARDING_TYPE_CHOICES = [
        ("organization", "Organization"),
        ("individual", "Individual"),
    ]
    STATUS_CHOICES = [
        ("pending_review", "Pending Review"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
        ("suspended", "Suspended"),
    ]
    DUE_DILIGENCE_CHOICES = [
        ("not_started", "Not Started"),
        ("in_progress", "In Progress"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.OneToOneField(
        Workspace,
        on_delete=models.CASCADE,
        related_name="company_profile",
    )
    onboarding_type = models.CharField(
        max_length=20,
        choices=ONBOARDING_TYPE_CHOICES,
        default="organization",
    )
    display_name = models.CharField(max_length=160)
    legal_name = models.CharField(max_length=200, blank=True)
    tax_id = models.CharField(max_length=64, blank=True)
    registration_country = models.CharField(max_length=100, blank=True)
    registration_state = models.CharField(max_length=100, blank=True)
    hq_address = models.TextField(blank=True)
    company_type = models.CharField(max_length=100, blank=True)
    is_women_owned = models.BooleanField(default=False)
    supplier_diversity_flags = models.JSONField(default=list, blank=True)
    compliance_metadata = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default="pending_review")
    due_diligence_status = models.CharField(
        max_length=30,
        choices=DUE_DILIGENCE_CHOICES,
        default="not_started",
    )
    agreement_accepted = models.BooleanField(default=False)
    training_acknowledged = models.BooleanField(default=False)
    purpose_acknowledged = models.BooleanField(default=False)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_company_profiles",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["display_name"]

    def __str__(self):
        return self.display_name

    def approve(self, *, approved_by=None):
        self.status = "approved"
        self.due_diligence_status = "approved"
        self.approved_by = approved_by
        self.approved_at = timezone.now()
