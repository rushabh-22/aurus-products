# Nexus Schema README

This document describes the Nexus database schema implemented in `products.modules.nexus`.

It covers two layers:

1. The normalized Nexus procurement schema from `nexus_er_schema2.docx`
2. The existing Nexus workflow and extracted purchase order models that still support the current ingestion flow

## Schema Groups

### Legacy Workflow / Extraction Layer

These models existed before the full normalized schema and are still used by the current ingestion pipeline:

| Model | Purpose |
| --- | --- |
| `NexusWorkflow` | Product-level workflow anchored to `Workspace` and `ProductRecord` |
| `NexusPurchaseOrder` | Extracted purchase order payload from uploaded documents |
| `NexusPurchaseOrderLineItem` | Line items for the extracted purchase order record |

### Normalized Master Data

| Model | DB Table | Purpose |
| --- | --- | --- |
| `NexusSupplier` | `nexus_supplier` | Supplier master |
| `NexusMaterial` | `nexus_material` | Material / SKU master |
| `NexusUnitOfMeasure` | `nexus_unit_of_measure` | Reference UOM list |
| `NexusCurrency` | `nexus_currency` | Reference currency list |

### Normalized Document Tables

| Model | DB Table | Purpose |
| --- | --- | --- |
| `NexusQuotationHeader` | `nexus_quotation_header` | Supplier quote header |
| `NexusQuotationLine` | `nexus_quotation_line` | Supplier quote lines |
| `NexusPOHeader` | `nexus_po_header` | Purchase order header |
| `NexusPOLine` | `nexus_po_line` | Purchase order lines |
| `NexusPOLineSchedule` | `nexus_po_line_schedule` | Split schedules for PO lines |
| `NexusInvoiceHeader` | `nexus_invoice_header` | Supplier invoice header |
| `NexusInvoiceLine` | `nexus_invoice_line` | Supplier invoice lines |
| `NexusGRNHeader` | `nexus_grn_header` | Goods receipt note header |
| `NexusGRNLine` | `nexus_grn_line` | Goods receipt lines |
| `NexusBOLHeader` | `nexus_bol_header` | Bill of lading header |
| `NexusBOLLine` | `nexus_bol_line` | Bill of lading lines |
| `NexusPODHeader` | `nexus_pod_header` | Proof of delivery header |
| `NexusPODLine` | `nexus_pod_line` | Proof of delivery lines |
| `NexusRMAHeader` | `nexus_rma_header` | Return material authorization header |
| `NexusRMALine` | `nexus_rma_line` | Return material authorization lines |

### Matching / Analytics

| Model | DB Table | Purpose |
| --- | --- | --- |
| `NexusMatchingBundle` | `nexus_matching_bundle` | One bundle per PO for 2-way / 3-way / 4-way matching |
| `NexusMatchingLine` | `nexus_matching_line` | Line-level reconciliation records |
| `NexusSupplierScorecard` | `nexus_supplier_scorecard` | Supplier KPI rollups by period |

## Relationship Diagram

