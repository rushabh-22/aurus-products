from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from accounts.models import ClientAccount, LoanOfficerProfile
from billing.services import activate_workspace_plan
from notifications.services import emit_notification_event
from workspaces.models import Workspace, WorkspaceMembership

from .models import CompanyProfile


@dataclass(frozen=True)
class CompanyRegistrationResult:
    user: object
    workspace: object
    company: object


def _resolve_registration_defaults(validated_data):
    onboarding_type = validated_data.get("onboarding_type") or "organization"
    display_name = str(validated_data.get("display_name") or "").strip()
    workspace_name = str(validated_data.get("workspace_name") or "").strip()
    legal_name = str(validated_data.get("legal_name") or "").strip()
    company_type = str(validated_data.get("company_type") or "").strip()
    first_name = str(validated_data.get("first_name") or "").strip()
    last_name = str(validated_data.get("last_name") or "").strip()
    full_name = " ".join(part for part in [first_name, last_name] if part).strip()
    email_local = validated_data["email"].split("@", 1)[0]

    if onboarding_type == "individual":
        base_name = display_name or full_name or workspace_name or email_local
        return {
            "onboarding_type": onboarding_type,
            "display_name": display_name or full_name or base_name,
            "workspace_name": workspace_name or f"{base_name} Workspace",
            "legal_name": legal_name or (display_name or full_name or base_name),
            "company_type": company_type or "individual",
            "workspace_status": "active",
            "onboarding_state": "approved",
            "auto_approve": True,
        }

    return {
        "onboarding_type": onboarding_type,
        "display_name": display_name,
        "workspace_name": workspace_name,
        "legal_name": legal_name,
        "company_type": company_type,
        "workspace_status": "trial",
        "onboarding_state": "pending_review",
        "auto_approve": False,
    }


def get_accessible_company(user, workspace_id):
    company = (
        CompanyProfile.objects.select_related("workspace", "approved_by")
        .filter(workspace_id=workspace_id)
        .first()
    )
    if company is None:
        return None
    if user.is_staff or user.is_superuser:
        return company

    membership_exists = WorkspaceMembership.objects.filter(
        workspace=company.workspace,
        user=user,
        is_active=True,
    ).exists()
    return company if membership_exists else None


def _owner_membership(workspace):
    return (
        WorkspaceMembership.objects.select_related("user")
        .filter(workspace=workspace, membership_type="owner", is_active=True)
        .order_by("created_at")
        .first()
    )


def _sync_owner_verification(company):
    owner_membership = _owner_membership(company.workspace)
    if owner_membership is None:
        return None

    owner = owner_membership.user
    if owner.client_id:
        client_account = ClientAccount.objects.filter(client_id=owner.client_id).first()
        if client_account is not None:
            client_updates = []
            if company.status == "approved":
                if client_account.verification_status != "approved":
                    client_account.verification_status = "approved"
                    client_updates.append("verification_status")
                if client_account.verified_at is None:
                    client_account.verified_at = timezone.now()
                    client_updates.append("verified_at")
                if not client_account.is_active:
                    client_account.is_active = True
                    client_updates.append("is_active")
            elif company.status == "rejected":
                if client_account.verification_status != "rejected":
                    client_account.verification_status = "rejected"
                    client_updates.append("verification_status")
                if client_account.is_active:
                    client_account.is_active = False
                    client_updates.append("is_active")
            elif company.status == "suspended" and client_account.is_active:
                client_account.is_active = False
                client_updates.append("is_active")

            if client_updates:
                client_account.save(update_fields=list(dict.fromkeys(client_updates + ["updated_at"])))

    try:
        profile = owner.loan_officer_profile
    except LoanOfficerProfile.DoesNotExist:
        profile = None

    if profile is not None:
        profile_updates = []
        if company.display_name and profile.company_name != company.display_name:
            profile.company_name = company.display_name
            profile_updates.append("company_name")
        if company.status in {"approved", "rejected"} and profile.verification_status != company.status:
            profile.verification_status = company.status
            profile_updates.append("verification_status")
        if company.status == "approved" and profile.verified_at is None:
            profile.verified_at = timezone.now()
            profile_updates.append("verified_at")
        if company.status == "rejected" and profile.verification_note != "Rejected by Aurus admin":
            profile.verification_note = "Rejected by Aurus admin"
            profile_updates.append("verification_note")

        if profile_updates:
            profile.save(update_fields=list(dict.fromkeys(profile_updates)))

    return owner_membership


