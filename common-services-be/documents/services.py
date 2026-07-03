import logging
import uuid

import httpx
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .constants import SOURCE_UPLOAD
from .models import DocumentBatch, DocumentType, ProcessingTask, UploadedDocument
from .storage_service import (
    DocumentStorageError,
    build_product_storage_path,
    store_document_source,
)
from notifications.services import emit_notification_event
from products.models import ProductRecord
from products.registry import get_document_adapter, get_ingestion_record_hook
from products.services import ProductAccessError, resolve_workspace_product_access


logger = logging.getLogger("dokrunch_platform")

PURCHASE_ORDER_AZURE_MODEL_ID = "purchase-order"
PURCHASE_ORDER_AZURE_MODEL_LABEL = "Purchase Order"
INVOICE_AZURE_MODEL_ID = "invoice-nexus"
INVOICE_AZURE_MODEL_LABEL = "Invoice"
GOODS_RECEIPT_AZURE_MODEL_ID = "goods-receipt-model"
GOODS_RECEIPT_AZURE_MODEL_LABEL = "Goods Receipt Note"
BILL_OF_LADING_AZURE_MODEL_ID = "BillofLading"
BILL_OF_LADING_AZURE_MODEL_LABEL = "Bill of Lading"
DOCUMENT_TYPE_MODEL_ALIASES = {
    "invoice": (INVOICE_AZURE_MODEL_ID, INVOICE_AZURE_MODEL_LABEL),
    "invoices": (INVOICE_AZURE_MODEL_ID, INVOICE_AZURE_MODEL_LABEL),
    "inv": (INVOICE_AZURE_MODEL_ID, INVOICE_AZURE_MODEL_LABEL),
    "purchase order": (PURCHASE_ORDER_AZURE_MODEL_ID, PURCHASE_ORDER_AZURE_MODEL_LABEL),
    "po": (PURCHASE_ORDER_AZURE_MODEL_ID, PURCHASE_ORDER_AZURE_MODEL_LABEL),
    "goods receipt note": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "goods receipt notes": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "goods receipt": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "goods received note": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "goods received notes": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "goods received": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "grn": (GOODS_RECEIPT_AZURE_MODEL_ID, GOODS_RECEIPT_AZURE_MODEL_LABEL),
    "bill of lading": (BILL_OF_LADING_AZURE_MODEL_ID, BILL_OF_LADING_AZURE_MODEL_LABEL),
    "bill of ladings": (BILL_OF_LADING_AZURE_MODEL_ID, BILL_OF_LADING_AZURE_MODEL_LABEL),
    "billoflading": (BILL_OF_LADING_AZURE_MODEL_ID, BILL_OF_LADING_AZURE_MODEL_LABEL),
    "bill oflading": (BILL_OF_LADING_AZURE_MODEL_ID, BILL_OF_LADING_AZURE_MODEL_LABEL),
    "bol": (BILL_OF_LADING_AZURE_MODEL_ID, BILL_OF_LADING_AZURE_MODEL_LABEL),
}
MODEL_ID_DOCUMENT_LABEL_ALIASES = {
    INVOICE_AZURE_MODEL_ID: INVOICE_AZURE_MODEL_LABEL,
    "prebuilt-invoice": INVOICE_AZURE_MODEL_LABEL,
    PURCHASE_ORDER_AZURE_MODEL_ID: PURCHASE_ORDER_AZURE_MODEL_LABEL,
    GOODS_RECEIPT_AZURE_MODEL_ID: GOODS_RECEIPT_AZURE_MODEL_LABEL,
    BILL_OF_LADING_AZURE_MODEL_ID: BILL_OF_LADING_AZURE_MODEL_LABEL,
    "bill_of_lading": BILL_OF_LADING_AZURE_MODEL_LABEL,
    "bill-of-lading": BILL_OF_LADING_AZURE_MODEL_LABEL,
    "billoflading": BILL_OF_LADING_AZURE_MODEL_LABEL,
}
DEFAULT_PRODUCT_DOCUMENT_TYPES = {}

