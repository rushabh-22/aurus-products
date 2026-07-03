from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from documents.models import DocumentCategory, DocumentType, ProcessingTask, UploadedDocument
from documents.services import (
    DocumentProcessingError,
    create_uploaded_document,
    dispatch_product_adapter,
    reset_uploaded_documents,
)
from products.modules.loan.compat import (
    default_legacy_loan_data,
    get_visible_legacy_loan_application,
    serialize_legacy_loan_application,
    update_legacy_loan_application_data,
    visible_legacy_loan_applications,
)


DOCUMENT_CATEGORIES = [
    {"id": "identity", "name": "Identity", "icon": "id-card", "document_types": []},
    {"id": "income", "name": "Income", "icon": "file-invoice-dollar", "document_types": []},
    {"id": "assets", "name": "Assets", "icon": "landmark", "document_types": []},
    {"id": "credit", "name": "Credit", "icon": "chart-line", "document_types": []},
    {"id": "loan", "name": "Loan", "icon": "file-contract", "document_types": []},
    {"id": "property", "name": "Property", "icon": "home", "document_types": []},
    {"id": "closing", "name": "Closing", "icon": "signature", "document_types": []},
    {"id": "other", "name": "Other", "icon": "file-alt", "document_types": []},
]


def _normalize_borrower_role(value):
    normalized = str(value or "").strip().lower().replace("-", "_")
    if normalized in {"borrower", "primary", "primary_borrower"}:
        return "primary_borrower"
    if normalized in {"co_borrower", "co_borrower_1", "co-borrower", "co-borrower-1"}:
        return "co_borrower1"
    if normalized.startswith("co_borrower"):
        suffix = "".join(char for char in normalized.replace("co_borrower", "") if char.isdigit())
        return f"co_borrower{suffix or '1'}"
    return normalized


def _is_borrower_role(value):
    role = _normalize_borrower_role(value)
    return role == "primary_borrower" or role.startswith("co_borrower")


def _borrower_identity_id(identity):
    for key in ("id", "identity_id", "identityId", "identityID", "file_id", "fileId", "fileID"):
        value = identity.get(key) if isinstance(identity, dict) else None
        if value not in (None, ""):
            return str(value)
    return ""


def _borrower_source_file_ids(identity):
    if not isinstance(identity, dict):
        return []
    values = []
    for key in ("sourceFileIds", "source_file_ids", "identifyingSourceFileIds", "identifying_source_file_ids"):
        raw_value = identity.get(key)
        if isinstance(raw_value, list):
            values.extend(raw_value)
    for key in ("file_id", "fileId", "fileID"):
        raw_value = identity.get(key)
        if raw_value not in (None, ""):
            values.append(raw_value)
    normalized = []
    seen = set()
    for value in values:
        string_value = str(value)
        if string_value in seen:
            continue
        seen.add(string_value)
        normalized.append(string_value)
    return normalized


def _borrower_name(identity):
    if not isinstance(identity, dict):
        return ""
    return " ".join(str(identity.get("name") or "").strip().split())


def _borrower_pages(existing_borrower, *, name, role, co_borrower_names, form_data):
    existing_pages = {}
    if isinstance(existing_borrower, dict):
        raw_pages = existing_borrower.get("borrower_info") or existing_borrower.get("borrowerInfo") or {}
        if isinstance(raw_pages, dict):
            existing_pages = dict(raw_pages)

    borrower_info_page = dict(existing_pages.get("borrower-info") or {})
    if role == "primary_borrower":
        borrower_info_page = {
            **(form_data.get("borrower-info") if isinstance(form_data, dict) else {}),
            **borrower_info_page,
        }
    borrower_info_page["fullName"] = name
    if role == "primary_borrower" and co_borrower_names:
        borrower_info_page["typeOfCredit"] = borrower_info_page.get("typeOfCredit") or "Joint"
        borrower_info_page["coBorrowerNames"] = co_borrower_names
        borrower_info_page["numberOfBorrowers"] = max(
            int(borrower_info_page.get("numberOfBorrowers") or 0),
            len(co_borrower_names) + 1,
        )

    return {
        **existing_pages,
        "borrower-info": borrower_info_page,
    }


