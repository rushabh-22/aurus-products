from datetime import date
from decimal import Decimal, InvalidOperation

from django.db import migrations


PURCHASE_ORDER_ALIASES = {"purchase order", "po"}


def _clean_text(value):
    if value is None:
        return ""
    return str(value).strip()


def _parse_date(value):
    if value in {"", None}:
        return None
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value).strip())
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


def _is_purchase_order(uploaded_document):
    doc_type_name = _clean_text(getattr(uploaded_document.document_type, "name", "")).lower()
    if doc_type_name in PURCHASE_ORDER_ALIASES:
        return True
    payload = uploaded_document.extracted_payload or {}
    return isinstance(payload, dict) and bool(payload.get("po_number"))


def backfill_nexus_purchase_orders(apps, schema_editor):
    UploadedDocument = apps.get_model("documents", "UploadedDocument")
    NexusWorkflow = apps.get_model("nexus_product", "NexusWorkflow")
    NexusPurchaseOrder = apps.get_model("nexus_product", "NexusPurchaseOrder")
    NexusPurchaseOrderLineItem = apps.get_model("nexus_product", "NexusPurchaseOrderLineItem")

    uploads = (
        UploadedDocument.objects.select_related("product_record__product", "document_type")
        .filter(status="completed", product_record__product__slug="nexus")
        .exclude(extracted_payload__isnull=True)
    )

    for uploaded_document in uploads.iterator():
        if not _is_purchase_order(uploaded_document):
            continue

        payload = uploaded_document.extracted_payload or {}
        if not isinstance(payload, dict):
            continue

        product_record = uploaded_document.product_record
        if product_record is None:
            continue

        workflow = NexusWorkflow.objects.filter(product_record=product_record).first()
        if workflow is None:
            continue

        order_meta = payload.get("order_meta") if isinstance(payload.get("order_meta"), dict) else {}
        defaults = {
            "workspace_id": uploaded_document.workspace_id,
            "workflow_id": workflow.id,
            "product_record_id": product_record.id,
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
            uploaded_document_id=uploaded_document.id,
            defaults=defaults,
        )

        NexusPurchaseOrderLineItem.objects.filter(purchase_order_id=purchase_order.id).delete()
        line_items = payload.get("line_items") or []
        for position, item in enumerate(line_items, start=1):
            if not isinstance(item, dict):
                continue
            NexusPurchaseOrderLineItem.objects.create(
                purchase_order_id=purchase_order.id,
                position=position,
                line_number=item.get("line_number"),
                part_number=_clean_text(item.get("part_number")),
                description=_clean_text(item.get("description")),
                quantity=_parse_decimal(item.get("quantity")),
                uom=_clean_text(item.get("uom")),
                unit_price=_parse_decimal(item.get("unit_price")),
                extended_amount=_parse_decimal(item.get("extended_amount")),
            )

        if purchase_order.po_number:
            metadata = dict(product_record.metadata or {})
            metadata["last_document_id"] = str(uploaded_document.id)
            metadata["last_purchase_order_id"] = str(purchase_order.id)
            metadata["last_purchase_order_number"] = purchase_order.po_number
            product_record.external_ref = purchase_order.po_number
            product_record.metadata = metadata
            product_record.save(update_fields=["external_ref", "metadata", "updated_at"])


class Migration(migrations.Migration):

    dependencies = [
        ("nexus_product", "0002_add_purchase_order_models"),
    ]

    operations = [
        migrations.RunPython(backfill_nexus_purchase_orders, migrations.RunPython.noop),
    ]
