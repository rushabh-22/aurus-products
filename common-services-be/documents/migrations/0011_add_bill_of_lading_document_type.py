from django.db import migrations


def bill_of_lading_schema():
    return {
        "type": "object",
        "fields": [
            {
                "name": "bol_number",
                "display": "Bill of Lading Number",
                "type": "string",
                "required": True,
                "strip_prefixes": ["BOL No.", "BOL Number", "Bill of Lading No.", "Bill of Lading Number", "B/L Number"],
            },
            {
                "name": "pro_number",
                "display": "PRO Number",
                "type": "string",
                "strip_prefixes": ["PRO No.", "PRO Number", "PRO #"],
            },
            {
                "name": "po_number",
                "display": "PO Number",
                "type": "string",
                "strip_prefixes": ["PO No.", "PO Number", "PO #"],
            },
            {
                "name": "ship_date",
                "display": "Ship Date",
                "type": "date",
                "strip_prefixes": ["Ship Date", "Shipment Date"],
            },
            {
                "name": "delivery_date",
                "display": "Delivery Date",
                "type": "date",
                "strip_prefixes": ["Delivery Date"],
            },
            {"name": "shipper_name", "display": "Shipper", "type": "string"},
            {"name": "consignee_name", "display": "Consignee", "type": "string"},
            {"name": "carrier_name", "display": "Carrier", "type": "string"},
            {"name": "scac", "display": "SCAC", "type": "string"},
            {"name": "trailer_number", "display": "Trailer Number", "type": "string"},
            {"name": "seal_number", "display": "Seal Number", "type": "string"},
            {
                "name": "line_items",
                "display": "Line Items",
                "type": "list",
                "item_schema": {
                    "type": "object",
                    "fields": [
                        {"name": "line_number", "display": "Line", "type": "integer"},
                        {"name": "part_number", "display": "Part Number", "type": "string"},
                        {"name": "description", "display": "Description", "type": "string"},
                        {"name": "quantity_shipped", "display": "Qty Shipped", "type": "integer"},
                    ],
                },
            },
        ],
        "presentation": {
            "sections": [
                {"title": "Shipment", "fields": ["bol_number", "pro_number", "ship_date", "delivery_date", "po_number"]},
                {"title": "Parties", "fields": ["shipper_name", "consignee_name", "carrier_name"]},
                {"title": "Transport", "fields": ["scac", "trailer_number", "seal_number"]},
                {"title": "Line Items", "fields": ["line_items"]},
            ]
        },
    }


def add_bill_of_lading_document_type(apps, schema_editor):
    DocumentCategory = apps.get_model("documents", "DocumentCategory")
    DocumentType = apps.get_model("documents", "DocumentType")

    procurement_category, _ = DocumentCategory.objects.get_or_create(
        name="Procurement",
        defaults={"icon": "shopping-cart"},
    )
    bill_of_lading, _ = DocumentType.objects.get_or_create(
        name="Bill of Lading",
        defaults={"model": "BillofLading", "schema": bill_of_lading_schema()},
    )
    bill_of_lading.model = "BillofLading"
    bill_of_lading.schema = bill_of_lading_schema()
    bill_of_lading.save(update_fields=["model", "schema"])
    bill_of_lading.categories.add(procurement_category)


def remove_bill_of_lading_document_type(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Bill of Lading").delete()


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0010_add_goods_receipt_note_document_type"),
    ]

    operations = [
        migrations.RunPython(add_bill_of_lading_document_type, remove_bill_of_lading_document_type),
    ]