def _find_existing_borrower(existing_borrowers, identity):
    identity_id = _borrower_identity_id(identity)
    identity_name = _borrower_name(identity).lower()
    role = _normalize_borrower_role(identity.get("role") if isinstance(identity, dict) else "")

    for borrower in existing_borrowers:
        if not isinstance(borrower, dict):
            continue
        borrower_ids = {
            str(value)
            for value in (
                borrower.get("id"),
                borrower.get("identity_id"),
                borrower.get("identityId"),
                *((borrower.get("identityIds") or []) if isinstance(borrower.get("identityIds"), list) else []),
            )
            if value not in (None, "")
        }
        if identity_id and identity_id in borrower_ids:
            return borrower

    for borrower in existing_borrowers:
        if not isinstance(borrower, dict):
            continue
        borrower_name = str(borrower.get("name") or "").strip().lower()
        borrower_role = _normalize_borrower_role(borrower.get("role"))
        if borrower_name and borrower_name == identity_name and borrower_role == role:
            return borrower

    for borrower in existing_borrowers:
        if isinstance(borrower, dict) and _normalize_borrower_role(borrower.get("role")) == role:
            return borrower
    return None


def _build_all_borrowers_from_identities(existing_borrowers, identities, form_data):
    if not isinstance(existing_borrowers, list):
        existing_borrowers = []
    valid_identities = [
        identity
        for identity in (identities or [])
        if isinstance(identity, dict) and _borrower_name(identity) and _is_borrower_role(identity.get("role"))
    ]
    if not valid_identities:
        return []

    role_order = {"primary_borrower": 0}
    sorted_identities = sorted(
        valid_identities,
        key=lambda identity: (
            role_order.get(_normalize_borrower_role(identity.get("role")), 1),
            _normalize_borrower_role(identity.get("role")),
            _borrower_name(identity).lower(),
        ),
    )
    co_borrower_names = [
        _borrower_name(identity)
        for identity in sorted_identities
        if _normalize_borrower_role(identity.get("role")).startswith("co_borrower")
    ]

    borrowers = []
    used_roles = set()
    for index, identity in enumerate(sorted_identities):
        role = _normalize_borrower_role(identity.get("role"))
        if role in used_roles:
            continue
        used_roles.add(role)
        name = _borrower_name(identity)
        existing_borrower = _find_existing_borrower(existing_borrowers, identity)
        identity_id = _borrower_identity_id(identity)
        borrower_id = (
            existing_borrower.get("id")
            if isinstance(existing_borrower, dict) and existing_borrower.get("id") not in (None, "")
            else identity_id or f"{role}-{index}"
        )
        source_file_ids = _borrower_source_file_ids(identity)
        existing_identity_ids = []
        if isinstance(existing_borrower, dict) and isinstance(existing_borrower.get("identityIds"), list):
            existing_identity_ids = existing_borrower.get("identityIds")
        identity_ids = []
        for value in [*existing_identity_ids, identity_id]:
            if value and str(value) not in identity_ids:
                identity_ids.append(str(value))

        borrowers.append(
            {
                "id": borrower_id,
                "name": name,
                "role": role,
                "borrower_info": _borrower_pages(
                    existing_borrower,
                    name=name,
                    role=role,
                    co_borrower_names=co_borrower_names,
                    form_data=form_data or {},
                ),
                "borrowerInfo": _borrower_pages(
                    existing_borrower,
                    name=name,
                    role=role,
                    co_borrower_names=co_borrower_names,
                    form_data=form_data or {},
                ).get("borrower-info", {}),
                "identityIds": identity_ids,
                "sourceFileIds": source_file_ids,
                "identifyingSourceFileIds": identity.get("identifyingSourceFileIds") or [],
            }
        )

    return borrowers


def _category_icon(category_name):
    normalized = str(category_name or "").strip().lower()
    for item in DOCUMENT_CATEGORIES:
        if item["name"].lower() == normalized or item["id"].lower() == normalized:
            return item["icon"]
    return "file-alt"


