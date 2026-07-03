from django.contrib import admin

from .models import (
    NexusBOLHeader,
    NexusBOLLine,
    NexusCurrency,
    NexusGRNHeader,
    NexusGRNLine,
    NexusInvoiceHeader,
    NexusInvoiceLine,
    NexusMatchingBundle,
    NexusMatchingLine,
    NexusMaterial,
    NexusPODHeader,
    NexusPODLine,
    NexusPOHeader,
    NexusPOLine,
    NexusPOLineSchedule,
    NexusPurchaseOrder,
    NexusPurchaseOrderLineItem,
    NexusQuotationHeader,
    NexusQuotationLine,
    NexusRMAHeader,
    NexusRMALine,
    NexusSupplier,
    NexusSupplierScorecard,
    NexusUnitOfMeasure,
    NexusWorkflow,
)


NEXUS_ADMIN_MODEL_ORDER = [
    "NexusSupplier",
    "NexusMaterial",
    "NexusUnitOfMeasure",
    "NexusCurrency",
    "NexusQuotationHeader",
    "NexusQuotationLine",
    "NexusPOHeader",
    "NexusPOLine",
    "NexusPOLineSchedule",
    "NexusBOLHeader",
    "NexusBOLLine",
    "NexusGRNHeader",
    "NexusGRNLine",
    "NexusPODHeader",
    "NexusPODLine",
    "NexusRMAHeader",
    "NexusRMALine",
    "NexusInvoiceHeader",
    "NexusInvoiceLine",
    "NexusMatchingBundle",
    "NexusMatchingLine",
    "NexusSupplierScorecard",
    "NexusWorkflow",
    "NexusPurchaseOrder",
    "NexusPurchaseOrderLineItem",
]


def _set_admin_labels(model, *, singular, plural):
    model._meta.verbose_name = singular
    model._meta.verbose_name_plural = plural


_set_admin_labels(NexusUnitOfMeasure, singular="Unit of Measure", plural="Units of Measure")
_set_admin_labels(NexusCurrency, singular="Currency", plural="Currencies")
_set_admin_labels(NexusSupplier, singular="Supplier", plural="Suppliers")
_set_admin_labels(NexusMaterial, singular="Material", plural="Materials")

_set_admin_labels(NexusQuotationHeader, singular="Quotation Header", plural="Quotation Headers")
_set_admin_labels(NexusQuotationLine, singular="Quotation Line", plural="Quotation Lines")

_set_admin_labels(NexusPOHeader, singular="Purchase Order Header", plural="Purchase Order Headers")
_set_admin_labels(NexusPOLine, singular="Purchase Order Line", plural="Purchase Order Lines")
_set_admin_labels(NexusPOLineSchedule, singular="Purchase Order Schedule", plural="Purchase Order Schedules")

_set_admin_labels(NexusBOLHeader, singular="Shipment Header (BOL)", plural="Shipment Headers (BOL)")
_set_admin_labels(NexusBOLLine, singular="Shipment Line (BOL)", plural="Shipment Lines (BOL)")

_set_admin_labels(NexusGRNHeader, singular="Delivery Receipt Header (GRN)", plural="Delivery Receipt Headers (GRN)")
_set_admin_labels(NexusGRNLine, singular="Delivery Receipt Line (GRN)", plural="Delivery Receipt Lines (GRN)")
_set_admin_labels(NexusPODHeader, singular="Delivery Proof Header (POD)", plural="Delivery Proof Headers (POD)")
_set_admin_labels(NexusPODLine, singular="Delivery Proof Line (POD)", plural="Delivery Proof Lines (POD)")
_set_admin_labels(NexusRMAHeader, singular="Return Header (RMA)", plural="Return Headers (RMA)")
_set_admin_labels(NexusRMALine, singular="Return Line (RMA)", plural="Return Lines (RMA)")

_set_admin_labels(NexusInvoiceHeader, singular="Invoice Header", plural="Invoice Headers")
_set_admin_labels(NexusInvoiceLine, singular="Invoice Line", plural="Invoice Lines")

_set_admin_labels(NexusMatchingBundle, singular="Matching Bundle", plural="Matching Bundles")
_set_admin_labels(NexusMatchingLine, singular="Matching Line", plural="Matching Lines")

_set_admin_labels(NexusSupplierScorecard, singular="Supplier Scorecard", plural="Supplier Scorecards")

_set_admin_labels(NexusWorkflow, singular="Runtime Workflow", plural="Runtime Workflows")
_set_admin_labels(NexusPurchaseOrder, singular="Runtime Purchase Order", plural="Runtime Purchase Orders")
_set_admin_labels(
    NexusPurchaseOrderLineItem,
    singular="Runtime Purchase Order Line Item",
    plural="Runtime Purchase Order Line Items",
)


def _patch_nexus_admin_order():
    if getattr(admin.AdminSite, "_nexus_sequence_patch_applied", False):
        return

    original_get_app_list = admin.AdminSite.get_app_list
    model_rank = {name: index for index, name in enumerate(NEXUS_ADMIN_MODEL_ORDER)}

    def get_app_list(self, request, app_label=None):
        app_list = original_get_app_list(self, request, app_label)
        for app in app_list:
            if app.get("app_label") != "nexus_product":
                continue
            app["models"].sort(
                key=lambda model: (
                    model_rank.get(model["object_name"], len(model_rank)),
                    model["name"].lower(),
                )
            )
        return app_list

    admin.AdminSite.get_app_list = get_app_list
    admin.AdminSite._nexus_sequence_patch_applied = True