```mermaid
erDiagram
    WORKSPACE ||--o{ NEXUS_WORKFLOW : scopes
    PRODUCT_RECORD ||--|| NEXUS_WORKFLOW : anchors
    NEXUS_WORKFLOW ||--o{ NEXUS_PURCHASE_ORDER : extracts
    PRODUCT_RECORD ||--o{ NEXUS_PURCHASE_ORDER : owns
    NEXUS_PURCHASE_ORDER ||--o{ NEXUS_PURCHASE_ORDER_LINE_ITEM : contains

    WORKSPACE ||--o{ NEXUS_SUPPLIER : owns
    WORKSPACE ||--o{ NEXUS_MATERIAL : owns
    WORKSPACE ||--o{ NEXUS_QUOTATION_HEADER : owns
    WORKSPACE ||--o{ NEXUS_PO_HEADER : owns
    WORKSPACE ||--o{ NEXUS_INVOICE_HEADER : owns
    WORKSPACE ||--o{ NEXUS_GRN_HEADER : owns
    WORKSPACE ||--o{ NEXUS_BOL_HEADER : owns
    WORKSPACE ||--o{ NEXUS_POD_HEADER : owns
    WORKSPACE ||--o{ NEXUS_RMA_HEADER : owns
    WORKSPACE ||--o{ NEXUS_MATCHING_BUNDLE : owns
    WORKSPACE ||--o{ NEXUS_SUPPLIER_SCORECARD : owns

    NEXUS_CURRENCY ||--o{ NEXUS_SUPPLIER : defaults
    NEXUS_CURRENCY ||--o{ NEXUS_QUOTATION_HEADER : denominates
    NEXUS_CURRENCY ||--o{ NEXUS_PO_HEADER : denominates
    NEXUS_CURRENCY ||--o{ NEXUS_INVOICE_HEADER : denominates

    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_MATERIAL : base_uom
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_QUOTATION_LINE : used_in
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_PO_LINE : used_in
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_INVOICE_LINE : used_in
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_GRN_LINE : used_in
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_BOL_LINE : used_in
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_POD_LINE : used_in
    NEXUS_UNIT_OF_MEASURE ||--o{ NEXUS_RMA_LINE : used_in

    NEXUS_SUPPLIER ||--o{ NEXUS_QUOTATION_HEADER : provides
    NEXUS_SUPPLIER ||--o{ NEXUS_PO_HEADER : receives
    NEXUS_SUPPLIER ||--o{ NEXUS_INVOICE_HEADER : invoices
    NEXUS_SUPPLIER ||--o{ NEXUS_SUPPLIER_SCORECARD : tracked_by

    NEXUS_MATERIAL ||--o{ NEXUS_QUOTATION_LINE : quoted
    NEXUS_MATERIAL ||--o{ NEXUS_PO_LINE : ordered
    NEXUS_MATERIAL ||--o{ NEXUS_INVOICE_LINE : invoiced
    NEXUS_MATERIAL ||--o{ NEXUS_GRN_LINE : received
    NEXUS_MATERIAL ||--o{ NEXUS_BOL_LINE : shipped
    NEXUS_MATERIAL ||--o{ NEXUS_POD_LINE : delivered
    NEXUS_MATERIAL ||--o{ NEXUS_RMA_LINE : returned

    NEXUS_QUOTATION_HEADER ||--o{ NEXUS_QUOTATION_LINE : contains
    NEXUS_QUOTATION_HEADER o|--o{ NEXUS_PO_HEADER : converts_to

    NEXUS_WORKFLOW o|--o{ NEXUS_PO_HEADER : groups
    NEXUS_PO_HEADER ||--o{ NEXUS_PO_LINE : contains
    NEXUS_PO_LINE ||--o{ NEXUS_PO_LINE_SCHEDULE : schedules

    NEXUS_PO_HEADER ||--o{ NEXUS_INVOICE_HEADER : generates
    NEXUS_INVOICE_HEADER ||--o{ NEXUS_INVOICE_LINE : contains
    NEXUS_PO_LINE ||--o{ NEXUS_INVOICE_LINE : matched_to

    NEXUS_PO_HEADER ||--o{ NEXUS_GRN_HEADER : received_in
    NEXUS_GRN_HEADER ||--o{ NEXUS_GRN_LINE : contains
    NEXUS_PO_LINE ||--o{ NEXUS_GRN_LINE : received_against

    NEXUS_PO_HEADER ||--o{ NEXUS_BOL_HEADER : shipped_in
    NEXUS_BOL_HEADER ||--o{ NEXUS_BOL_LINE : contains
    NEXUS_PO_LINE ||--o{ NEXUS_BOL_LINE : shipped_against

    NEXUS_BOL_HEADER ||--|| NEXUS_POD_HEADER : confirmed_by
    NEXUS_GRN_HEADER ||--|| NEXUS_POD_HEADER : linked_to
    NEXUS_POD_HEADER ||--o{ NEXUS_POD_LINE : contains
    NEXUS_BOL_LINE ||--o{ NEXUS_POD_LINE : delivered_as

    NEXUS_PO_HEADER ||--o{ NEXUS_RMA_HEADER : spawns
    NEXUS_GRN_HEADER ||--o{ NEXUS_RMA_HEADER : triggers
    NEXUS_RMA_HEADER ||--o{ NEXUS_RMA_LINE : contains
    NEXUS_GRN_LINE ||--o{ NEXUS_RMA_LINE : returned_from

    NEXUS_PO_HEADER ||--|| NEXUS_MATCHING_BUNDLE : anchors
    NEXUS_MATCHING_BUNDLE ||--o{ NEXUS_MATCHING_LINE : reconciles
    NEXUS_PO_LINE ||--o{ NEXUS_MATCHING_LINE : compared
    NEXUS_INVOICE_LINE o|--o{ NEXUS_MATCHING_LINE : compared
    NEXUS_GRN_LINE o|--o{ NEXUS_MATCHING_LINE : compared
    NEXUS_POD_LINE o|--o{ NEXUS_MATCHING_LINE : compared
```

