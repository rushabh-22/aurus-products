import re
from decimal import Decimal, InvalidOperation


ZERO = Decimal("0")
EPSILON = Decimal("0.0001")

DOCUMENT_KIND_ALIASES = {
    "purchase order": "purchase_order",
    "po": "purchase_order",
    "invoice": "invoice",
    "goods receipt note": "goods_receipt_note",
    "goods receipt": "goods_receipt_note",
    "goods received note": "goods_receipt_note",
    "goods received": "goods_receipt_note",
    "grn": "goods_receipt_note",
    "bill of lading": "bill_of_lading",
    "bol": "bill_of_lading",
    "proof of delivery": "proof_of_delivery",
    "pod": "proof_of_delivery",
}


def build_reconciliation_groups(documents):
    groups = {}

    for uploaded_document in documents:
        payload = _get_document_payload(uploaded_document)
        if not isinstance(payload, dict):
            continue

        po_number = _extract_po_number(payload)
        if not po_number:
            continue

        normalized_po_number = _normalize_token(po_number)
        if not normalized_po_number:
            continue

        doc_type_name = _get_document_type_name(uploaded_document)
        document_kind = _resolve_document_kind(doc_type_name, payload)
        currency = _extract_currency(payload)
        total_amount = _extract_total_amount(payload)
        line_items = _extract_line_items(payload, document_kind)
        line_quantity_total = _sum_decimal(item.get("quantity") for item in line_items)

        document_summary = {
            "document_id": str(uploaded_document.id),
            "product_record_id": str(uploaded_document.product_record_id) if uploaded_document.product_record_id else None,
            "name": uploaded_document.name,
            "status": uploaded_document.status,
            "document_type": doc_type_name or "Unknown",
            "document_kind": document_kind,
            "po_number": po_number,
            "document_number": _extract_document_number(payload, document_kind),
            "vendor_name": _extract_vendor_name(payload),
            "currency": currency,
            "total_amount": _decimal_to_string(total_amount, places="0.01"),
            "line_count": len(line_items),
            "line_quantity_total": _decimal_to_string(line_quantity_total, places="0.0001"),
            "updated_at": uploaded_document.updated_at.isoformat() if uploaded_document.updated_at else None,
            "created_at": uploaded_document.created_at.isoformat() if uploaded_document.created_at else None,
        }

        group = groups.setdefault(
            normalized_po_number,
            {
                "po_number": po_number,
                "workspace_id": str(uploaded_document.workspace_id),
                "product_record_ids": set(),
                "documents": [],
                "document_counts": {
                    "purchase_orders": 0,
                    "invoices": 0,
                    "goods_receipt_notes": 0,
                    "delivery_documents": 0,
                    "other": 0,
                },
                "totals": {
                    "currency": currency or "USD",
                    "ordered_amount": ZERO,
                    "invoiced_amount": ZERO,
                    "received_amount": ZERO,
                    "ordered_quantity": ZERO,
                    "invoiced_quantity": ZERO,
                    "received_quantity": ZERO,
                    "delivered_quantity": ZERO,
                },
                "lines": {},
                "latest_updated_at": uploaded_document.updated_at,
            },
        )

        if uploaded_document.product_record_id:
            group["product_record_ids"].add(str(uploaded_document.product_record_id))
        group["documents"].append(document_summary)
        if group["latest_updated_at"] is None or (
            uploaded_document.updated_at and uploaded_document.updated_at > group["latest_updated_at"]
        ):
            group["latest_updated_at"] = uploaded_document.updated_at
        if currency and not group["totals"]["currency"]:
            group["totals"]["currency"] = currency

        _increment_document_counts(group["document_counts"], document_kind)
        _apply_group_totals(group["totals"], document_kind, total_amount, line_items)
        _apply_group_lines(group["lines"], document_kind, line_items)

    return _finalize_groups(groups)


def _get_document_payload(uploaded_document):
    return uploaded_document.extracted_payload or getattr(getattr(uploaded_document, "task", None), "result_data", None) or {}