DEFAULT_ANALYSIS_MODELS = (
    ("invoice-nexus", "Invoice", "Custom Nexus invoice extraction.", "custom"),
    ("purchase-order", "Purchase Order", "Custom purchase order extraction.", "custom"),
    ("goods-receipt-model", "Goods Receipt Note", "Custom goods receipt note extraction.", "custom"),
    ("BillofLading", "Bill of Lading", "Custom bill of lading extraction.", "custom"),
    ("prebuilt-document", "General Document", "General key-value extraction for mixed business documents."),
    ("prebuilt-layout", "Layout", "Layout extraction for text, tables, and selection marks."),
    ("prebuilt-read", "Read", "OCR-focused text extraction."),
    ("prebuilt-invoice", "Invoice", "Invoice field extraction."),
    ("prebuilt-receipt", "Receipt", "Receipt field extraction."),
    ("prebuilt-contract", "Contract", "Contract field extraction."),
    ("prebuilt-idDocument", "ID Document", "Identity document extraction."),
    ("prebuilt-check.us", "Bank Check", "US bank check extraction."),
    ("prebuilt-bankStatement.us", "Bank Statement", "US bank statement extraction."),
    ("prebuilt-payStub.us", "Paystub", "US paystub extraction."),
    ("prebuilt-tax.us.w2", "US Tax Form W-2", "US W-2 extraction."),
    ("prebuilt-tax.us.w4", "US Tax Form W-4", "US W-4 extraction."),
    ("prebuilt-tax.us.1040", "US Tax Form 1040", "US 1040 extraction."),
    ("prebuilt-mortgage.us.1003", "US Mortgage 1003", "US mortgage 1003 extraction."),
    ("prebuilt-mortgage.us.1004", "US Mortgage 1004", "US mortgage 1004 extraction."),
    ("prebuilt-mortgage.us.1005", "US Mortgage 1005", "US mortgage 1005 extraction."),
    ("prebuilt-mortgage.us.1008", "US Mortgage 1008", "US mortgage 1008 extraction."),
    ("prebuilt-mortgage.us.closingDisclosure", "US Closing Disclosure", "US closing disclosure extraction."),
    ("prebuilt-healthInsuranceCard.us", "Health Insurance Card", "US health insurance card extraction."),
    ("prebuilt-marriageCertificate.us", "Marriage Certificate", "US marriage certificate extraction."),
    ("prebuilt-creditCard", "Credit Card", "Credit card extraction."),
)


