from django.core.management.base import BaseCommand

from accounts.menu_service import ensure_platform_menus
from accounts.models import Role
from billing.models import PricingPlan, PricingPlanProduct
from documents.models import DocumentCategory, DocumentType
from notifications.models import NotificationEvent, NotificationTemplate
from products.models import Product
from products.registry import ensure_default_products


DEFAULT_GLOBAL_ROLES = (
    "dokrunch_admin",
)

DEFAULT_PLANS = (
    {
        "slug": "starter",
        "name": "Starter",
        "description": "Starter plan for individuals getting started.",
        "plan_type": "basic",
        "billing_cycle": "monthly",
        "base_price": "29.00",
        "document_credits_per_month": 500,
        "max_users": 5,
        "max_storage_gb": 2,
        "api_calls_per_month": 5000,
        "plan_features": [
            {"key": "max_users", "type": "count", "value": 5},
            {"key": "document_credits_per_month", "label": "Credits / Month", "type": "count", "value": 500},
            {"key": "max_storage_gb", "type": "count", "value": 2},
            {"key": "api_calls_per_month", "type": "count", "value": 5000},
            {"key": "support", "type": "text", "value": "Email support"},
        ],
        "product_slugs": ("loan",),
        "is_featured": False,
    },
    {
        "slug": "growth",
        "name": "Growth",
        "description": "Growth plan for small teams and businesses.",
        "plan_type": "standard",
        "billing_cycle": "monthly",
        "base_price": "49.00",
        "document_credits_per_month": 1500,
        "max_users": 10,
        "max_storage_gb": 5,
        "api_calls_per_month": 10000,
        "plan_features": [
            {"key": "max_users", "type": "count", "value": 10},
            {"key": "document_credits_per_month", "label": "Credits / Month", "type": "count", "value": 1500},
            {"key": "max_storage_gb", "type": "count", "value": 5},
            {"key": "api_calls_per_month", "type": "count", "value": 10000},
            {"key": "support", "type": "text", "value": "Standard support"},
        ],
        "product_slugs": ("loan", "nexus", "provenza"),
        "is_featured": True,
    },
    {
        "slug": "enterprise",
        "name": "Enterprise",
        "description": "Enterprise plan with full feature access.",
        "plan_type": "enterprise",
        "billing_cycle": "monthly",
        "base_price": "199.00",
        "document_credits_per_month": 3500,
        "max_users": 20,
        "max_storage_gb": 10,
        "api_calls_per_month": 12000,
        "plan_features": [
            {"key": "max_users", "type": "count", "value": 20},
            {"key": "document_credits_per_month", "label": "Credits / Month", "type": "count", "value": 3500},
            {"key": "max_storage_gb", "type": "count", "value": 10},
            {"key": "api_calls_per_month", "type": "count", "value": 12000},
            {"key": "support", "type": "text", "value": "Dedicated account manager"},
        ],
        "product_slugs": ("loan", "nexus", "provenza"),
        "is_featured": False,
    },
)

DEFAULT_NOTIFICATION_TEMPLATES = (
    (
        "company_approval_status_changed",
        "system",
        "Company Review Update",
        "Company {company_name} is now {status}.",
    ),
    (
        "plan_assigned",
        "system",
        "Plan Assigned",
        "Plan {plan_name} has been assigned to workspace {workspace_name}.",
    ),
    (
        "document_processing_completed",
        "system",
        "Document Processing Complete",
        "Document {document_name} for {product_name} is ready.",
    ),
    (
        "postman_demo_notification",
        "system",
        "Dokrunch Demo Notification",
        "This notification is generated for the Dokrunch Postman demo.",
    ),
)

DEFAULT_DOCUMENT_CATEGORIES = (
    ("bank", "Bank", "bank"),
    ("income", "Income", "wallet"),
    ("expenses", "Expenses", "receipt"),
    ("contract", "Contract", "file-text"),
    ("id", "ID", "id-card"),
    ("tax", "Tax", "file-invoice"),
    ("mortgage", "Mortgage", "home"),
    ("healthcare", "Healthcare", "heart"),
    ("invoice", "Invoice", "invoice"),
    ("procurement", "Procurement", "shopping-cart"),
)


def _purchase_order_schema():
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


def _goods_receipt_note_schema():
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


def _bill_of_lading_schema():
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


