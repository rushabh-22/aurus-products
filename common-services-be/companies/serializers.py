from django.contrib.auth import get_user_model
from rest_framework import serializers

from workspaces.serializers import WorkspaceSerializer

from .models import CompanyProfile


class CompanyProfileSerializer(serializers.ModelSerializer):
    workspace = WorkspaceSerializer(read_only=True)
    approved_by_email = serializers.EmailField(source="approved_by.email", read_only=True)

    class Meta:
        model = CompanyProfile
        fields = [
            "id",
            "workspace",
            "onboarding_type",
            "display_name",
            "legal_name",
            "tax_id",
            "registration_country",
            "registration_state",
            "hq_address",
            "company_type",
            "is_women_owned",
            "supplier_diversity_flags",
            "compliance_metadata",
            "status",
            "due_diligence_status",
            "agreement_accepted",
            "training_acknowledged",
            "purpose_acknowledged",
            "approved_by",
            "approved_by_email",
            "approved_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "workspace",
            "approved_by",
            "approved_by_email",
            "approved_at",
            "created_at",
            "updated_at",
        ]


class CompanyRegistrationSerializer(serializers.Serializer):
    onboarding_type = serializers.ChoiceField(
        choices=CompanyProfile.ONBOARDING_TYPE_CHOICES,
        required=False,
        default="organization",
    )
    registration_type = serializers.ChoiceField(
        choices=CompanyProfile.ONBOARDING_TYPE_CHOICES,
        required=False,
        write_only=True,
    )
    product_slug = serializers.SlugField(required=False, allow_blank=True, write_only=True)
    role_name = serializers.CharField(required=False, allow_blank=True, write_only=True)
    email = serializers.EmailField()
    password = serializers.CharField(max_length=255)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    workspace_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    workspace_slug = serializers.SlugField(required=False, allow_blank=True)
    display_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    company_name = serializers.CharField(max_length=160, required=False, allow_blank=True, write_only=True)
    legal_name = serializers.CharField(max_length=200, required=False, allow_blank=True)
    tax_id = serializers.CharField(max_length=64, required=False, allow_blank=True)
    registration_country = serializers.CharField(max_length=100, required=False, allow_blank=True)
    registration_state = serializers.CharField(max_length=100, required=False, allow_blank=True)
    hq_address = serializers.CharField(required=False, allow_blank=True)
    company_type = serializers.CharField(max_length=100, required=False, allow_blank=True)
    is_women_owned = serializers.BooleanField(required=False, default=False)
    supplier_diversity_flags = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        default=list,
    )
    compliance_metadata = serializers.JSONField(required=False, default=dict)
    agreement_accepted = serializers.BooleanField()
    training_acknowledged = serializers.BooleanField()
    purpose_acknowledged = serializers.BooleanField()

    def validate_email(self, value):
        if get_user_model().objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with that email already exists.")
        return value

    def validate(self, attrs):
        onboarding_type = attrs.get("registration_type") or attrs.get("onboarding_type") or "organization"
        attrs["onboarding_type"] = onboarding_type

        email = attrs["email"]
        first_name = str(attrs.get("first_name") or "").strip()
        last_name = str(attrs.get("last_name") or "").strip()
        full_name = " ".join(part for part in [first_name, last_name] if part).strip()
        email_local = email.split("@", 1)[0]

        display_name = str(attrs.get("display_name") or attrs.get("company_name") or "").strip()
        workspace_name = str(attrs.get("workspace_name") or "").strip()

        if onboarding_type == "organization":
            resolved_display_name = display_name or workspace_name
            resolved_workspace_name = workspace_name or resolved_display_name
            if not resolved_display_name:
                raise serializers.ValidationError(
                    {"display_name": "Display name is required for organization onboarding."}
                )
            attrs["display_name"] = resolved_display_name
            attrs["workspace_name"] = resolved_workspace_name
            return attrs

        base_name = display_name or full_name or workspace_name or email_local
        if not base_name:
            raise serializers.ValidationError(
                "Individual onboarding requires at least a name, display name, workspace name, or email."
            )

        attrs["display_name"] = display_name or full_name or base_name
        attrs["workspace_name"] = workspace_name or f"{base_name} Workspace"
        if not str(attrs.get("legal_name") or "").strip():
            attrs["legal_name"] = attrs["display_name"]
        if not str(attrs.get("company_type") or "").strip():
            attrs["company_type"] = "individual"
        return attrs


class CompanyApprovalSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["approved", "rejected", "suspended"])
    due_diligence_status = serializers.ChoiceField(
        choices=[choice[0] for choice in CompanyProfile.DUE_DILIGENCE_CHOICES],
        required=False,
    )
    compliance_metadata = serializers.JSONField(required=False)