def _get_document_type_name(uploaded_document):
    document_type = getattr(uploaded_document, "document_type", None)
    if document_type and getattr(document_type, "name", ""):
        return str(document_type.name).strip()
    task = getattr(uploaded_document, "task", None)
    if task and getattr(task, "detected_document_type", ""):
        return str(task.detected_document_type).strip()
    if task and getattr(task, "requested_document_type", ""):
        return str(task.requested_document_type).strip()
    return ""


def _resolve_document_kind(doc_type_name, payload):
    normalized_type = _normalize_label(doc_type_name)
    if normalized_type in DOCUMENT_KIND_ALIASES:
        return DOCUMENT_KIND_ALIASES[normalized_type]

    if _extract_invoice_number(payload):
        return "invoice"
    if _extract_grn_number(payload):
        return "goods_receipt_note"
    if _extract_delivery_number(payload):
        return "bill_of_lading"
    if _extract_po_number(payload):
        return "purchase_order"
    return "other"


def _normalize_label(value):
    return " ".join(str(value or "").strip().lower().replace("-", " ").replace("_", " ").split())


def _normalize_token(value):
    return re.sub(r"[^a-z0-9]+", "", str(value or "").strip().lower())


def _walk_values(value):
    if isinstance(value, dict):
        yield value
        for item in value.values():
            yield from _walk_values(item)
    elif isinstance(value, list):
        for item in value:
            yield from _walk_values(item)


def _unbox_scalar(value):
    if isinstance(value, dict):
        for key in ("value", "content", "text", "valueString", "valueNumber"):
            if key in value:
                return _unbox_scalar(value.get(key))
        return value
    if isinstance(value, list):
        if len(value) == 1:
            return _unbox_scalar(value[0])
        return value
    return value


def _has_scalar(value):
    if value is None:
        return False
    if isinstance(value, str):
        return value.strip() != ""
    return True


def _find_first_value(payload, candidates):
    normalized_candidates = {_normalize_token(item) for item in candidates}
    for mapping in _walk_values(payload):
        for key, raw_value in mapping.items():
            if _normalize_token(key) not in normalized_candidates:
                continue
            value = _unbox_scalar(raw_value)
            if _has_scalar(value):
                return value
    return None


def _find_first_array(payload, candidates):
    normalized_candidates = {_normalize_token(item) for item in candidates}
    for mapping in _walk_values(payload):
        for key, raw_value in mapping.items():
            if _normalize_token(key) not in normalized_candidates:
                continue
            value = _resolve_array_value(raw_value)
            if isinstance(value, list):
                return value
    return []


def _resolve_array_value(value):
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        for key in ("valueArray", "array", "items", "value"):
            if key not in value:
                continue
            nested_value = _resolve_array_value(value.get(key))
            if isinstance(nested_value, list):
                return nested_value
    return _unbox_scalar(value)


def _extract_po_number(payload):
    value = _find_first_value(
        payload,
        [
            "po_number",
            "purchase_order_number",
            "purchase_order",
            "purchase_order_id",
            "po_no",
            "po",
        ],
    )
    return str(value).strip() if _has_scalar(value) else ""


def _extract_invoice_number(payload):
    value = _find_first_value(
        payload,
        [
            "invoice_number",
            "invoice_id",
            "invoice_no",
            "invoice",
        ],
    )
    return str(value).strip() if _has_scalar(value) else ""


def _extract_grn_number(payload):
    value = _find_first_value(
        payload,
        [
            "grn_number",
            "goods_receipt_number",
            "goods_receipt_note_number",
            "receipt_number",
            "receipt_no",
            "grn_no",
        ],
    )
    return str(value).strip() if _has_scalar(value) else ""


def _extract_document_number(payload, document_kind):
    if document_kind == "invoice":
        return _extract_invoice_number(payload)
    if document_kind == "goods_receipt_note":
        return _extract_grn_number(payload)
    if _is_delivery_document_kind(document_kind):
        return _extract_delivery_number(payload)
    if document_kind == "purchase_order":
        return _extract_po_number(payload)
    return _extract_invoice_number(payload) or _extract_grn_number(payload) or _extract_delivery_number(payload) or _extract_po_number(payload)


def _extract_delivery_number(payload):
    value = _find_first_value(
        payload,
        [
            "bol_number",
            "bill_of_lading_number",
            "bill_of_lading_no",
            "proof_of_delivery_number",
            "proof_of_delivery_no",
            "pod_number",
            "delivery_number",
            "shipment_number",
        ],
    )
    return str(value).strip() if _has_scalar(value) else ""