def _get_or_create_category(category_name):
    normalized = str(category_name or "").strip()
    if not normalized:
        return None
    category = DocumentCategory.objects.filter(name__iexact=normalized).first()
    if category is not None:
        return category
    return DocumentCategory.objects.create(name=normalized, icon=_category_icon(normalized))


def _get_or_create_document_type(document_type_name, category=None):
    normalized = str(document_type_name or "").strip() or (category.name if category else "Other")
    document_type = DocumentType.objects.filter(name__iexact=normalized).first()
    if document_type is None:
        document_type = DocumentType.objects.create(name=normalized)
    if category is not None:
        document_type.categories.add(category)
    return document_type


def _uploaded_documents_for_loan(loan_application):
    if loan_application is None or not loan_application.product_record_id:
        return UploadedDocument.objects.none()
    return (
        UploadedDocument.objects.filter(product_record=loan_application.product_record)
        .select_related("document_type", "task", "product_record", "product_record__product")
        .prefetch_related("document_type__categories")
        .order_by("-updated_at", "-created_at")
    )


def _visible_uploaded_document(user, file_id):
    try:
        return (
            UploadedDocument.objects.select_related("document_type", "task", "product_record", "product_record__product")
            .prefetch_related("document_type__categories")
            .filter(
                pk=file_id,
            )
            .filter(
                Q(workspace__memberships__user=user, workspace__memberships__is_active=True)
                | Q(product_record__loan_application__applicant=user)
                | Q(product_record__loan_application__applicant__referred_by=user)
                | Q(product_record__loan_application__created_by=user)
                | Q(
                    product_record__loan_application__workspace__memberships__user=user,
                    product_record__loan_application__workspace__memberships__is_active=True,
                )
            )
            .distinct()
            .get()
        )
    except (UploadedDocument.DoesNotExist, ValidationError, ValueError):
        return None


def _document_type_name(uploaded_document):
    if uploaded_document.document_type_id:
        return uploaded_document.document_type.name
    task = uploaded_document.task
    if task is not None:
        for value in (
            task.detected_document_type,
            task.requested_document_type,
            (task.request_payload or {}).get("azure_model_label"),
            (task.request_payload or {}).get("document_type"),
        ):
            normalized = str(value or "").strip()
            if normalized:
                return normalized
    return "Other" if uploaded_document.status in {"completed", "quarantined"} else ""


def _document_categories(uploaded_document):
    document_type = uploaded_document.document_type
    if document_type is None:
        return []
    categories = [
        {"name": category.name, "icon": category.icon or _category_icon(category.name)}
        for category in document_type.categories.all()
    ]
    if categories:
        return categories
    if document_type.name.strip().lower() == "other":
        return [{"name": "Other", "icon": "file-alt"}]
    return []


def _legacy_extracted_data(uploaded_document):
    payload = uploaded_document.extracted_payload or {}
    validation_errors = []
    if uploaded_document.notes:
        validation_errors.append({"type": "note", "data": uploaded_document.notes})
    return {
        "validated_data": payload,
        "validation_errors": validation_errors,
        "raw_result_data": uploaded_document.raw_extracted_payload or {},
    }


def _legacy_uploaded_file(uploaded_document):
    try:
        loan_application = uploaded_document.product_record.loan_application
    except Exception:
        loan_application = None
    document_type_name = _document_type_name(uploaded_document)
    extracted_data = _legacy_extracted_data(uploaded_document)
    return {
        "id": str(uploaded_document.id),
        "name": uploaded_document.name,
        "file": uploaded_document.file_url,
        "file_url": uploaded_document.file_url,
        "source_file_url": uploaded_document.source_file_url,
        "file_size_bytes": uploaded_document.file_size_bytes,
        "status": uploaded_document.status,
        "validated_status": uploaded_document.validated_status,
        "notes": uploaded_document.notes,
        "document_type": document_type_name,
        "document_type_name": document_type_name,
        "document_category": _document_categories(uploaded_document),
        "extracted_data": extracted_data,
        "loan_data": uploaded_document.extracted_payload or {},
        "raw_extracted_payload": uploaded_document.raw_extracted_payload or {},
        "task_id": str(uploaded_document.task_id) if uploaded_document.task_id else None,
        "schema": uploaded_document.document_type.schema if uploaded_document.document_type_id else None,
        "uploaded_at": uploaded_document.created_at.isoformat() if uploaded_document.created_at else None,
        "created_at": uploaded_document.created_at.isoformat() if uploaded_document.created_at else None,
        "updated_at": uploaded_document.updated_at.isoformat() if uploaded_document.updated_at else None,
        "loan_application": {
            "loan_id": loan_application.loan_id,
        } if loan_application is not None else None,
    }