def register_company(validated_data):
    User = get_user_model()
    defaults = _resolve_registration_defaults(validated_data)
    requested_product_slug = str(validated_data.get("product_slug") or "").strip().lower()

    with transaction.atomic():
        user = User.objects.create_user(
            username=validated_data["email"],
            email=validated_data["email"],
            password=validated_data["password"],
            first_name=validated_data.get("first_name", ""),
            last_name=validated_data.get("last_name", ""),
        )
        workspace = Workspace.objects.create(
            name=defaults["workspace_name"],
            slug=validated_data.get("workspace_slug") or "",
            status=defaults["workspace_status"],
            created_by=user,
            metadata={
                "onboarding_state": defaults["onboarding_state"],
                "requested_product_slug": requested_product_slug,
            },
        )
        WorkspaceMembership.objects.create(
            user=user,
            workspace=workspace,
            membership_type="owner",
        )
        company = CompanyProfile.objects.create(
            workspace=workspace,
            onboarding_type=defaults["onboarding_type"],
            display_name=defaults["display_name"],
            legal_name=defaults["legal_name"],
            tax_id=validated_data.get("tax_id", ""),
            registration_country=validated_data.get("registration_country", ""),
            registration_state=validated_data.get("registration_state", ""),
            hq_address=validated_data.get("hq_address", ""),
            company_type=defaults["company_type"],
            is_women_owned=validated_data.get("is_women_owned", False),
            supplier_diversity_flags=validated_data.get("supplier_diversity_flags", []),
            compliance_metadata={
                **(validated_data.get("compliance_metadata", {}) or {}),
                "requested_product_slug": requested_product_slug,
            },
            agreement_accepted=validated_data["agreement_accepted"],
            training_acknowledged=validated_data["training_acknowledged"],
            purpose_acknowledged=validated_data["purpose_acknowledged"],
        )
        if defaults["auto_approve"]:
            company.approve()
            company.save(
                update_fields=[
                    "status",
                    "due_diligence_status",
                    "approved_by",
                    "approved_at",
                    "updated_at",
                ]
            )
            workspace.updated_at = timezone.now()
            workspace.save(update_fields=["updated_at"])

    return CompanyRegistrationResult(user=user, workspace=workspace, company=company)


def update_company_approval(company, *, validated_data, acted_by):
    company.status = validated_data["status"]
    if validated_data.get("due_diligence_status"):
        company.due_diligence_status = validated_data["due_diligence_status"]
    if "compliance_metadata" in validated_data:
        company.compliance_metadata = validated_data["compliance_metadata"]

    if validated_data["status"] == "approved":
        company.approve(approved_by=acted_by)
        company.workspace.status = "active"
        company.workspace.metadata = {
            **(company.workspace.metadata or {}),
            "onboarding_state": "approved",
        }
        company.workspace.save(update_fields=["status", "metadata", "updated_at"])
        assignment = getattr(company.workspace, "plan_assignment", None)
        if assignment is not None:
            activate_workspace_plan(
                company.workspace,
                assignment.plan,
                selected_product_slugs=(assignment.config_snapshot or {}).get("selected_product_slugs"),
                applied_by=acted_by,
            )
    else:
        company.approved_by = acted_by
        company.approved_at = None
        company.workspace.metadata = {
            **(company.workspace.metadata or {}),
            "onboarding_state": validated_data["status"],
        }
        company.workspace.save(update_fields=["metadata", "updated_at"])

    company.save(
        update_fields=[
            "status",
            "due_diligence_status",
            "compliance_metadata",
            "approved_by",
            "approved_at",
            "updated_at",
        ]
    )

    owner_membership = _sync_owner_verification(company)
    if owner_membership is not None:
        emit_notification_event(
            workspace=company.workspace,
            recipient=owner_membership.user,
            code="company_approval_status_changed",
            sender=acted_by,
            context={
                "company_name": company.display_name,
                "status": company.status,
            },
        )
    return company