def _extract_vendor_name(payload):
    value = _find_first_value(
        payload,
        [
            "vendor_name",
            "vendor",
            "supplier_name",
            "supplier",
            "seller_name",
            "vendorname",
        ],
    )
    return str(value).strip() if _has_scalar(value) else ""


def _extract_currency(payload):
    value = _find_first_value(
        payload,
        [
            "total_currency",
            "currency",
            "currency_code",
            "invoice_currency",
        ],
    )
    return str(value).strip() if _has_scalar(value) else ""


def _extract_total_amount(payload):
    for candidate in (
        "total_amount",
        "invoice_total",
        "amount_due",
        "amount",
        "line_total",
        "subtotal",
    ):
        value = _find_first_value(payload, [candidate])
        decimal_value = _to_decimal(value)
        if decimal_value is not None:
            return decimal_value
    return None


def _extract_line_items(payload, document_kind):
    raw_items = _find_first_array(
        payload,
        [
            "line_items",
            "items",
            "item_lines",
            "invoice_lines",
            "grn_lines",
            "lines",
        ],
    )

    line_items = []
    for position, raw_item in enumerate(raw_items, start=1):
        if not isinstance(raw_item, dict):
            continue

        line_number_value = _extract_from_mapping(
            raw_item,
            [
                "line_number",
                "po_line_number",
                "po_line_no",
                "po_line",
                "line_no",
                "line",
                "item_number",
                "row_number",
                "linenumber",
            ],
        )
        line_number = _to_int(line_number_value)
        part_number = _clean_text(
            _extract_from_mapping(
                raw_item,
                ["part_number", "part_no", "item_code", "material_code", "sku", "product_code"],
            )
        )
        description = _clean_text(
            _extract_from_mapping(
                raw_item,
                ["description", "item_description", "product_description", "name"],
            )
        )

        quantity_candidates = ["quantity", "qty"]
        if document_kind == "purchase_order":
            quantity_candidates = ["quantity", "quantity_ordered", "ordered_quantity", "qty_ordered", "qty"]
        elif document_kind == "invoice":
            quantity_candidates = ["quantity_invoiced", "billed_quantity", "quantity", "qty"]
        elif document_kind == "goods_receipt_note":
            quantity_candidates = [
                "quantity_received",
                "received_quantity",
                "quantity_accepted",
                "accepted_quantity",
                "quantity",
                "qty",
            ]
        elif _is_delivery_document_kind(document_kind):
            quantity_candidates = [
                "quantity_delivered",
                "delivered_quantity",
                "quantity_shipped",
                "shipped_quantity",
                "quantity",
                "qty",
            ]

        amount_candidates = ["extended_amount", "line_amount", "amount", "line_value", "total_price"]
        if document_kind == "invoice":
            amount_candidates = ["line_amount", "amount", "extended_amount", "line_value", "total_price"]

        line_items.append(
            {
                "position": position,
                "line_number": line_number,
                "part_number": part_number,
                "description": description,
                "quantity": _to_decimal(_extract_from_mapping(raw_item, quantity_candidates)),
                "amount": _to_decimal(_extract_from_mapping(raw_item, amount_candidates)),
            }
        )

    return line_items


def _extract_from_mapping(mapping, candidates):
    normalized_candidates = {_normalize_token(item) for item in candidates}
    for key, value in mapping.items():
        if _normalize_token(key) in normalized_candidates:
            resolved = _unbox_scalar(value)
            if _has_scalar(resolved):
                return resolved
    return None


def _increment_document_counts(document_counts, document_kind):
    if document_kind == "purchase_order":
        document_counts["purchase_orders"] += 1
    elif document_kind == "invoice":
        document_counts["invoices"] += 1
    elif document_kind == "goods_receipt_note":
        document_counts["goods_receipt_notes"] += 1
    elif _is_delivery_document_kind(document_kind):
        document_counts["delivery_documents"] += 1
    else:
        document_counts["other"] += 1