_patch_nexus_admin_order()


class NexusReadonlyTimestampsAdmin(admin.ModelAdmin):
    readonly_fields = ("created_at", "updated_at")


@admin.register(NexusWorkflow)
class NexusWorkflowAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("title", "workspace", "status", "created_by", "updated_at")
    list_filter = ("status", "workspace")
    search_fields = ("title", "workspace__name", "product_record__title")
    list_select_related = ("workspace", "created_by", "product_record")
    raw_id_fields = ("product_record",)


class NexusPurchaseOrderLineItemInline(admin.TabularInline):
    model = NexusPurchaseOrderLineItem
    extra = 0
    readonly_fields = ("created_at", "updated_at")


@admin.register(NexusPurchaseOrder)
class NexusPurchaseOrderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("po_number", "vendor_name", "product_record", "uploaded_document", "total_amount", "total_currency", "updated_at")
    list_filter = ("workspace", "total_currency", "updated_at")
    search_fields = ("po_number", "vendor_name", "product_record__title", "uploaded_document__name")
    list_select_related = ("workspace", "workflow", "product_record", "uploaded_document")
    raw_id_fields = ("workflow", "product_record", "uploaded_document")
    inlines = [NexusPurchaseOrderLineItemInline]


@admin.register(NexusPurchaseOrderLineItem)
class NexusPurchaseOrderLineItemAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("purchase_order", "position", "line_number", "part_number", "quantity", "unit_price", "extended_amount")
    search_fields = ("purchase_order__po_number", "part_number", "description")
    list_select_related = ("purchase_order",)
    raw_id_fields = ("purchase_order",)


@admin.register(NexusSupplier)
class NexusSupplierAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("supplier_code", "name", "workspace", "currency", "status", "updated_at")
    list_filter = ("workspace", "status", "currency")
    search_fields = ("supplier_code", "name", "contact_email")
    list_select_related = ("workspace", "currency")


@admin.register(NexusMaterial)
class NexusMaterialAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("material_code", "description", "workspace", "category", "uom", "status")
    list_filter = ("workspace", "category", "status")
    search_fields = ("material_code", "description")
    list_select_related = ("workspace", "uom")


@admin.register(NexusQuotationHeader)
class NexusQuotationHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("quote_number", "workspace", "supplier", "currency", "issue_date", "status")
    list_filter = ("workspace", "status", "currency")
    search_fields = ("quote_number", "supplier__name")
    list_select_related = ("workspace", "supplier", "currency")


@admin.register(NexusPOHeader)
class NexusPOHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("po_number", "workspace", "supplier", "workflow", "currency", "expected_delivery", "status")
    list_filter = ("workspace", "status", "currency")
    search_fields = ("po_number", "supplier__name")
    list_select_related = ("workspace", "supplier", "workflow", "currency", "quote")
    raw_id_fields = ("workflow", "quote")


@admin.register(NexusInvoiceHeader)
class NexusInvoiceHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("invoice_number", "workspace", "po", "supplier", "invoice_date", "payment_status")
    list_filter = ("workspace", "payment_status", "currency")
    search_fields = ("invoice_number", "po__po_number", "supplier__name")
    list_select_related = ("workspace", "po", "supplier", "currency")


@admin.register(NexusGRNHeader)
class NexusGRNHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("grn_number", "workspace", "po", "receipt_date", "warehouse_location", "status")
    list_filter = ("workspace", "status")
    search_fields = ("grn_number", "po__po_number")
    list_select_related = ("workspace", "po")


@admin.register(NexusBOLHeader)
class NexusBOLHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("bol_number", "workspace", "po", "ship_date", "carrier", "status")
    list_filter = ("workspace", "status")
    search_fields = ("bol_number", "po__po_number", "carrier")
    list_select_related = ("workspace", "po")


@admin.register(NexusPODHeader)
class NexusPODHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("id", "workspace", "bol", "grn", "delivery_date", "delivery_status")
    list_filter = ("workspace", "delivery_status")
    search_fields = ("bol__bol_number", "grn__grn_number", "signed_by")
    list_select_related = ("workspace", "bol", "grn")


@admin.register(NexusRMAHeader)
class NexusRMAHeaderAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("rma_number", "workspace", "po", "grn", "raised_date", "status")
    list_filter = ("workspace", "status")
    search_fields = ("rma_number", "po__po_number", "grn__grn_number")
    list_select_related = ("workspace", "po", "grn")


@admin.register(NexusMatchingBundle)
class NexusMatchingBundleAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("po", "workspace", "match_type", "match_status", "last_updated")
    list_filter = ("workspace", "match_type", "match_status")
    search_fields = ("po__po_number", "created_by")
    list_select_related = ("workspace", "po")


@admin.register(NexusSupplierScorecard)
class NexusSupplierScorecardAdmin(NexusReadonlyTimestampsAdmin):
    list_display = ("supplier", "workspace", "period", "on_time_rate", "quality_score", "fill_rate")
    list_filter = ("workspace", "period")
    search_fields = ("supplier__name", "period")
    list_select_related = ("workspace", "supplier")


admin.site.register(NexusUnitOfMeasure, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusCurrency, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusQuotationLine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusPOLine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusPOLineSchedule, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusInvoiceLine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusGRNLine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusBOLLine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusPODLine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusRMALine, NexusReadonlyTimestampsAdmin)
admin.site.register(NexusMatchingLine, NexusReadonlyTimestampsAdmin)
