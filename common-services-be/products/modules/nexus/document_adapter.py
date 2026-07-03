from datetime import date
from decimal import Decimal, InvalidOperation

from django.db import transaction

from .models import NexusPurchaseOrder, NexusPurchaseOrderLineItem


PURCHASE_ORDER_ALIASES = {"purchase order", "po"}


def apply_document_result(uploaded_document, normalized_payload=None):
    product_record = uploaded_document.product_record
    if product_record is None or not hasattr(product_record, "nexus_workflow"):
        return None

    workflow = product_record.nexus_workflow
    payload = normalized_payload or uploaded_document.extracted_payload or {}
    data = dict(workflow.data or {})
    extracted_documents = data.setdefault("documents", {})
    extracted_documents[str(uploaded_document.id)] = {
        "name": uploaded_document.name,
        "status": uploaded_document.status,
        "source_system": uploaded_document.source_system,
        "doc_type": getattr(uploaded_document.document_type, "name", None),
        "result": payload,
    }

    if _is_purchase_order(uploaded_document, payload):
        purchase_order = _upsert_purchase_order(
            uploaded_document=uploaded_document,
            payload=payload,
            workflow=workflow,
        )
        extracted_documents[str(uploaded_document.id)]["purchase_order_id"] = str(purchase_order.id)

    workflow.data = data
    workflow.save(update_fields=["data", "updated_at"])
    return workflow


def _is_purchase_order(uploaded_document, payload):
    doc_type_name = str(getattr(uploaded_document.document_type, "name", "") or "").strip().lower()
    if doc_type_name in PURCHASE_ORDER_ALIASES:
        return True
    return isinstance(payload, dict) and bool(payload.get("po_number"))


def _clean_text(value):
    if value is None:
        return ""
    return str(value).strip()


def _parse_date(value):
    if value in {"", None}:
        return None
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def _parse_decimal(value):
    if value in {"", None}:
        return None
    if isinstance(value, Decimal):
        return value
    if isinstance(value, (int, float)):
        return Decimal(str(value))

    text = str(value).strip()
    if not text:
        return None
    if text.endswith("%"):
        text = text[:-1]
    text = text.replace(",", "")
    try:
        return Decimal(text)
    except (InvalidOperation, ValueError):
        return None


@transaction.atomic
def _upsert_purchase_order(*, uploaded_document, payload, workflow):
    product_record = uploaded_document.product_record
    order_meta = payload.get("order_meta") if isinstance(payload.get("order_meta"), dict) else {}

    defaults = {
        "workspace": uploaded_document.workspace,
        "workflow": workflow,
        "product_record": product_record,
        "normalized_payload": payload,
        "po_number": _clean_text(payload.get("po_number")),
        "po_title": _clean_text(payload.get("po_title")),
        "quote_ref": _clean_text(payload.get("quote_ref")),
        "date_issued": _parse_date(payload.get("date_issued")),
        "company_name": _clean_text(payload.get("company_name")),
        "company_address": _clean_text(payload.get("company_address")),
        "company_phone": _clean_text(payload.get("company_phone")),
        "company_website": _clean_text(payload.get("company_website")),
        "company_ein": _clean_text(payload.get("company_ein")),
        "vendor_name": _clean_text(payload.get("vendor_name")),
        "vendor_id": _clean_text(payload.get("vendor_id")),
        "vendor_address": _clean_text(payload.get("vendor_address")),
        "vendor_phone": _clean_text(payload.get("vendor_phone")),
        "vendor_email": _clean_text(payload.get("vendor_email")),
        "ship_to_name": _clean_text(payload.get("ship_to_name")),
        "ship_to_address": _clean_text(payload.get("ship_to_address")),
        "ship_to_attention": _clean_text(payload.get("ship_to_attention")),
        "bill_to_name": _clean_text(payload.get("bill_to_name")),
        "bill_to_department": _clean_text(payload.get("bill_to_department")),
        "bill_to_address": _clean_text(payload.get("bill_to_address")),
        "buyer_name": _clean_text(order_meta.get("buyer_name")),
        "requisitioner_name": _clean_text(order_meta.get("requisitioner_name")),
        "payment_terms": _clean_text(order_meta.get("payment_terms")),
        "incoterms": _clean_text(order_meta.get("incoterms")),
        "required_delivery_date": _parse_date(order_meta.get("required_delivery_date")),
        "currency": _clean_text(order_meta.get("currency")),
        "subtotal": _parse_decimal(payload.get("subtotal")),
        "freight_amount": _parse_decimal(payload.get("freight_amount")),
        "tax_rate": _parse_decimal(payload.get("tax_rate")),
        "tax_amount": _parse_decimal(payload.get("tax_amount")),
        "total_amount": _parse_decimal(payload.get("total_amount")),
        "total_currency": _clean_text(payload.get("total_currency")),
        "special_instructions": _clean_text(payload.get("special_instructions")),
        "authorized_by": _clean_text(payload.get("authorized_by")),
        "authorization_date": _parse_date(payload.get("authorization_date")),
        "authorized_by_title": _clean_text(payload.get("authorized_by_title")),
    }
    purchase_order, _created = NexusPurchaseOrder.objects.update_or_create(
        uploaded_document=uploaded_document,
        defaults=defaults,
    )

    purchase_order.line_items.all().delete()
    line_items = []
    for position, item in enumerate(payload.get("line_items") or [], start=1):
        if not isinstance(item, dict):
            continue
        line_items.append(
            NexusPurchaseOrderLineItem(
                purchase_order=purchase_order,
                position=position,
                line_number=item.get("line_number"),
                part_number=_clean_text(item.get("part_number")),
                description=_clean_text(item.get("description")),
                quantity=_parse_decimal(item.get("quantity")),
                uom=_clean_text(item.get("uom")),
                unit_price=_parse_decimal(item.get("unit_price")),
                extended_amount=_parse_decimal(item.get("extended_amount")),
            )
        )
    if line_items:
        NexusPurchaseOrderLineItem.objects.bulk_create(line_items)

    metadata = dict(product_record.metadata or {})
    metadata["last_document_id"] = str(uploaded_document.id)
    metadata["last_purchase_order_id"] = str(purchase_order.id)
    if purchase_order.po_number:
        metadata["last_purchase_order_number"] = purchase_order.po_number
        product_record.external_ref = purchase_order.po_number
    product_record.metadata = metadata
    product_record.save(update_fields=["external_ref", "metadata", "updated_at"])

    return purchase_order