def _apply_group_totals(totals, document_kind, total_amount, line_items):
    quantity_total = _sum_decimal(item.get("quantity") for item in line_items)

    if document_kind == "purchase_order":
        if total_amount is not None:
            totals["ordered_amount"] += total_amount
        totals["ordered_quantity"] += quantity_total
    elif document_kind == "invoice":
        if total_amount is not None:
            totals["invoiced_amount"] += total_amount
        totals["invoiced_quantity"] += quantity_total
    elif document_kind == "goods_receipt_note":
        if total_amount is not None:
            totals["received_amount"] += total_amount
        totals["received_quantity"] += quantity_total
    elif _is_delivery_document_kind(document_kind):
        totals["delivered_quantity"] += quantity_total


def _apply_group_lines(group_lines, document_kind, line_items):
    for item in line_items:
        line_key = _build_line_key(item)
        line = group_lines.setdefault(
            line_key,
            {
                "key": line_key,
                "label": _build_line_label(item),
                "line_number": item.get("line_number"),
                "part_number": item.get("part_number") or "",
                "description": item.get("description") or "",
                "ordered_quantity": ZERO,
                "received_quantity": ZERO,
                "invoiced_quantity": ZERO,
                "delivered_quantity": ZERO,
                "ordered_amount": ZERO,
                "invoiced_amount": ZERO,
            },
        )
        if not line["part_number"] and item.get("part_number"):
            line["part_number"] = item["part_number"]
        if not line["description"] and item.get("description"):
            line["description"] = item["description"]
        if line["line_number"] is None and item.get("line_number") is not None:
            line["line_number"] = item["line_number"]

        quantity = item.get("quantity") or ZERO
        amount = item.get("amount") or ZERO
        if document_kind == "purchase_order":
            line["ordered_quantity"] += quantity
            line["ordered_amount"] += amount
        elif document_kind == "invoice":
            line["invoiced_quantity"] += quantity
            line["invoiced_amount"] += amount
        elif document_kind == "goods_receipt_note":
            line["received_quantity"] += quantity
        elif _is_delivery_document_kind(document_kind):
            line["delivered_quantity"] += quantity


def _build_line_key(item):
    if item.get("line_number") is not None:
        return f"line:{item['line_number']}"
    if item.get("part_number"):
        return f"part:{_normalize_token(item['part_number'])}"
    return f"position:{item.get('position') or 0}"


def _build_line_label(item):
    if item.get("line_number") is not None:
        return f"Line {item['line_number']}"
    if item.get("part_number"):
        return str(item["part_number"])
    return f"Item {item.get('position') or 0}"