## Connection Summary

### Legacy Workflow / Extraction Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusWorkflow.workspace` | `Workspace` | many-to-one | Workflow belongs to one workspace |
| `NexusWorkflow.product_record` | `ProductRecord` | one-to-one | One product record anchors one workflow |
| `NexusPurchaseOrder.workflow` | `NexusWorkflow` | many-to-one | Extracted POs are grouped under a workflow |
| `NexusPurchaseOrder.product_record` | `ProductRecord` | many-to-one | Preserves product-level linkage |
| `NexusPurchaseOrder.uploaded_document` | `UploadedDocument` | one-to-one | One extracted PO per uploaded document |
| `NexusPurchaseOrderLineItem.purchase_order` | `NexusPurchaseOrder` | many-to-one | Extracted PO lines |

### Master Data Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusSupplier.currency` | `NexusCurrency` | many-to-one | Supplier default trading currency |
| `NexusMaterial.uom` | `NexusUnitOfMeasure` | many-to-one | Base UOM for the material |
| `NexusSupplier.workspace` | `Workspace` | many-to-one | Suppliers are workspace-scoped |
| `NexusMaterial.workspace` | `Workspace` | many-to-one | Materials are workspace-scoped |

### Quotation Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusQuotationHeader.supplier` | `NexusSupplier` | many-to-one | A supplier provides many quotations |
| `NexusQuotationHeader.currency` | `NexusCurrency` | many-to-one | Currency of the quotation |
| `NexusQuotationLine.quote` | `NexusQuotationHeader` | many-to-one | A quote header contains many lines |
| `NexusQuotationLine.material` | `NexusMaterial` | many-to-one | Material being quoted |
| `NexusQuotationLine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM used in quote line |

### Purchase Order Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusPOHeader.workflow` | `NexusWorkflow` | many-to-one, nullable | Optional link back to the Nexus workflow |
| `NexusPOHeader.supplier` | `NexusSupplier` | many-to-one | One supplier can be on many POs |
| `NexusPOHeader.quote` | `NexusQuotationHeader` | many-to-one, nullable | PO may be converted from a quote |
| `NexusPOHeader.currency` | `NexusCurrency` | many-to-one | Currency of the PO |
| `NexusPOLine.po` | `NexusPOHeader` | many-to-one | One PO contains many PO lines |
| `NexusPOLine.material` | `NexusMaterial` | many-to-one | Material ordered on the line |
| `NexusPOLine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM used on the PO line |
| `NexusPOLineSchedule.po_line` | `NexusPOLine` | many-to-one | One PO line can have many delivery schedules |

### Invoice Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusInvoiceHeader.po` | `NexusPOHeader` | many-to-one | One PO can generate many invoices |
| `NexusInvoiceHeader.supplier` | `NexusSupplier` | many-to-one | Supplier issuing the invoice |
| `NexusInvoiceHeader.currency` | `NexusCurrency` | many-to-one | Currency of the invoice |
| `NexusInvoiceLine.invoice` | `NexusInvoiceHeader` | many-to-one | One invoice contains many lines |
| `NexusInvoiceLine.po_line` | `NexusPOLine` | many-to-one | Invoice line maps to a PO line |
| `NexusInvoiceLine.material` | `NexusMaterial` | many-to-one | Material on invoice line |
| `NexusInvoiceLine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM on invoice line |

### GRN Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusGRNHeader.po` | `NexusPOHeader` | many-to-one | One PO can be received across many GRNs |
| `NexusGRNLine.grn` | `NexusGRNHeader` | many-to-one | One GRN contains many lines |
| `NexusGRNLine.po_line` | `NexusPOLine` | many-to-one | GRN line maps to a PO line |
| `NexusGRNLine.material` | `NexusMaterial` | many-to-one | Material received |
| `NexusGRNLine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM received |

### BOL Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusBOLHeader.po` | `NexusPOHeader` | many-to-one | One PO can ship across many BOLs |
| `NexusBOLLine.bol` | `NexusBOLHeader` | many-to-one | One BOL contains many lines |
| `NexusBOLLine.po_line` | `NexusPOLine` | many-to-one | BOL line maps to a PO line |
| `NexusBOLLine.material` | `NexusMaterial` | many-to-one | Material shipped |
| `NexusBOLLine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM shipped |

### POD Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusPODHeader.bol` | `NexusBOLHeader` | one-to-one | One BOL is confirmed by one POD |
| `NexusPODHeader.grn` | `NexusGRNHeader` | one-to-one | One GRN is linked to one POD |
| `NexusPODLine.pod` | `NexusPODHeader` | many-to-one | One POD contains many lines |
| `NexusPODLine.bol_line` | `NexusBOLLine` | many-to-one | POD line ties to shipped line |
| `NexusPODLine.material` | `NexusMaterial` | many-to-one | Material delivered |
| `NexusPODLine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM delivered |

### RMA Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusRMAHeader.po` | `NexusPOHeader` | many-to-one | One PO can spawn many RMAs |
| `NexusRMAHeader.grn` | `NexusGRNHeader` | many-to-one | One GRN can trigger many RMAs |
| `NexusRMALine.rma` | `NexusRMAHeader` | many-to-one | One RMA contains many lines |
| `NexusRMALine.grn_line` | `NexusGRNLine` | many-to-one | Returned line points to the received line |
| `NexusRMALine.material` | `NexusMaterial` | many-to-one | Material returned |
| `NexusRMALine.uom` | `NexusUnitOfMeasure` | many-to-one | UOM returned |

