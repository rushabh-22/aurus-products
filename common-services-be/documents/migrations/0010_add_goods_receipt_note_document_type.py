from django.db import migrations


def goods_receipt_note_schema():
    return {
        "type": "object",
        "fields": [
            {
                "name": "grn_title",
                "display": "GRN Title",
                "type": "string",
                "fallback_field": "go_title",
            },
            {
                "name": "grn_number",
                "display": "GRN Number",
                "type": "string",
                "required": True,
                "strip_prefixes": ["GRN No.", "GRN Number", "GRN #"],
            },
            {
                "name": "receipt_date",
                "display": "Receipt Date",
                "type": "date",
                "required": True,
                "strip_prefixes": ["Receipt Date"],
            },
            {"name": "dock_bay", "display": "Dock Bay", "type": "string", "strip_prefixes": ["Dock Bay"]},
            {"name": "company_name", "display": "Company Name", "type": "string", "required": True},
            {"name": "company_address", "display": "Company Address", "type": "string", "multiline": True},
            {"name": "company_phone", "display": "Company Phone", "type": "string", "strip_prefixes": ["Ph", "Phone"]},
            {
                "name": "order_meta",
                "display": "Purchase Reference",
                "type": "object",
                "unwrap_singleton_array": True,
                "fields": [
                    {"name": "po_number", "display": "PO Number", "type": "string", "required": True},
                    {"name": "supplier_name", "display": "Supplier", "type": "string"},
                    {"name": "bol_pro_number", "display": "BOL / PRO", "type": "string"},
                    {"name": "carrier_company_name", "display": "Carrier", "type": "string"},
                    {"name": "pkg_slip", "display": "Packing Slip", "type": "string"},
                    {"name": "received_by", "display": "Received By", "type": "string"},
                ],
            },
            {
                "name": "line_items",
                "display": "Line Items",
                "type": "list",
                "item_schema": {
                    "type": "object",
                    "fields": [
                        {"name": "po_line_number", "display": "PO Line", "type": "integer"},
                        {"name": "part_number", "display": "Part Number", "type": "string"},
                        {"name": "description", "display": "Description", "type": "string"},
                        {"name": "quantity_ordered", "display": "Qty Ordered", "type": "integer"},
                        {"name": "quantity_shipped", "display": "Qty Shipped", "type": "integer"},
                        {"name": "quantity_received", "display": "Qty Received", "type": "integer"},
                        {"name": "quantity_accepted", "display": "Qty Accepted", "type": "integer"},
                        {"name": "variation_quantity", "display": "Variance", "type": "integer"},
                        {"name": "condition", "display": "Condition", "type": "string"},
                    ],
                },
            },
            {
                "name": "receiving_exceptions_notes",
                "display": "Receiving Exceptions & Notes",
                "type": "string",
                "multiline": True,
                "strip_prefixes": ["Receiving Exceptions & Notes"],
            },
            {
                "name": "inspection_status",
                "display": "Inspection Status",
                "type": "string",
                "strip_prefixes": ["INSPECTION RESULT", "Status"],
            },
            {
                "name": "inspection_inspector",
                "display": "Inspector",
                "type": "string",
                "strip_prefixes": ["Inspector"],
            },
            {
                "name": "inspection_badge",
                "display": "Inspector Badge",
                "type": "string",
                "strip_prefixes": ["Badge"],
                "fallback_field": "inspection_dock",
            },
            {
                "name": "inspection_date",
                "display": "Inspection Date",
                "type": "date",
                "strip_prefixes": ["Inspected"],
            },
            {
                "name": "inspection_note",
                "display": "Inspection Notes",
                "type": "string",
                "multiline": True,
                "strip_prefixes": ["Method"],
            },
            {"name": "received_by", "display": "Received By", "type": "string"},
            {"name": "received_date", "display": "Received Date", "type": "date"},
            {"name": "inspected_by", "display": "Inspected By", "type": "string"},
            {"name": "inspected_date", "display": "Inspected Date", "type": "date"},
            {"name": "warehouse_supervisor", "display": "Warehouse Supervisor", "type": "string"},
        ],
        "presentation": {
            "sections": [
                {"title": "Goods Receipt", "fields": ["grn_title", "grn_number", "receipt_date", "dock_bay"]},
                {"title": "Company", "fields": ["company_name", "company_address", "company_phone"]},
                {"title": "Purchase Reference", "fields": ["order_meta"]},
                {"title": "Inspection", "fields": ["inspection_status", "inspection_inspector", "inspection_badge", "inspection_date", "inspection_note"]},
                {"title": "Receipt Signoff", "fields": ["received_by", "received_date", "inspected_by", "inspected_date", "warehouse_supervisor"]},
                {"title": "Receiving Notes", "fields": ["receiving_exceptions_notes"]},
                {"title": "Line Items", "fields": ["line_items"]},
            ]
        },
    }


def add_goods_receipt_note_document_type(apps, schema_editor):
    DocumentCategory = apps.get_model("documents", "DocumentCategory")
    DocumentType = apps.get_model("documents", "DocumentType")

    procurement_category, _ = DocumentCategory.objects.get_or_create(
        name="Procurement",
        defaults={"icon": "shopping-cart"},
    )
    goods_receipt_note, _ = DocumentType.objects.get_or_create(
        name="Goods Receipt Note",
        defaults={"model": "goods-receipt-model", "schema": goods_receipt_note_schema()},
    )
    goods_receipt_note.model = "goods-receipt-model"
    goods_receipt_note.schema = goods_receipt_note_schema()
    goods_receipt_note.save(update_fields=["model", "schema"])
    goods_receipt_note.categories.add(procurement_category)


def remove_goods_receipt_note_document_type(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Goods Receipt Note").delete()


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0009_add_purchase_order_schema"),
    ]

    operations = [
        migrations.RunPython(add_goods_receipt_note_document_type, remove_goods_receipt_note_document_type),
    ]