def _finalize_groups(groups):
    response_groups = []
    for group in groups.values():
        ordered_amount = group["totals"]["ordered_amount"]
        invoiced_amount = group["totals"]["invoiced_amount"]
        received_amount = group["totals"]["received_amount"]
        ordered_quantity = group["totals"]["ordered_quantity"]
        invoiced_quantity = group["totals"]["invoiced_quantity"]
        received_quantity = group["totals"]["received_quantity"]
        delivered_quantity = group["totals"]["delivered_quantity"]

        amount_variance = invoiced_amount - ordered_amount if ordered_amount or invoiced_amount else ZERO
        invoice_vs_received_qty_variance = invoiced_quantity - received_quantity if invoiced_quantity or received_quantity else ZERO
        po_vs_received_qty_variance = received_quantity - ordered_quantity if ordered_quantity or received_quantity else ZERO
        po_vs_invoice_qty_variance = invoiced_quantity - ordered_quantity if ordered_quantity or invoiced_quantity else ZERO
        delivery_vs_received_qty_variance = delivered_quantity - received_quantity if delivered_quantity or received_quantity else ZERO
        delivery_vs_invoice_qty_variance = delivered_quantity - invoiced_quantity if delivered_quantity or invoiced_quantity else ZERO

        finalized_lines = []
        line_exception_count = 0
        for line in sorted(group["lines"].values(), key=_line_sort_key):
            status = _resolve_line_status(line)
            if status == "exception":
                line_exception_count += 1
            finalized_lines.append(
                {
                    "key": line["key"],
                    "label": line["label"],
                    "line_number": line["line_number"],
                    "part_number": line["part_number"],
                    "description": line["description"],
                    "ordered_quantity": _decimal_to_string(line["ordered_quantity"], places="0.0001"),
                    "received_quantity": _decimal_to_string(line["received_quantity"], places="0.0001"),
                    "invoiced_quantity": _decimal_to_string(line["invoiced_quantity"], places="0.0001"),
                    "delivered_quantity": _decimal_to_string(line["delivered_quantity"], places="0.0001"),
                    "ordered_amount": _decimal_to_string(line["ordered_amount"], places="0.01"),
                    "invoiced_amount": _decimal_to_string(line["invoiced_amount"], places="0.01"),
                    "status": status,
                }
            )

        missing_documents = []
        if group["document_counts"]["purchase_orders"] == 0:
            missing_documents.append("Purchase Order")
        if group["document_counts"]["invoices"] == 0:
            missing_documents.append("Invoice")
        if group["document_counts"]["goods_receipt_notes"] == 0:
            missing_documents.append("Goods Receipt Note")
        if group["document_counts"]["delivery_documents"] == 0:
            missing_documents.append("Delivery Document")

        match_stages = _build_match_stages(
            document_counts=group["document_counts"],
            amount_variance=amount_variance,
            po_vs_invoice_qty_variance=po_vs_invoice_qty_variance,
            invoice_vs_received_qty_variance=invoice_vs_received_qty_variance,
            po_vs_received_qty_variance=po_vs_received_qty_variance,
            delivery_vs_received_qty_variance=delivery_vs_received_qty_variance,
            delivery_vs_invoice_qty_variance=delivery_vs_invoice_qty_variance,
        )

        reconciliation_status = _resolve_group_status(
            document_counts=group["document_counts"],
            amount_variance=amount_variance,
            invoice_vs_received_qty_variance=invoice_vs_received_qty_variance,
            po_vs_received_qty_variance=po_vs_received_qty_variance,
            delivery_vs_received_qty_variance=delivery_vs_received_qty_variance,
            delivery_vs_invoice_qty_variance=delivery_vs_invoice_qty_variance,
            line_exception_count=line_exception_count,
            match_stages=match_stages,
        )

        notes = _build_group_notes(
            document_counts=group["document_counts"],
            amount_variance=amount_variance,
            invoice_vs_received_qty_variance=invoice_vs_received_qty_variance,
            po_vs_received_qty_variance=po_vs_received_qty_variance,
            delivery_vs_received_qty_variance=delivery_vs_received_qty_variance,
            delivery_vs_invoice_qty_variance=delivery_vs_invoice_qty_variance,
        )

        response_groups.append(
            {
                "po_number": group["po_number"],
                "workspace_id": group["workspace_id"],
                "product_record_ids": sorted(group["product_record_ids"]),
                "reconciliation_status": reconciliation_status,
                "missing_documents": missing_documents,
                "document_counts": group["document_counts"],
                "document_count": len(group["documents"]),
                "documents": sorted(group["documents"], key=lambda item: item.get("updated_at") or "", reverse=True),
                "totals": {
                    "currency": group["totals"]["currency"] or "USD",
                    "ordered_amount": _decimal_to_string(ordered_amount, places="0.01"),
                    "invoiced_amount": _decimal_to_string(invoiced_amount, places="0.01"),
                    "received_amount": _decimal_to_string(received_amount, places="0.01"),
                    "ordered_quantity": _decimal_to_string(ordered_quantity, places="0.0001"),
                    "invoiced_quantity": _decimal_to_string(invoiced_quantity, places="0.0001"),
                    "received_quantity": _decimal_to_string(received_quantity, places="0.0001"),
                    "delivered_quantity": _decimal_to_string(delivered_quantity, places="0.0001"),
                    "amount_variance": _decimal_to_string(amount_variance, places="0.01"),
                    "invoice_vs_received_qty_variance": _decimal_to_string(
                        invoice_vs_received_qty_variance,
                        places="0.0001",
                    ),
                    "po_vs_received_qty_variance": _decimal_to_string(po_vs_received_qty_variance, places="0.0001"),
                    "po_vs_invoice_qty_variance": _decimal_to_string(po_vs_invoice_qty_variance, places="0.0001"),
                    "delivery_vs_received_qty_variance": _decimal_to_string(
                        delivery_vs_received_qty_variance,
                        places="0.0001",
                    ),
                    "delivery_vs_invoice_qty_variance": _decimal_to_string(
                        delivery_vs_invoice_qty_variance,
                        places="0.0001",
                    ),
                },
                "match_stages": match_stages,
                "line_items": finalized_lines,
                "line_exception_count": line_exception_count,
                "latest_updated_at": group["latest_updated_at"].isoformat() if group["latest_updated_at"] else None,
                "notes": notes,
            }
        )

    return sorted(response_groups, key=lambda item: item.get("latest_updated_at") or "", reverse=True)