def _status_payload_for_task(task):
    uploaded_document = getattr(task, "uploaded_document", None)
    status_value = task.status
    if task.status == "completed":
        status_value = "validated"
    elif task.status == "failed":
        status_value = "failed"
    elif uploaded_document is not None and uploaded_document.status == "error":
        status_value = "failed"

    document_type = _document_type_name(uploaded_document) if uploaded_document is not None else task.detected_document_type
    normalized_doc_type = str(document_type or "").strip().lower()
    return {
        "status": status_value,
        "document_type": document_type,
        "doc_type": document_type,
        "document_category": _document_categories(uploaded_document) if uploaded_document is not None else [],
        "unsupported": normalized_doc_type == "other",
        "validated_status": uploaded_document.validated_status if uploaded_document is not None else "",
        "result": task.result_data or {},
        "error": task.error_message or "",
    }


@api_view(["GET"])
@permission_classes([AllowAny])
def get_categories(request):
    return Response(DOCUMENT_CATEGORIES)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_loans(request):
    loans = visible_legacy_loan_applications(request.user).order_by("-updated_at")
    return Response([
        serialize_legacy_loan_application(loan, include_detail=True)
        for loan in loans
    ])


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_loan(request):
    loan_id = str(request.query_params.get("loan_id") or "").strip()
    if not loan_id:
        return Response({"error": "loan_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    loan_application = get_visible_legacy_loan_application(request.user, loan_id)
    if loan_application is None:
        return Response({"error": "Loan application not found."}, status=status.HTTP_404_NOT_FOUND)

    return Response(
        {
            "loan": serialize_legacy_loan_application(loan_application, include_detail=True),
            "uploaded_files": [
                _legacy_uploaded_file(uploaded_document)
                for uploaded_document in _uploaded_documents_for_loan(loan_application)
            ],
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def save_form_data(request):
    loan_id = str(request.data.get("loan_id") or request.data.get("loanID") or "").strip()
    if not loan_id:
        return Response({"error": "loan_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    loan_application = get_visible_legacy_loan_application(request.user, loan_id)
    if loan_application is None:
        return Response({"error": "Loan application not found."}, status=status.HTTP_404_NOT_FOUND)

    update_legacy_loan_application_data(loan_application, request.data)
    return Response(
        {
            "success": True,
            "loan": serialize_legacy_loan_application(loan_application, include_detail=True),
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def reset_loan_application(request):
    loan_id = str(request.data.get("loan_id") or request.data.get("loanID") or "").strip()
    if not loan_id:
        return Response({"error": "loan_id is required."}, status=status.HTTP_400_BAD_REQUEST)

    loan_application = get_visible_legacy_loan_application(request.user, loan_id)
    if loan_application is None:
        return Response({"error": "Loan application not found."}, status=status.HTTP_404_NOT_FOUND)

    product_slug = ""
    if loan_application.product_record_id and loan_application.product_record.product_id:
        product_slug = loan_application.product_record.product.slug

    with transaction.atomic():
        reset_result = reset_uploaded_documents(
            queryset=_uploaded_documents_for_loan(loan_application),
            product_slug=product_slug,
        )
        loan_application.data = default_legacy_loan_data(loan_application.applicant)
        loan_application.save(update_fields=["data", "updated_at"])

    return Response(
        {
            "success": True,
            "reset": reset_result,
            "loan": serialize_legacy_loan_application(loan_application, include_detail=True),
            "uploaded_files": [],
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def register_upload(request):
    loan_id = str(request.data.get("loanID") or request.data.get("loan_id") or "").strip()
    name = str(request.data.get("name") or "").strip()
    file_url = str(request.data.get("file_url") or "").strip()
    if not loan_id:
        return Response({"error": "loanID is required."}, status=status.HTTP_400_BAD_REQUEST)
    if not name or not file_url:
        return Response({"error": "name and file_url are required."}, status=status.HTTP_400_BAD_REQUEST)

    loan_application = get_visible_legacy_loan_application(request.user, loan_id)
    if loan_application is None:
        return Response({"error": "Loan application not found."}, status=status.HTTP_404_NOT_FOUND)

    try:
        file_size_bytes = max(int(request.data.get("file_size_bytes") or 0), 0)
    except (TypeError, ValueError):
        return Response({"error": "file_size_bytes must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

    product = loan_application.product_record.product
    payload = {
        "workspace_id": str(loan_application.workspace_id),
        "product_slug": product.slug,
        "record_id": str(loan_application.product_record_id),
        "title": loan_application.loan_id,
        "name": name,
        "file_url": file_url,
        "file_size_bytes": file_size_bytes,
        "file_format": request.data.get("type") or request.data.get("file_format") or "",
        "storage_provider": "passthrough",
        "source_system": "upload",
    }
    if request.data.get("upload_batch_id"):
        payload["upload_batch_id"] = request.data.get("upload_batch_id")
    if request.data.get("upload_batch_size"):
        payload["upload_batch_size"] = request.data.get("upload_batch_size")

    try:
        uploaded_document = create_uploaded_document(user=request.user, payload=payload)
    except DocumentProcessingError as exc:
        return Response({"error": exc.detail, "detail": exc.detail}, status=exc.status_code)

    return Response(
        {
            "task_id": str(uploaded_document.task_id),
            "file_id": str(uploaded_document.id),
            "upload_batch_id": uploaded_document.upload_batch_id,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def check_status(request, task_id):
    try:
        task = (
            ProcessingTask.objects.select_related("uploaded_document", "uploaded_document__document_type")
            .prefetch_related("uploaded_document__document_type__categories")
            .filter(
                pk=task_id,
                workspace__memberships__user=request.user,
                workspace__memberships__is_active=True,
            )
            .distinct()
            .get()
        )
    except (ProcessingTask.DoesNotExist, ValidationError, ValueError):
        return Response({"error": "Task not found"}, status=status.HTTP_404_NOT_FOUND)
    return Response(_status_payload_for_task(task))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_results(request):
    file_id = request.query_params.get("fileID") or request.query_params.get("file_id")
    uploaded_document = _visible_uploaded_document(request.user, file_id)
    if uploaded_document is None:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(_legacy_uploaded_file(uploaded_document))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def assign_category(request):
    uploaded_document = _visible_uploaded_document(request.user, request.data.get("file_id"))
    if uploaded_document is None:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)

    category = _get_or_create_category(request.data.get("category"))
    document_type = _get_or_create_document_type(
        request.data.get("document_type") or request.data.get("documentType") or _document_type_name(uploaded_document),
        category=category,
    )
    uploaded_document.document_type = document_type
    uploaded_document.save(update_fields=["document_type", "updated_at"])
    return Response(
        {
            "file_id": str(uploaded_document.id),
            "document_type": document_type.name,
            "document_category": _document_categories(uploaded_document),
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def verify_identities(request):
    loan_id = str(request.data.get("loanID") or request.data.get("loan_id") or "").strip()
    identities = request.data.get("identities") or []
    if not loan_id:
        return Response({"error": "loanID is required."}, status=status.HTTP_400_BAD_REQUEST)
    if not isinstance(identities, list):
        return Response({"error": "identities list is required."}, status=status.HTTP_400_BAD_REQUEST)

    loan_application = get_visible_legacy_loan_application(request.user, loan_id)
    if loan_application is None:
        return Response({"error": "Loan application not found."}, status=status.HTTP_404_NOT_FOUND)

    data = dict(loan_application.data or {})
    form_data = data.get("form_data") if isinstance(data.get("form_data"), dict) else {}
    data["identities"] = identities
    all_borrowers = _build_all_borrowers_from_identities(
        data.get("all_borrowers") or [],
        identities,
        form_data,
    )
    data["all_borrowers"] = all_borrowers
    loan_application.data = data
    loan_application.save(update_fields=["data", "updated_at"])
    return Response(
        {
            "message": "Successfully processed identities",
            "identities": identities,
            "all_borrowers": all_borrowers,
            "document_candidates": data.get("document_candidates") or [],
            "changed_identities": [],
            "reprocessing_tasks": [],
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def update_document_status(request):
    uploaded_document = _visible_uploaded_document(request.user, request.data.get("file_id"))
    if uploaded_document is None:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    next_status = str(request.data.get("status") or "").strip().lower()
    if next_status not in {"approved", "rejected", "pending"}:
        return Response({"error": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)
    uploaded_document.validated_status = next_status
    uploaded_document.notes = str(request.data.get("notes") or "").strip()
    uploaded_document.save(update_fields=["validated_status", "notes", "updated_at"])
    return Response(_legacy_uploaded_file(uploaded_document))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def bulk_update_document_status(request):
    file_ids = request.data.get("file_ids") or []
    next_status = str(request.data.get("status") or "").strip().lower()
    if next_status not in {"approved", "rejected", "pending"}:
        return Response({"error": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)
    updated = []
    for file_id in file_ids:
        uploaded_document = _visible_uploaded_document(request.user, file_id)
        if uploaded_document is None:
            continue
        uploaded_document.validated_status = next_status
        uploaded_document.notes = str(request.data.get("notes") or "").strip()
        uploaded_document.save(update_fields=["validated_status", "notes", "updated_at"])
        updated.append(str(uploaded_document.id))
    return Response({"updated_count": len(updated), "updated_file_ids": updated})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def update_raw_data(request):
    uploaded_document = _visible_uploaded_document(request.user, request.data.get("fileID") or request.data.get("file_id"))
    if uploaded_document is None:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    changed_values = request.data.get("changedValues") or {}
    if not isinstance(changed_values, dict):
        return Response({"error": "changedValues must be an object."}, status=status.HTTP_400_BAD_REQUEST)
    uploaded_document.extracted_payload = changed_values
    uploaded_document.save(update_fields=["extracted_payload", "updated_at"])
    if uploaded_document.task_id:
        uploaded_document.task.result_data = changed_values
        uploaded_document.task.save(update_fields=["result_data", "updated_at"])
    dispatch_product_adapter(uploaded_document)
    return Response({"success": True, "taskID": str(uploaded_document.task_id) if uploaded_document.task_id else None})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def delete_file_loan_data(request):
    loan_id = str(request.data.get("loanID") or request.data.get("loan_id") or "").strip()
    file_id = str(request.data.get("fileId") or request.data.get("file_id") or "").strip()
    field = str(request.data.get("field") or "").strip()
    loan_application = get_visible_legacy_loan_application(request.user, loan_id)
    if loan_application is None:
        return Response({"error": "Loan application not found."}, status=status.HTTP_404_NOT_FOUND)
    data = dict(loan_application.data or {})
    extracted_data = data.get("extracted_data") or {}
    file_payload = extracted_data.get(file_id)
    if isinstance(file_payload, dict) and field:
        file_payload.pop(field, None)
        extracted_data[file_id] = file_payload
        data["extracted_data"] = extracted_data
        loan_application.data = data
        loan_application.save(update_fields=["data", "updated_at"])
    return Response({"success": True})


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_file(request, file_id):
    uploaded_document = _visible_uploaded_document(request.user, file_id)
    if uploaded_document is None:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    uploaded_document.delete()
    return Response({"message": "File deleted."})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def bulk_delete_files(request):
    file_ids = request.data.get("file_ids") or []
    deleted_count = 0
    for file_id in file_ids:
        uploaded_document = _visible_uploaded_document(request.user, file_id)
        if uploaded_document is None:
            continue
        uploaded_document.delete()
        deleted_count += 1
    return Response({"deleted_count": deleted_count})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def unsupported_documents(request):
    uploaded_document = _visible_uploaded_document(request.user, request.data.get("file_id"))
    if uploaded_document is None:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    uploaded_document.notes = "Unsupported document review requested."
    uploaded_document.save(update_fields=["notes", "updated_at"])
    return Response({"success": True})