class DocumentProcessingError(Exception):
    def __init__(self, detail, *, status_code=400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _remote_documents_base_url():
    return str(settings.FASTAPI_SERVICE_URL or "").rstrip("/")


def _remote_model_catalog_url():
    base_url = _remote_documents_base_url()
    if not base_url:
        return ""
    return f"{base_url}/"


def _remote_process_url():
    base_url = _remote_documents_base_url()
    if not base_url:
        return ""
    return f"{base_url}/process"


def _normalize_document_type_label(value):
    normalized = " ".join(str(value or "").strip().lower().replace("-", " ").replace("_", " ").split())
    return normalized


def _resolve_document_type_model_alias(document_type=""):
    return DOCUMENT_TYPE_MODEL_ALIASES.get(_normalize_document_type_label(document_type))


def _resolve_model_label_alias(model_id=""):
    return MODEL_ID_DOCUMENT_LABEL_ALIASES.get(str(model_id or "").strip(), "")


def _canonicalize_document_type_label(value):
    resolved = _resolve_document_type_model_alias(value)
    if resolved:
        return resolved[1]
    return str(value or "").strip()


def _extract_model_id_from_raw_result(raw_result_data=None):
    if not isinstance(raw_result_data, dict):
        return ""

    analyze_result = raw_result_data.get("analyzeResult")
    if isinstance(analyze_result, dict):
        return str(analyze_result.get("modelId") or analyze_result.get("model_id") or "").strip()

    return ""


def _resolve_requested_azure_model(*, document_type="", azure_model_id="", azure_model_label=""):
    resolved_model_id = str(azure_model_id or "").strip()
    resolved_model_label = str(azure_model_label or "").strip()

    if resolved_model_id:
        return resolved_model_id, resolved_model_label or _resolve_model_label_alias(resolved_model_id)

    alias_match = _resolve_document_type_model_alias(document_type)
    if alias_match:
        model_id, model_label = alias_match
        return model_id, resolved_model_label or model_label

    return "", resolved_model_label


def _resolve_effective_document_type(*, product_slug="", requested_document_type=""):
    resolved_document_type = str(requested_document_type or "").strip()
    if resolved_document_type:
        return resolved_document_type

    normalized_product_slug = str(product_slug or "").strip().lower()
    return DEFAULT_PRODUCT_DOCUMENT_TYPES.get(normalized_product_slug, "")


def _summarize_validation_errors(validation_errors):
    if not validation_errors:
        return ""

    messages = []
    for item in validation_errors[:5]:
        if isinstance(item, dict):
            text = item.get("data") or item.get("message") or item.get("type") or ""
        else:
            text = str(item or "").strip()
        normalized = str(text or "").strip()
        if normalized:
            messages.append(normalized)

    if not messages:
        return ""

    if len(validation_errors) > len(messages):
        messages.append(f"{len(validation_errors) - len(messages)} more validation issue(s)")
    return "\n".join(messages)


def resolve_document_storage(*, workspace, product, product_record, payload):
    source_url = payload["file_url"]
    source_file_url_override = str(payload.get("source_file_url") or "").strip()
    storage_path = (
        payload.get("storage_path")
        or build_product_storage_path(
            workspace=workspace,
            product=product,
            product_record=product_record,
        )
    )
    try:
        stored_document = store_document_source(
            source_url=source_url,
            file_name=payload["name"],
            storage_provider=payload.get("storage_provider") or "auto",
            storage_path=storage_path,
        )
        if source_file_url_override:
            return stored_document.__class__(
                source_file_url=source_file_url_override,
                file_url=stored_document.file_url,
                storage_provider=stored_document.storage_provider,
                storage_key=stored_document.storage_key,
                storage_metadata=stored_document.storage_metadata,
            )
        return stored_document
    except DocumentStorageError as exc:
        raise DocumentProcessingError(str(exc), status_code=400) from exc


def as_bool(value):
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _default_analysis_model_catalog():
    payload = []
    for entry in DEFAULT_ANALYSIS_MODELS:
        model_id, display_name, description, *rest = entry
        model_type = str(rest[0] if rest else ("prebuilt" if model_id.startswith("prebuilt-") else "custom")).strip()
        is_custom = model_type == "custom"
        payload.append(
            {
                "model_id": model_id,
                "display_name": display_name,
                "description": description,
                "model_type": model_type,
                "source": "fallback",
                "created_on": None,
                "expires_on": None,
                "tags": {},
                "is_custom": is_custom,
                "is_prebuilt": not is_custom,
            }
        )
    return payload


def fetch_remote_analysis_models():
    fallback_models = {item["model_id"]: item for item in _default_analysis_model_catalog()}
    models_url = _remote_model_catalog_url()
    if not models_url:
        return list(fallback_models.values())

    headers = {"Content-Type": "application/json"}
    if settings.FASTAPI_AUTH_TOKEN:
        headers["Authorization"] = f"Bearer {settings.FASTAPI_AUTH_TOKEN}"

    try:
        with httpx.Client(timeout=30.0) as client:
            response = client.get(models_url, headers=headers)
            response.raise_for_status()
            payload = response.json()
    except Exception:
        logger.exception("Unable to load analysis models from %s", models_url)
        return list(fallback_models.values())

    if not isinstance(payload, list):
        return list(fallback_models.values())

    for item in payload:
        if not isinstance(item, dict):
            continue
        model_id = str(item.get("model_id") or "").strip()
        if not model_id:
            continue
        model_type = str(item.get("model_type") or "").strip() or ("prebuilt" if model_id.startswith("prebuilt-") else "custom")
        fallback_item = fallback_models.get(model_id, {})
        fallback_models[model_id] = {
            "model_id": model_id,
            "display_name": str(item.get("display_name") or item.get("description") or fallback_item.get("display_name") or model_id).strip(),
            "description": item.get("description") or fallback_item.get("description") or "",
            "model_type": model_type,
            "source": str(item.get("source") or fallback_item.get("source") or "azure").strip(),
            "created_on": item.get("created_on"),
            "expires_on": item.get("expires_on"),
            "tags": item.get("tags") or fallback_item.get("tags") or {},
            "is_custom": bool(item.get("is_custom")) if "is_custom" in item else model_type == "custom",
            "is_prebuilt": bool(item.get("is_prebuilt")) if "is_prebuilt" in item else model_type == "prebuilt",
        }

    return sorted(
        fallback_models.values(),
        key=lambda item: (
            0 if item.get("model_type") == "custom" else 1,
            str(item.get("display_name") or item.get("model_id") or "").lower(),
        ),
    )


def create_remote_task(request_payload):
    process_url = _remote_process_url()
    if not process_url:
        return {}

    headers = {"Content-Type": "application/json"}
    if settings.FASTAPI_AUTH_TOKEN:
        headers["Authorization"] = f"Bearer {settings.FASTAPI_AUTH_TOKEN}"

    with httpx.Client(timeout=30.0) as client:
        response = client.post(
            process_url,
            json=request_payload,
            headers=headers,
        )
        response.raise_for_status()
        return response.json()


def dispatch_product_adapter(uploaded_document):
    product_record = uploaded_document.product_record
    if product_record is None:
        return None

    try:
        adapter = get_document_adapter(product_record.product.slug)
    except Exception:
        logger.exception("Unable to load document adapter for product %s", product_record.product.slug)
        return None

    try:
        return adapter(uploaded_document, uploaded_document.extracted_payload or {})
    except Exception:
        logger.exception("Document adapter failed for upload %s", uploaded_document.id)
        return None


def resolve_document_batch(*, workspace, product, user, payload):
    batch_id = str(payload.get("upload_batch_id") or uuid.uuid4().hex).strip()[:64]
    if not batch_id:
        batch_id = uuid.uuid4().hex
    try:
        requested_total = int(payload.get("upload_batch_size") or 1)
    except (TypeError, ValueError):
        requested_total = 1
    requested_total = max(requested_total, 1)

    batch, created = DocumentBatch.objects.get_or_create(
        id=batch_id,
        defaults={
            "workspace": workspace,
            "product": product,
            "created_by": user,
            "source_system": payload.get("source_system") or SOURCE_UPLOAD,
            "requested_total": requested_total,
            "metadata": dict(payload.get("batch_metadata") or {}),
        },
    )
    if not created:
        if batch.workspace_id != workspace.id or batch.product_id != product.id:
            raise DocumentProcessingError("Upload batch belongs to a different workspace or product.", status_code=400)
        next_fields = []
        if requested_total > batch.requested_total:
            batch.requested_total = requested_total
            next_fields.append("requested_total")
        source_system = payload.get("source_system") or SOURCE_UPLOAD
        if source_system and batch.source_system != source_system:
            batch.source_system = source_system
            next_fields.append("source_system")
        merged_metadata = dict(batch.metadata or {})
        merged_metadata.update(payload.get("batch_metadata") or {})
        if merged_metadata != (batch.metadata or {}):
            batch.metadata = merged_metadata
            next_fields.append("metadata")
        if next_fields:
            next_fields.append("updated_at")
            batch.save(update_fields=next_fields)
    return batch


def resolve_product_record(*, user, product_access, payload, batch=None):
    record_id = payload.get("record_id")
    if record_id:
        product_record = ProductRecord.objects.filter(
            id=record_id,
            workspace=product_access.workspace,
            product=product_access.product,
        ).first()
        if product_record is None:
            raise DocumentProcessingError("Product record not found.", status_code=404)
        return product_record

    if batch is not None and batch.product_record_id:
        return batch.product_record

    title = str(payload.get("title") or "").strip() or payload.get("name") or "Document Intake"
    ingestion_hook = get_ingestion_record_hook(product_access.product.slug)
    if ingestion_hook is not None:
        product_record = ingestion_hook(
            workspace=product_access.workspace,
            product=product_access.product,
            user=user,
            title=title,
            external_ref=payload.get("external_ref") or "",
        )
    else:
        product_record = ProductRecord.objects.create(
            workspace=product_access.workspace,
            product=product_access.product,
            external_ref=payload.get("external_ref") or "",
            title=title,
            created_by=user,
        )

    if batch is not None and batch.product_record_id != product_record.id:
        batch.product_record = product_record
        batch.save(update_fields=["product_record", "updated_at"])
    return product_record


def mark_batch_progress(batch):
    if batch is None:
        return
    if not batch.documents.exclude(status__in={"completed", "error", "quarantined"}).exists():
        batch.completed_at = timezone.now()
        batch.save(update_fields=["completed_at", "updated_at"])


def finalize_processing_task(
    task,
    *,
    status_value,
    doc_type="",
    model_id="",
    extracted_data=None,
    raw_result_data=None,
    validated_status="",
    validation_errors=None,
    processing_time=None,
    error_message="",
    remote_status="",
):
    extracted_data = extracted_data or {}
    validation_errors = validation_errors or []
    resolved_model_id = str(model_id or "").strip() or _extract_model_id_from_raw_result(raw_result_data)
    resolved_doc_type = str(doc_type or "").strip() or _resolve_model_label_alias(resolved_model_id)
    canonical_doc_type = _canonicalize_document_type_label(resolved_doc_type)
    request_payload = dict(task.request_payload or {})
    request_payload_changed = False
    if resolved_model_id and request_payload.get("azure_model_id") != resolved_model_id:
        request_payload["azure_model_id"] = resolved_model_id
        request_payload_changed = True
    if canonical_doc_type and not str(request_payload.get("azure_model_label") or "").strip():
        request_payload["azure_model_label"] = canonical_doc_type
        request_payload_changed = True
    if (
        task.completed_at
        and task.status == status_value
        and (task.result_data or {}) == extracted_data
        and (task.raw_result_data or None) == (raw_result_data or None)
        and (not request_payload_changed or (task.request_payload or {}) == request_payload)
    ):
        return task

    task.status = status_value or "completed"
    task.detected_document_type = canonical_doc_type or task.detected_document_type
    if request_payload_changed:
        task.request_payload = request_payload
    task.result_data = extracted_data
    task.raw_result_data = raw_result_data
    task.processing_time = processing_time
    task.error_message = error_message or ""
    task.remote_status = remote_status or task.remote_status or task.status
    if task.status in {"completed", "failed", "quarantined"}:
        task.completed_at = timezone.now()
    task.save(
        update_fields=[
            "status",
            "detected_document_type",
            "request_payload",
            "result_data",
            "raw_result_data",
            "processing_time",
            "error_message",
            "remote_status",
            "completed_at",
            "updated_at",
        ]
    )

    uploaded_document = getattr(task, "uploaded_document", None)
    if uploaded_document is not None:
        if task.status == "completed":
            uploaded_document.status = "completed"
        elif task.status == "quarantined":
            uploaded_document.status = "quarantined"
        else:
            uploaded_document.status = "error"
        uploaded_document.extracted_payload = task.result_data
        uploaded_document.raw_extracted_payload = task.raw_result_data
        if task.detected_document_type:
            detected_label = _canonicalize_document_type_label(task.detected_document_type)
            resolved_document_model_id = resolved_model_id
            model_alias = _resolve_document_type_model_alias(detected_label) or _resolve_document_type_model_alias(
                task.detected_document_type
            )
            if not resolved_document_model_id and model_alias:
                resolved_document_model_id = model_alias[0]
            document_type = DocumentType.objects.filter(name__iexact=detected_label).first()
            if document_type is None:
                defaults = {"model": resolved_document_model_id} if resolved_document_model_id else {}
                document_type, _ = DocumentType.objects.get_or_create(name=detected_label, defaults=defaults)
            elif resolved_document_model_id and not document_type.model:
                document_type.model = resolved_document_model_id
                document_type.save(update_fields=["model"])
            uploaded_document.document_type = document_type
        if validated_status in {"pending", "approved", "rejected"}:
            uploaded_document.validated_status = validated_status
        if validation_errors:
            uploaded_document.notes = _summarize_validation_errors(validation_errors)
        elif validated_status == "approved":
            uploaded_document.notes = ""
        uploaded_document.save(
            update_fields=[
                "status",
                "extracted_payload",
                "raw_extracted_payload",
                "document_type",
                "validated_status",
                "notes",
                "updated_at",
            ]
        )
        mark_batch_progress(uploaded_document.batch)
        if uploaded_document.status == "completed":
            dispatch_product_adapter(uploaded_document)
            if uploaded_document.uploaded_by_id:
                emit_notification_event(
                    workspace=uploaded_document.workspace,
                    recipient=uploaded_document.uploaded_by,
                    code="document_processing_completed",
                    product=task.product,
                    context={
                        "document_name": uploaded_document.name,
                        "product_name": task.product.name,
                        "task_id": str(task.id),
                    },
                )

    return task


def create_uploaded_document(*, user, payload):
    try:
        product_access = resolve_workspace_product_access(
            user=user,
            workspace_id=payload.get("workspace_id"),
            product_slug=payload.get("product_slug"),
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        raise DocumentProcessingError(exc.detail, status_code=exc.status_code) from exc

    batch = resolve_document_batch(
        workspace=product_access.workspace,
        product=product_access.product,
        user=user,
        payload=payload,
    )
    product_record = resolve_product_record(
        user=user,
        product_access=product_access,
        payload=payload,
        batch=batch,
    )

    stored_document = resolve_document_storage(
        workspace=product_access.workspace,
        product=product_access.product,
        product_record=product_record,
        payload=payload,
    )
    requested_document_type = _resolve_effective_document_type(
        product_slug=product_access.product.slug,
        requested_document_type=payload.get("document_type") or "",
    )
    resolved_azure_model_id, resolved_azure_model_label = _resolve_requested_azure_model(
        document_type=requested_document_type,
        azure_model_id=payload.get("azure_model_id") or "",
        azure_model_label=payload.get("azure_model_label") or "",
    )

    task = ProcessingTask.objects.create(
        workspace=product_access.workspace,
        product=product_access.product,
        product_record=product_record,
        created_by=user,
        idempotency_key=payload.get("idempotency_key") or uuid.uuid4().hex,
        callback_token=payload.get("callback_token") or uuid.uuid4().hex,
        request_payload={
            "workspace_id": str(product_access.workspace.id),
            "product_slug": product_access.product.slug,
            "record_id": str(product_record.id),
            "batch_id": batch.id,
            "name": payload["name"],
            "source_file_url": stored_document.source_file_url,
            "file_url": stored_document.file_url,
            "storage_provider": stored_document.storage_provider,
            "storage_key": stored_document.storage_key,
            "storage_metadata": stored_document.storage_metadata,
            "source_system": payload.get("source_system") or SOURCE_UPLOAD,
            "source_metadata": payload.get("source_metadata") or {},
            "document_type": requested_document_type,
            "azure_model_id": resolved_azure_model_id,
            "azure_model_label": resolved_azure_model_label,
            "document_name": payload["name"],
            "file_format": payload.get("file_format") or "",
        },
        file_url=stored_document.file_url,
        requested_document_type=requested_document_type,
    )
    skip_remote_processing = as_bool(payload.get("skip_remote_processing"))
    if skip_remote_processing:
        task.status = "pending"
        task.save(update_fields=["status", "updated_at"])
    else:
        try:
            remote_result = create_remote_task(
                {
                    "file_url": stored_document.file_url,
                    "user_id": user.id,
                    "async_processing": payload.get("async_processing", True),
                    "document_type": requested_document_type,
                    "model_id": resolved_azure_model_id or None,
                    "file_format": payload.get("file_format"),
                    "options": {
                        "workspace_id": str(product_access.workspace.id),
                        "product_slug": product_access.product.slug,
                        "platform_task_id": str(task.id),
                        "batch_id": batch.id,
                        "product_record_id": str(product_record.id),
                        "source_file_url": stored_document.source_file_url,
                        "source_system": payload.get("source_system") or SOURCE_UPLOAD,
                        "source_metadata": payload.get("source_metadata") or {},
                        "storage_provider": stored_document.storage_provider,
                        "storage_key": stored_document.storage_key,
                        "document_name": payload["name"],
                        "azure_model_id": resolved_azure_model_id,
                        "azure_model_label": resolved_azure_model_label,
                        "callback_token": task.callback_token,
                        "callback_url": payload.get("callback_url") or "",
                    },
                }
            )
            task.remote_task_id = str(remote_result.get("task_id") or "")
            task.status = remote_result.get("status") or task.status
            task.remote_status = remote_result.get("status") or task.remote_status
            task.save(update_fields=["remote_task_id", "status", "remote_status", "updated_at"])
        except Exception as exc:
            task.status = "failed"
            task.remote_status = "failed"
            task.error_message = str(exc)
            task.completed_at = timezone.now()
            task.save(update_fields=["status", "remote_status", "error_message", "completed_at", "updated_at"])

    uploaded_document = UploadedDocument.objects.create(
        workspace=product_access.workspace,
        product_record=product_record,
        batch=batch,
        uploaded_by=user,
        task=task,
        name=payload["name"],
        source_file_url=stored_document.source_file_url,
        file_url=stored_document.file_url,
        file_size_bytes=payload.get("file_size_bytes") or 0,
        storage_provider=stored_document.storage_provider,
        storage_key=stored_document.storage_key,
        storage_metadata=stored_document.storage_metadata,
        source_system=payload.get("source_system") or SOURCE_UPLOAD,
        external_source_id=payload.get("external_source_id") or "",
        source_metadata=payload.get("source_metadata") or {},
        status="error" if task.status == "failed" else task.status,
        upload_batch_id=batch.id,
        upload_batch_size=batch.requested_total,
    )
    mark_batch_progress(batch)
    return uploaded_document


def _cleanup_nexus_reset_state(*, product_record_ids, deleted_document_ids):
    if not product_record_ids:
        return

    from products.modules.nexus.models import NexusPurchaseOrder, NexusWorkflow

    deleted_document_ids = {str(document_id) for document_id in deleted_document_ids}
    workflows = NexusWorkflow.objects.filter(product_record_id__in=product_record_ids)
    for workflow in workflows:
        data = dict(workflow.data or {})
        extracted_documents = data.get("documents")
        if not isinstance(extracted_documents, dict):
            continue

        filtered_documents = {
            key: value
            for key, value in extracted_documents.items()
            if str(key) not in deleted_document_ids
        }
        if filtered_documents == extracted_documents:
            continue

        if filtered_documents:
            data["documents"] = filtered_documents
        else:
            data.pop("documents", None)
        workflow.data = data
        workflow.save(update_fields=["data", "updated_at"])

    product_records = ProductRecord.objects.filter(id__in=product_record_ids)
    for product_record in product_records:
        metadata = dict(product_record.metadata or {})
        existing_last_purchase_order_number = str(metadata.get("last_purchase_order_number") or "").strip()
        latest_document = (
            UploadedDocument.objects.filter(product_record=product_record)
            .order_by("-updated_at", "-created_at")
            .first()
        )
        latest_purchase_order = (
            NexusPurchaseOrder.objects.filter(product_record=product_record)
            .order_by("-updated_at", "-created_at")
            .first()
        )

        if latest_document is not None:
            metadata["last_document_id"] = str(latest_document.id)
        else:
            metadata.pop("last_document_id", None)

        next_external_ref = product_record.external_ref
        if latest_purchase_order is not None:
            metadata["last_purchase_order_id"] = str(latest_purchase_order.id)
            if latest_purchase_order.po_number:
                metadata["last_purchase_order_number"] = latest_purchase_order.po_number
                next_external_ref = latest_purchase_order.po_number
            else:
                metadata.pop("last_purchase_order_number", None)
        else:
            metadata.pop("last_purchase_order_id", None)
            metadata.pop("last_purchase_order_number", None)
            if existing_last_purchase_order_number and product_record.external_ref == existing_last_purchase_order_number:
                next_external_ref = ""

        update_fields = []
        if metadata != (product_record.metadata or {}):
            product_record.metadata = metadata
            update_fields.append("metadata")
        if next_external_ref != product_record.external_ref:
            product_record.external_ref = next_external_ref
            update_fields.append("external_ref")
        if update_fields:
            update_fields.append("updated_at")
            product_record.save(update_fields=update_fields)


@transaction.atomic
def reset_uploaded_documents(*, queryset, product_slug=""):
    documents = list(queryset.select_related("task", "product_record", "batch"))
    if not documents:
        return {
            "deleted_documents": 0,
            "deleted_tasks": 0,
            "deleted_batches": 0,
            "deleted_document_ids": [],
        }

    document_ids = [document.id for document in documents]
    task_ids = [document.task_id for document in documents if document.task_id]
    batch_ids = list({document.batch_id for document in documents if document.batch_id})
    product_record_ids = list({document.product_record_id for document in documents if document.product_record_id})

    UploadedDocument.objects.filter(id__in=document_ids).delete()
    if task_ids:
        ProcessingTask.objects.filter(id__in=task_ids).delete()

    deleted_batches = 0
    if batch_ids:
        empty_batches = [
            batch.id
            for batch in DocumentBatch.objects.filter(id__in=batch_ids)
            if not batch.documents.exists()
        ]
        if empty_batches:
            deleted_batches, _ = DocumentBatch.objects.filter(id__in=empty_batches).delete()

    if product_slug == "nexus":
        _cleanup_nexus_reset_state(
            product_record_ids=product_record_ids,
            deleted_document_ids=document_ids,
        )

    return {
        "deleted_documents": len(document_ids),
        "deleted_tasks": len(task_ids),
        "deleted_batches": deleted_batches,
        "deleted_document_ids": document_ids,
    }


def validate_callback_token(task, callback_token):
    if not callback_token or callback_token != task.callback_token:
        raise DocumentProcessingError("Invalid callback token.", status_code=403)


def finalize_task_from_payload(task, payload):
    return finalize_processing_task(
        task,
        status_value=payload.get("status") or "completed",
        doc_type=payload.get("doc_type") or "",
        model_id=payload.get("model_id") or "",
        extracted_data=payload.get("validated_data")
        if "validated_data" in payload
        else (payload.get("extracted_data") or {}),
        raw_result_data=payload.get("raw_result_data"),
        validated_status=payload.get("validated_status") or "",
        validation_errors=payload.get("validation_errors") or [],
        processing_time=payload.get("processing_time"),
        error_message=payload.get("error_message") or "",
        remote_status=payload.get("remote_status") or payload.get("status") or "",
    )