def _resolve_line_status(line):
    has_po = line["ordered_quantity"] > ZERO or line["ordered_amount"] > ZERO
    has_invoice = line["invoiced_quantity"] > ZERO or line["invoiced_amount"] > ZERO
    has_receipt = line["received_quantity"] > ZERO
    has_delivery = line["delivered_quantity"] > ZERO

    if has_po and has_invoice and abs(line["ordered_quantity"] - line["invoiced_quantity"]) > EPSILON:
        return "exception"
    if has_po and has_receipt and abs(line["ordered_quantity"] - line["received_quantity"]) > EPSILON:
        return "exception"
    if has_invoice and has_receipt and abs(line["invoiced_quantity"] - line["received_quantity"]) > EPSILON:
        return "exception"
    if has_receipt and has_delivery and abs(line["received_quantity"] - line["delivered_quantity"]) > EPSILON:
        return "exception"
    if has_invoice and has_delivery and abs(line["invoiced_quantity"] - line["delivered_quantity"]) > EPSILON:
        return "exception"
    if has_po and has_invoice and abs(line["ordered_amount"] - line["invoiced_amount"]) > EPSILON:
        return "exception"
    if has_po and (has_invoice or has_receipt or has_delivery):
        return "matched"
    return "partial"


def _resolve_group_status(
    *,
    document_counts,
    amount_variance,
    invoice_vs_received_qty_variance,
    po_vs_received_qty_variance,
    delivery_vs_received_qty_variance,
    delivery_vs_invoice_qty_variance,
    line_exception_count,
    match_stages,
):
    has_po = document_counts["purchase_orders"] > 0
    has_invoice = document_counts["invoices"] > 0
    has_receipt = document_counts["goods_receipt_notes"] > 0
    has_delivery = document_counts["delivery_documents"] > 0

    if not has_po:
        return "unlinked"
    if line_exception_count > 0:
        return "exception"
    if has_po and has_invoice and abs(amount_variance) > EPSILON:
        return "exception"
    if has_invoice and has_receipt and abs(invoice_vs_received_qty_variance) > EPSILON:
        return "exception"
    if has_po and has_receipt and abs(po_vs_received_qty_variance) > EPSILON:
        return "exception"
    if has_po and has_invoice and has_receipt and has_delivery and (
        abs(delivery_vs_received_qty_variance) > EPSILON or abs(delivery_vs_invoice_qty_variance) > EPSILON
    ):
        return "exception"
    if match_stages["four_way"]["status"] == "completed":
        return "matched"
    if match_stages["three_way"]["status"] == "completed":
        return "matched"
    return "partial"


def _build_group_notes(
    *,
    document_counts,
    amount_variance,
    invoice_vs_received_qty_variance,
    po_vs_received_qty_variance,
    delivery_vs_received_qty_variance,
    delivery_vs_invoice_qty_variance,
):
    notes = []
    if document_counts["purchase_orders"] == 0:
        notes.append("No purchase order document is available in this PO group yet.")
    if document_counts["invoices"] == 0:
        notes.append("No invoice document is available in this PO group yet.")
    if document_counts["goods_receipt_notes"] == 0:
        notes.append("No goods receipt note is available in this PO group yet.")
    if document_counts["delivery_documents"] == 0:
        notes.append("No delivery document is available in this PO group yet for 4-way matching.")
    if abs(amount_variance) > EPSILON:
        notes.append(f"Invoice amount differs from the PO amount by {_decimal_to_string(amount_variance, places='0.01')}.")
    if abs(invoice_vs_received_qty_variance) > EPSILON:
        notes.append(
            "Invoice quantity differs from the received quantity by "
            f"{_decimal_to_string(invoice_vs_received_qty_variance, places='0.0001')}."
        )
    if abs(po_vs_received_qty_variance) > EPSILON:
        notes.append(
            "Received quantity differs from the ordered quantity by "
            f"{_decimal_to_string(po_vs_received_qty_variance, places='0.0001')}."
        )
    if abs(delivery_vs_received_qty_variance) > EPSILON:
        notes.append(
            "Delivery quantity differs from the received quantity by "
            f"{_decimal_to_string(delivery_vs_received_qty_variance, places='0.0001')}."
        )
    if abs(delivery_vs_invoice_qty_variance) > EPSILON:
        notes.append(
            "Delivery quantity differs from the invoiced quantity by "
            f"{_decimal_to_string(delivery_vs_invoice_qty_variance, places='0.0001')}."
        )
    return notes


