import json
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from products.models import ProductRecord

from .models import LoanApplication


LEGACY_STATUS_DISPLAY = {
    "new": "New",
    "in_review": "In Progress",
    "approved": "Approved",
    "rejected": "Rejected",
}

LEGACY_SYSTEM_DISPLAY = "Broker POS"
LEGACY_PRIORITY_DISPLAY = "Medium"


def _borrower_display_name(user):
    if user is None:
        return "Unknown"
    full_name = f"{user.first_name or ''} {user.last_name or ''}".strip()
    return full_name or user.email or user.username or "Unknown"


def _default_form_data(user):
    return {
        "borrower-info": {
            "fullName": _borrower_display_name(user) if user is not None else "",
            "email": getattr(user, "email", "") or "",
            "numberOfBorrowers": 1,
        },
        "income": {"incomes": []},
        "assets-liabilities": {},
        "real-estate": {},
        "loan-property": {},
        "declarations": {},
        "acknowledgments": {},
        "military-service": {},
        "demographics": {},
        "review-submit": {},
    }


def default_legacy_loan_data(user=None):
    return {
        "form_data": _default_form_data(user),
        "extracted_data": {},
        "page_statuses": {
            "document-upload": "Completed",
            "borrower-info": "In Progress",
        },
        "all_borrowers": [],
        "document_candidates": [],
        "identities": [],
    }


def _coerce_json_value(value, fallback):
    if value is None:
        return fallback
    if isinstance(value, str):
        if not value.strip():
            return fallback
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return fallback
    return value


def generate_legacy_loan_id():
    prefix = f"DK-{timezone.now().year}-"
    latest_loan_id = (
        LoanApplication.objects.filter(loan_id__startswith=prefix)
        .order_by("loan_id")
        .values_list("loan_id", flat=True)
        .last()
    )
    if latest_loan_id:
        try:
            next_number = int(str(latest_loan_id).rsplit("-", 1)[-1]) + 1
        except (TypeError, ValueError):
            next_number = 1
    else:
        next_number = 1
    return f"{prefix}{next_number:04d}"


def get_or_create_legacy_loan_application(user, *, workspace, product, created_by=None):
    if user is None or workspace is None or product is None:
        return None

    existing = (
        LoanApplication.objects.select_related("product_record", "applicant", "created_by")
        .filter(applicant=user, workspace=workspace)
        .order_by("created_at")
        .first()
    )
    if existing is not None:
        return existing

    creator = created_by or getattr(user, "referred_by", None) or user
    data = default_legacy_loan_data(user)

    for _ in range(5):
        loan_id = generate_legacy_loan_id()
        try:
            with transaction.atomic():
                product_record = ProductRecord.objects.create(
                    workspace=workspace,
                    product=product,
                    external_ref=loan_id,
                    title=loan_id,
                    status="new",
                    metadata={
                        "source": "legacy_1003",
                        "applicant_id": user.id,
                    },
                    created_by=creator,
                )
                return LoanApplication.objects.create(
                    workspace=workspace,
                    product_record=product_record,
                    applicant=user,
                    created_by=creator,
                    loan_id=loan_id,
                    amount=Decimal("0"),
                    status="new",
                    data=data,
                )
        except IntegrityError:
            continue
    raise IntegrityError("Unable to generate a unique legacy loan id.")


def visible_legacy_loan_applications(user):
    return (
        LoanApplication.objects.select_related("applicant", "created_by", "workspace", "product_record")
        .filter(
            Q(applicant=user)
            | Q(applicant__referred_by=user)
            | Q(created_by=user)
            | Q(workspace__memberships__user=user, workspace__memberships__is_active=True)
        )
        .distinct()
    )


def get_visible_legacy_loan_application(user, loan_id):
    return visible_legacy_loan_applications(user).filter(loan_id=loan_id).first()


def serialize_legacy_loan_application(loan_application, *, include_detail=False):
    if loan_application is None:
        return None

    applicant = loan_application.applicant
    data = {
        **default_legacy_loan_data(applicant),
        **(loan_application.data or {}),
    }
    form_data = data.get("form_data") or _default_form_data(applicant)
    borrower_info = form_data.get("borrower-info") if isinstance(form_data, dict) else {}
    address = (borrower_info or {}).get("address") or "Unknown"
    amount = loan_application.amount or Decimal("0")
    uploaded_files_count = 0
    if loan_application.product_record_id:
        from documents.models import UploadedDocument

        uploaded_files_count = UploadedDocument.objects.filter(
            product_record_id=loan_application.product_record_id
        ).count()
    payload = {
        "id": str(loan_application.id),
        "loan_id": loan_application.loan_id,
        "product_record_id": str(loan_application.product_record_id) if loan_application.product_record_id else None,
        "name": _borrower_display_name(applicant),
        "amount": str(amount),
        "amount_formatted": f"${amount:,.0f}",
        "address": address,
        "system": LEGACY_SYSTEM_DISPLAY,
        "status": LEGACY_STATUS_DISPLAY.get(loan_application.status, loan_application.status),
        "priority": LEGACY_PRIORITY_DISPLAY,
        "origination_date": loan_application.created_at.date().isoformat() if loan_application.created_at else None,
        "expiration_date": None,
        "uploaded_files_count": uploaded_files_count,
        "user_id": applicant.id if applicant is not None else None,
        "username": applicant.username if applicant is not None else "",
        "user_email": applicant.email if applicant is not None else "",
        "created_at": loan_application.created_at.isoformat() if loan_application.created_at else None,
        "updated_at": loan_application.updated_at.isoformat() if loan_application.updated_at else None,
    }
    if include_detail:
        payload.update(
            {
                "form_data": form_data,
                "extracted_data": data.get("extracted_data") or {},
                "all_borrowers": data.get("all_borrowers") or [],
                "page_statuses": data.get("page_statuses") or {},
                "document_candidates": data.get("document_candidates") or [],
                "identities": data.get("identities") or [],
                "progress_percentage": 0,
            }
        )
    return payload


def update_legacy_loan_application_data(loan_application, payload):
    data = {
        **default_legacy_loan_data(loan_application.applicant),
        **(loan_application.data or {}),
    }
    for key, fallback in (
        ("form_data", data.get("form_data") or {}),
        ("extracted_data", {}),
        ("page_statuses", {}),
        ("all_borrowers", []),
        ("document_candidates", []),
        ("identities", []),
    ):
        if key in payload:
            data[key] = _coerce_json_value(payload.get(key), fallback)

    loan_application.data = data
    loan_application.save(update_fields=["data", "updated_at"])
    return loan_application