### Matching Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusMatchingBundle.po` | `NexusPOHeader` | one-to-one | One matching bundle per PO |
| `NexusMatchingLine.bundle` | `NexusMatchingBundle` | many-to-one | Bundle contains many reconciliation lines |
| `NexusMatchingLine.po_line` | `NexusPOLine` | many-to-one | Required anchor line for matching |
| `NexusMatchingLine.invoice_line` | `NexusInvoiceLine` | many-to-one, nullable | Used in 2-way / 3-way / 4-way matching |
| `NexusMatchingLine.grn_line` | `NexusGRNLine` | many-to-one, nullable | Used in 3-way / 4-way matching |
| `NexusMatchingLine.pod_line` | `NexusPODLine` | many-to-one, nullable | Used in 4-way matching |

### Scorecard Connections

| From | To | Cardinality | Notes |
| --- | --- | --- | --- |
| `NexusSupplierScorecard.supplier` | `NexusSupplier` | many-to-one | One supplier has many period scorecards |

## Important Uniqueness Rules

These constraints are defined in the schema:

- `NexusSupplier`: unique on `workspace + supplier_code`
- `NexusMaterial`: unique on `workspace + material_code`
- `NexusQuotationLine`: unique on `quote + line_number`
- `NexusPOLine`: unique on `po + line_number`
- `NexusPOLineSchedule`: unique on `po_line + schedule_number`
- `NexusInvoiceLine`: unique on `invoice + line_number`
- `NexusGRNLine`: unique on `grn + line_number`
- `NexusBOLLine`: unique on `bol + line_number`
- `NexusPODLine`: unique on `pod + line_number`
- `NexusRMALine`: unique on `rma + line_number`
- `NexusMatchingBundle`: one-to-one with `NexusPOHeader`
- `NexusSupplierScorecard`: unique on `workspace + supplier + period`

## Implementation Notes

- The normalized 22-table Nexus schema is implemented in `models.py`.
- The migration that creates those tables is `0004_nexuscurrency_nexusunitofmeasure_nexusbolheader_and_more.py`.
- The older `NexusWorkflow` and `NexusPurchaseOrder` extraction tables still exist because the current ingestion flow still uses them.
- The normalized schema is ready for future ingestion and reconciliation logic, but automatic population of every normalized table has not been added yet.