def _build_match_stages(
    *,
    document_counts,
    amount_variance,
    po_vs_invoice_qty_variance,
    invoice_vs_received_qty_variance,
    po_vs_received_qty_variance,
    delivery_vs_received_qty_variance,
    delivery_vs_invoice_qty_variance,
):
    has_po = document_counts["purchase_orders"] > 0
    has_invoice = document_counts["invoices"] > 0
    has_receipt = document_counts["goods_receipt_notes"] > 0
    has_delivery = document_counts["delivery_documents"] > 0

    two_way_ready = has_po and has_invoice
    two_way_clean = abs(amount_variance) <= EPSILON and abs(po_vs_invoice_qty_variance) <= EPSILON
    two_way_status = "missing_documents"
    if two_way_ready:
        two_way_status = "completed" if two_way_clean else "exception"

    three_way_ready = has_po and has_invoice and has_receipt
    three_way_clean = two_way_clean and abs(invoice_vs_received_qty_variance) <= EPSILON and abs(po_vs_received_qty_variance) <= EPSILON
    three_way_status = "missing_documents"
    if three_way_ready:
        three_way_status = "completed" if three_way_clean else "exception"

    four_way_ready = has_po and has_invoice and has_receipt and has_delivery
    four_way_clean = three_way_clean and abs(delivery_vs_received_qty_variance) <= EPSILON and abs(delivery_vs_invoice_qty_variance) <= EPSILON
    four_way_status = "missing_documents"
    if four_way_ready:
        four_way_status = "completed" if four_way_clean else "exception"

    return {
        "two_way": {
            "label": "2-Way",
            "status": two_way_status,
            "required_documents": ["Purchase Order", "Invoice"],
            "detail": "PO and invoice agree on quantity and amount." if two_way_status == "completed" else "PO + Invoice",
        },
        "three_way": {
            "label": "3-Way",
            "status": three_way_status,
            "required_documents": ["Purchase Order", "Invoice", "Goods Receipt Note"],
            "detail": "PO, invoice, and receipt quantities align." if three_way_status == "completed" else "PO + Invoice + GRN",
        },
        "four_way": {
            "label": "4-Way",
            "status": four_way_status,
            "required_documents": ["Purchase Order", "Invoice", "Goods Receipt Note", "Delivery Document"],
            "detail": "PO, invoice, receipt, and delivery documents align." if four_way_status == "completed" else "PO + Invoice + GRN + Delivery",
        },
    }


def _line_sort_key(line):
    line_number = line.get("line_number")
    if line_number is not None:
        return (0, line_number)
    part_number = line.get("part_number") or ""
    if part_number:
        return (1, part_number)
    return (2, line.get("label") or "")


def _is_delivery_document_kind(document_kind):
    return document_kind in {"bill_of_lading", "proof_of_delivery"}


def _sum_decimal(values):
    total = ZERO
    for value in values:
        if value is None:
            continue
        total += value
    return total


def _to_decimal(value):
    value = _unbox_scalar(value)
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


def _to_int(value):
    value = _unbox_scalar(value)
    if value in {"", None}:
        return None
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def _clean_text(value):
    if value is None:
        return ""
    return str(_unbox_scalar(value) or "").strip()


def _decimal_to_string(value, *, places):
    decimal_value = value if isinstance(value, Decimal) else _to_decimal(value)
    if decimal_value is None:
        return None
    return str(decimal_value.quantize(Decimal(places)))