DEFAULT_DOCUMENT_TYPES = (
    ("Bank Check", "prebuilt-check.us", ("bank",)),
    ("Bank Statement", "prebuilt-bankStatement.us", ("bank",)),
    ("Paystub", "prebuilt-payStub.us", ("income",)),
    ("Contract", "prebuilt-contract", ("contract",)),
    ("Driver's License", "prebuilt-idDocument", ("id",)),
    ("Passport", "prebuilt-idDocument", ("id",)),
    ("Identification Card", "prebuilt-idDocument", ("id",)),
    ("Residency Permit", "prebuilt-idDocument", ("id",)),
    ("Social Security Card", "prebuilt-idDocument", ("id",)),
    ("Military ID", "prebuilt-idDocument", ("id",)),
    ("Invoice", "invoice-nexus", ("invoice",)),
    ("Purchase Order", "purchase-order", ("procurement",)),
    ("Goods Receipt Note", "goods-receipt-model", ("procurement",)),
    ("Bill of Lading", "BillofLading", ("procurement",)),
    ("Receipt", "prebuilt-receipt", ("expenses",)),
    ("W2", "prebuilt-tax.us.w2", ("tax", "income")),
    ("US Tax Form W-2", "prebuilt-tax.us.w2", ("tax", "income")),
    ("W4", "prebuilt-tax.us.w4", ("tax",)),
    ("US Tax Form W-4", "prebuilt-tax.us.w4", ("tax",)),
    ("US Tax Form 1040", "prebuilt-tax.us.1040", ("tax",)),
    ("US Mortgage Form 1003 URLA", "prebuilt-mortgage.us.1003", ("mortgage",)),
    ("US Mortgage Form 1004 URAR", "prebuilt-mortgage.us.1004", ("mortgage",)),
    ("US Mortgage Form 1005 Verification of employment", "prebuilt-mortgage.us.1005", ("mortgage",)),
    ("US Mortgage Form 1008 Uniform Underwriting and Transmittal Summary", "prebuilt-mortgage.us.1008", ("mortgage",)),
    ("US Mortgage Closing Disclosure Form", "prebuilt-mortgage.us.closingDisclosure", ("mortgage",)),
    ("Marriage certificate", "prebuilt-marriageCertificate.us", ("id",)),
    ("Credit card", "prebuilt-creditCard", ("expenses",)),
    ("Health insurance card", "prebuilt-healthInsuranceCard.us", ("healthcare",)),
    ("Credit Card Statement", "creditcard-statement", ("expenses",)),
    ("Other", "prebuilt-document", ()),
)


class Command(BaseCommand):
    help = "Seed the baseline platform products, roles, menus, plans, notifications, and document catalog."

    def handle(self, *args, **options):
        products = ensure_default_products()
        self.stdout.write(f"Seeded {len(products)} platform products")

        for role_name in DEFAULT_GLOBAL_ROLES:
            Role.objects.get_or_create(name=role_name)
        self.stdout.write(f"Seeded {len(DEFAULT_GLOBAL_ROLES)} global roles")

        menus = ensure_platform_menus()
        self.stdout.write(f"Seeded {len(menus)} platform menus")

        products_by_slug = {product.slug: product for product in Product.objects.all()}
        for plan_seed in DEFAULT_PLANS:
            selected_product_slugs = set(plan_seed.get("product_slugs", ()))
            plan_defaults = {key: value for key, value in plan_seed.items() if key != "product_slugs"}
            plan, _ = PricingPlan.objects.get_or_create(
                slug=plan_seed["slug"],
                defaults=plan_defaults,
            )
            for product_slug in products_by_slug:
                product = products_by_slug.get(product_slug)
                if product is None:
                    continue
                PricingPlanProduct.objects.get_or_create(
                    plan=plan,
                    product=product,
                    defaults={
                        "is_enabled": product_slug in selected_product_slugs,
                        "user_limit": plan_seed["max_users"],
                        "config": {
                            "demo_enabled": True,
                            "seed_source": "platform_baseline",
                        }
                        if product_slug in selected_product_slugs
                        else {},
                    },
                )
        self.stdout.write(f"Ensured {len(DEFAULT_PLANS)} default pricing plans and entitlements")

        for code, channel, subject, body in DEFAULT_NOTIFICATION_TEMPLATES:
            event, _ = NotificationEvent.objects.get_or_create(
                code=code,
                defaults={"description": subject},
            )
            NotificationTemplate.objects.update_or_create(
                event=event,
                channel=channel,
                defaults={
                    "subject": subject,
                    "body": body,
                    "is_active": True,
                },
            )
        self.stdout.write(f"Seeded {len(DEFAULT_NOTIFICATION_TEMPLATES)} notification templates")

        categories_by_key = {}
        for key, name, icon in DEFAULT_DOCUMENT_CATEGORIES:
            category, _ = DocumentCategory.objects.update_or_create(
                name=name,
                defaults={"icon": icon},
            )
            categories_by_key[key] = category

        schema_factories = {
            "Purchase Order": _purchase_order_schema,
            "Goods Receipt Note": _goods_receipt_note_schema,
            "Bill of Lading": _bill_of_lading_schema,
        }

        for name, model, category_keys in DEFAULT_DOCUMENT_TYPES:
            schema_builder = schema_factories.get(name)
            schema = schema_builder() if schema_builder else None
            document_type, _ = DocumentType.objects.update_or_create(
                name=name,
                defaults={"model": model, "schema": schema},
            )
            document_type.categories.set(
                [categories_by_key[key] for key in category_keys if key in categories_by_key]
            )
        self.stdout.write(
            f"Seeded {len(DEFAULT_DOCUMENT_CATEGORIES)} document categories and {len(DEFAULT_DOCUMENT_TYPES)} document types"
        )
