from django.db import migrations


def purchase_order_schema():
    return {
        "type": "object",
        "fields": [
            {"name": "po_title", "display": "PO Title", "type": "string"},
            {
                "name": "po_number",
                "display": "PO Number",
                "type": "string",
                "required": True,
                "strip_prefixes": ["PO No.", "PO Number", "PO #"],
            },
            {"name": "company_name", "display": "Company Name", "type": "string", "required": True},
            {"name": "company_address", "display": "Company Address", "type": "string", "multiline": True},
            {"name": "company_phone", "display": "Company Phone", "type": "string", "strip_prefixes": ["Ph", "Phone"]},
            {"name": "company_website", "display": "Company Website", "type": "string"},
            {
                "name": "company_ein",
                "display": "Company EIN",
                "type": "string",
                "extract_pattern": r"(\d{2}-\d{7})",
            },
            {
                "name": "date_issued",
                "display": "Date Issued",
                "type": "date",
                "required": True,
                "strip_prefixes": ["Date Issued"],
            },
            {"name": "vendor_name", "display": "Vendor Name", "type": "string", "required": True},
            {"name": "vendor_id", "display": "Vendor ID", "type": "string", "strip_prefixes": ["Vendor ID"]},
            {"name": "vendor_address", "display": "Vendor Address", "type": "string", "multiline": True},
            {"name": "vendor_phone", "display": "Vendor Phone", "type": "string", "strip_prefixes": ["Ph", "Phone"]},
            {"name": "vendor_email", "display": "Vendor Email", "type": "string"},
            {"name": "ship_to_name", "display": "Ship To Name", "type": "string"},
            {"name": "ship_to_address", "display": "Ship To Address", "type": "string", "multiline": True},
            {"name": "ship_to_attention", "display": "Ship To Attention", "type": "string", "strip_prefixes": ["Attn"]},
            {"name": "bill_to_name", "display": "Bill To Name", "type": "string"},
            {"name": "bill_to_department", "display": "Bill To Department", "type": "string"},
            {"name": "bill_to_address", "display": "Bill To Address", "type": "string", "multiline": True},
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
                        {"name": "quantity", "display": "Quantity", "type": "integer"},
                        {"name": "uom", "display": "UOM", "type": "string"},
                        {"name": "unit_price", "display": "Unit Price", "type": "money"},
                        {"name": "extended_amount", "display": "Extended Amount", "type": "money"},
                    ],
                },
            },
            {
                "name": "order_meta",
                "display": "Order Meta",
                "type": "object",
                "unwrap_singleton_array": True,
                "fields": [
                    {"name": "buyer_name", "display": "Buyer", "type": "string"},
                    {"name": "requisitioner_name", "display": "Requisitioner", "type": "string"},
                    {"name": "payment_terms", "display": "Payment Terms", "type": "string", "multiline": True},
                    {"name": "incoterms", "display": "Incoterms", "type": "string"},
                    {"name": "required_delivery_date", "display": "Required Delivery Date", "type": "date"},
                    {"name": "currency", "display": "Currency", "type": "string"},
                ],
            },
            {
                "name": "subtotal",
                "display": "Subtotal",
                "type": "money",
                "extract_pattern": r"(\$[\d,]+(?:\.\d{2})?)",
            },
            {
                "name": "freight_amount",
                "display": "Freight Amount",
                "type": "money",
                "extract_pattern": r"(\$[\d,]+(?:\.\d{2})?)",
            },
            {
                "name": "tax_rate",
                "display": "Tax Rate",
                "type": "string",
                "extract_pattern": r"(\d+(?:\.\d+)?%)",
            },
            {
                "name": "tax_amount",
                "display": "Tax Amount",
                "type": "money",
                "extract_pattern": r"(\$[\d,]+(?:\.\d{2})?)",
            },
            {
                "name": "total_amount",
                "display": "Total Amount",
                "type": "money",
                "extract_pattern": r"(\$[\d,]+(?:\.\d{2})?)",
            },
            {
                "name": "total_currency",
                "display": "Total Currency",
                "type": "string",
                "extract_pattern": r"\(([A-Z]{3})\)|\b([A-Z]{3})\b",
            },
            {
                "name": "special_instructions",
                "display": "Special Instructions",
                "type": "string",
                "multiline": True,
                "strip_prefixes": ["Special Instructions & Terms"],
            },
            {
                "name": "authorized_by",
                "display": "Authorized By",
                "type": "string",
                "strip_prefixes": ["Authorized By"],
                "fallback_field": "authorized_by_title",
            },
            {
                "name": "authorization_date",
                "display": "Authorization Date",
                "type": "date",
                "strip_prefixes": ["Date"],
            },
            {"name": "authorized_by_title", "display": "Authorized By Title", "type": "string"},
            {
                "name": "quote_ref",
                "display": "Quote Ref",
                "type": "string",
                "strip_prefixes": ["Quote Ref.", "Quote Ref"],
            },
        ],
        "presentation": {
            "sections": [
                {"title": "Purchase Order", "fields": ["po_title", "po_number", "quote_ref", "date_issued"]},
                {"title": "Company", "fields": ["company_name", "company_address", "company_phone", "company_website", "company_ein"]},
                {"title": "Vendor", "fields": ["vendor_name", "vendor_id", "vendor_address", "vendor_phone", "vendor_email"]},
                {"title": "Ship To", "fields": ["ship_to_name", "ship_to_address", "ship_to_attention"]},
                {"title": "Bill To", "fields": ["bill_to_name", "bill_to_department", "bill_to_address"]},
                {"title": "Order Meta", "fields": ["order_meta"]},
                {"title": "Amounts", "fields": ["subtotal", "freight_amount", "tax_rate", "tax_amount", "total_amount", "total_currency"]},
                {"title": "Authorization", "fields": ["authorized_by", "authorization_date", "authorized_by_title"]},
                {"title": "Special Instructions", "fields": ["special_instructions"]},
                {"title": "Line Items", "fields": ["line_items"]},
            ]
        },
    }


def add_purchase_order_schema(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").update(schema=purchase_order_schema())


def remove_purchase_order_schema(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").update(schema=None)


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0008_update_purchase_order_model_id_to_purchase_order"),
    ]

    operations = [
        migrations.RunPython(add_purchase_order_schema, remove_purchase_order_schema),
    ]
