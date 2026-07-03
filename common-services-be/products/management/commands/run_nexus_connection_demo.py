import json
from datetime import date
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from accounts.models import Role
from documents.models import DocumentType, ProcessingTask, UploadedDocument
from products.models import Product, ProductRecord, UserProductRoleAssignment, WorkspaceProduct
from products.modules.nexus.document_adapter import apply_document_result
from products.modules.nexus.models import (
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
    NexusQuotationHeader,
    NexusQuotationLine,
    NexusRMAHeader,
    NexusRMALine,
    NexusSupplier,
    NexusSupplierScorecard,
    NexusUnitOfMeasure,
    NexusWorkflow,
)
from products.registry import get_ingestion_record_hook
from products.services import resolve_workspace_product_access
from workspaces.models import Workspace, WorkspaceMembership


def _normalize_demo_key(value):
    cleaned = "".join(char.lower() if char.isalnum() else "-" for char in str(value or "").strip())
    cleaned = "-".join(part for part in cleaned.split("-") if part)
    return cleaned[:40]


def _purchase_order_payload():
    return {
        "po_title": "Hot Rolled Steel Coil Procurement",
        "po_number": "PO-NEXUS-DEMO-100",
        "quote_ref": "QT-NEXUS-DEMO-100",
        "date_issued": "2026-04-02",
        "company_name": "Northwind Manufacturing",
        "company_address": "100 Industrial Ave, Houston, TX",
        "company_phone": "+1-713-555-0100",
        "company_website": "https://example.com/northwind",
        "company_ein": "12-3456789",
        "vendor_name": "Acme Supply",
        "vendor_id": "SUP-NEXUS-DEMO",
        "vendor_address": "425 Harbor Road, Long Beach, CA",
        "vendor_phone": "+1-562-555-0101",
        "vendor_email": "ops@acme.test",
        "ship_to_name": "Northwind Warehouse",
        "ship_to_address": "500 Warehouse Blvd, Dallas, TX",
        "ship_to_attention": "Receiving Team",
        "bill_to_name": "Northwind AP",
        "bill_to_department": "Accounts Payable",
        "bill_to_address": "100 Industrial Ave, Houston, TX",
        "line_items": [
            {
                "line_number": 1,
                "part_number": "MAT-NEXUS-DEMO-100",
                "description": "Hot rolled steel coil",
                "quantity": "10.0000",
                "uom": "EA",
                "unit_price": "25.5000",
                "extended_amount": "255.00",
            }
        ],
        "order_meta": {
            "buyer_name": "Maya Buyer",
            "requisitioner_name": "Rohan Requestor",
            "payment_terms": "Net 30",
            "incoterms": "DDP",
            "required_delivery_date": "2026-04-15",
            "currency": "USD",
        },
        "subtotal": "255.00",
        "freight_amount": "0.00",
        "tax_rate": "0.00",
        "tax_amount": "0.00",
        "total_amount": "255.00",
        "total_currency": "USD",
        "special_instructions": "Deliver to dock door 3.",
        "authorized_by": "Jordan Approver",
        "authorization_date": "2026-04-02",
        "authorized_by_title": "Procurement Manager",
    }


class NexusConnectionDemoRunner:
    def __init__(self, *, stdout, style, demo_key, output_path):
        self.stdout = stdout
        self.style = style
        self.demo_key = demo_key
        self.output_path = Path(output_path)
        self.payload = _purchase_order_payload()
        self.report = {
            "demo_key": demo_key,
            "status": "running",
            "generated_at": timezone.now().isoformat(),
            "payload": self.payload,
            "actors": {},
            "runtime_chain": {},
            "normalized_chain": {},
            "proofs": [],
        }

    def write_report(self):
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
        self.output_path.write_text(json.dumps(self.report, indent=2), encoding="utf-8")

    def run(self):
        self._seed_baseline()
        self._bootstrap_workspace_access()
        self._build_runtime_chain()
        self._build_normalized_chain()
        self._validate_connections()
        self.report["status"] = "completed"
        self.write_report()

    def _seed_baseline(self):
        call_command("seed_platform_baseline", verbosity=0)
        self.stdout.write(self.style.SUCCESS("Seeded platform baseline data"))

    def _bootstrap_workspace_access(self):
        User = get_user_model()
        email = f"nexus.demo+{self.demo_key}@demo.local"
        password = "Demo12345!"
        self.user, _ = User.objects.get_or_create(
            email=email,
            defaults={
                "username": email,
                "first_name": "Nexus",
                "last_name": "Demo",
                "is_staff": True,
            },
        )
        self.user.username = email
        self.user.first_name = "Nexus"
        self.user.last_name = "Demo"
        self.user.is_staff = True
        self.user.set_password(password)
        self.user.save()

        workspace_slug = f"nexus-connection-demo-{self.demo_key}"
        self.workspace, _ = Workspace.objects.update_or_create(
            slug=workspace_slug,
            defaults={
                "name": f"Nexus Connection Demo {self.demo_key}",
                "status": "active",
                "metadata": {"source": "run_nexus_connection_demo"},
                "created_by": self.user,
            },
        )
        self.membership, _ = WorkspaceMembership.objects.update_or_create(
            user=self.user,
            workspace=self.workspace,
            defaults={"membership_type": "owner", "is_active": True},
        )

        self.product = Product.objects.get(slug="nexus")
        self.workspace_product, _ = WorkspaceProduct.objects.update_or_create(
            workspace=self.workspace,
            product=self.product,
            defaults={
                "is_enabled": True,
                "config": {"source": "run_nexus_connection_demo"},
                "created_by": self.user,
            },
        )
        self.role = Role.objects.filter(product=self.product, name="nexus_admin").first()
        if self.role is None:
            self.role, _ = Role.objects.get_or_create(
                product=self.product,
                name="nexus_admin",
                defaults={"code": "nexus-admin", "priority": 10, "is_seed": True},
            )
        self.role_assignment, _ = UserProductRoleAssignment.objects.update_or_create(
            user=self.user,
            workspace=self.workspace,
            product=self.product,
            role=self.role,
            defaults={"is_active": True},
        )
        self.product_access = resolve_workspace_product_access(
            user=self.user,
            workspace_id=self.workspace.id,
            product_slug="nexus",
            require_enabled=True,
            require_live_access=True,
        )

        self.report["actors"] = {
            "user": {
                "id": str(self.user.id),
                "email": self.user.email,
                "password": password,
            },
            "workspace": {
                "id": str(self.workspace.id),
                "slug": self.workspace.slug,
                "name": self.workspace.name,
            },
            "product": {
                "id": str(self.product.id),
                "slug": self.product.slug,
                "name": self.product.name,
            },
            "workspace_membership": {
                "id": str(self.membership.id),
                "membership_type": self.membership.membership_type,
            },
            "workspace_product": {
                "id": str(self.workspace_product.id),
                "is_enabled": self.workspace_product.is_enabled,
            },
            "role_assignment": {
                "id": str(self.role_assignment.id),
                "role_name": self.role.name,
            },
        }

    def _build_runtime_chain(self):
        title = "Nexus PDF Intake Demo"
        external_ref = f"NX-CONN-{self.demo_key.upper()}"
        hook = get_ingestion_record_hook(self.product.slug)
        if hook is None:
            raise CommandError("Nexus ingestion hook is not registered.")

        self.product_record = (
            ProductRecord.objects.filter(
                workspace=self.workspace,
                product=self.product,
                external_ref=external_ref,
            )
            .select_related("nexus_workflow")
            .first()
        )
        if self.product_record is None or not hasattr(self.product_record, "nexus_workflow"):
            self.product_record = hook(
                workspace=self.workspace,
                product=self.product,
                user=self.user,
                title=title,
                external_ref=external_ref,
            )

        self.product_record.title = title
        self.product_record.status = "active"
        self.product_record.created_by = self.user
        self.product_record.metadata = {"source": "run_nexus_connection_demo"}
        self.product_record.save(update_fields=["title", "status", "created_by", "metadata", "updated_at"])

        self.workflow = self.product_record.nexus_workflow
        self.workflow.title = title
        self.workflow.status = "active"
        self.workflow.data = {"source": "run_nexus_connection_demo"}
        self.workflow.created_by = self.user
        self.workflow.save(update_fields=["title", "status", "data", "created_by", "updated_at"])

        document_type = DocumentType.objects.filter(name="Purchase Order").first()
        if document_type is None:
            document_type = DocumentType.objects.create(name="Purchase Order", model="purchase-order")

        task_file_url = f"https://example.com/nexus-{self.demo_key}-purchase-order.pdf"
        self.processing_task, _ = ProcessingTask.objects.update_or_create(
            workspace=self.workspace,
            product=self.product,
            product_record=self.product_record,
            file_url=task_file_url,
            defaults={
                "created_by": self.user,
                "remote_task_id": f"nexus-remote-{self.demo_key}",
                "idempotency_key": f"nexus-demo-task-{self.demo_key}",
                "request_payload": {"source": "run_nexus_connection_demo"},
                "callback_token": f"nexus-demo-callback-{self.demo_key}",
                "remote_status": "completed",
                "status": "completed",
                "requested_document_type": "Purchase Order",
                "detected_document_type": "Purchase Order",
                "result_data": self.payload,
                "raw_result_data": self.payload,
                "processing_time": 1.25,
                "completed_at": timezone.now(),
            },
        )

        self.uploaded_document, _ = UploadedDocument.objects.update_or_create(
            workspace=self.workspace,
            product_record=self.product_record,
            name=f"nexus-demo-{self.demo_key}-purchase-order.pdf",
            defaults={
                "task": self.processing_task,
                "uploaded_by": self.user,
                "file_url": task_file_url,
                "source_file_url": task_file_url,
                "file_size_bytes": 4096,
                "storage_provider": "passthrough",
                "source_system": "demo",
                "external_source_id": f"nexus-demo-pdf-{self.demo_key}",
                "source_metadata": {
                    "source": "run_nexus_connection_demo",
                    "file_format": "pdf",
                },
                "document_type": document_type,
                "status": "completed",
                "validated_status": "approved",
                "notes": "Synthetic purchase order used for Django connection proof.",
                "extracted_payload": self.payload,
                "raw_extracted_payload": self.payload,
                "upload_batch_id": f"nexus-demo-batch-{self.demo_key}",
                "upload_batch_size": 1,
            },
        )

        apply_document_result(self.uploaded_document, normalized_payload=self.payload)
        self.workflow.refresh_from_db()
        self.product_record.refresh_from_db()

        self.runtime_purchase_order = NexusPurchaseOrder.objects.get(uploaded_document=self.uploaded_document)
        self.runtime_line_items = list(self.runtime_purchase_order.line_items.order_by("position", "line_number"))

        self.report["runtime_chain"] = {
            "ingestion_hook": hook.__name__,
            "product_record": {
                "id": str(self.product_record.id),
                "external_ref": self.product_record.external_ref,
                "title": self.product_record.title,
                "status": self.product_record.status,
            },
            "workflow": {
                "id": str(self.workflow.id),
                "title": self.workflow.title,
                "status": self.workflow.status,
            },
            "processing_task": {
                "id": str(self.processing_task.id),
                "status": self.processing_task.status,
            },
            "uploaded_document": {
                "id": str(self.uploaded_document.id),
                "name": self.uploaded_document.name,
                "document_type": getattr(self.uploaded_document.document_type, "name", None),
            },
            "runtime_purchase_order": {
                "id": str(self.runtime_purchase_order.id),
                "po_number": self.runtime_purchase_order.po_number,
                "vendor_name": self.runtime_purchase_order.vendor_name,
                "line_item_count": len(self.runtime_line_items),
            },
            "runtime_purchase_order_lines": [
                {
                    "id": str(line_item.id),
                    "line_number": line_item.line_number,
                    "part_number": line_item.part_number,
                    "quantity": str(line_item.quantity) if line_item.quantity is not None else None,
                    "extended_amount": (
                        str(line_item.extended_amount) if line_item.extended_amount is not None else None
                    ),
                }
                for line_item in self.runtime_line_items
            ],
            "workflow_document_keys": list((self.workflow.data or {}).get("documents", {}).keys()),
        }

    def _build_normalized_chain(self):
        self.uom, _ = NexusUnitOfMeasure.objects.update_or_create(
            uom_code="EA",
            defaults={"description": "Each"},
        )
        self.currency, _ = NexusCurrency.objects.update_or_create(
            currency_code="USD",
            defaults={"currency_name": "US Dollar", "exchange_rate": "1.000000"},
        )
        self.supplier, _ = NexusSupplier.objects.update_or_create(
            workspace=self.workspace,
            supplier_code="SUP-NEXUS-DEMO",
            defaults={
                "name": "Acme Supply",
                "country": "US",
                "contact_email": "ops@acme.test",
                "payment_terms": "Net 30",
                "currency": self.currency,
                "status": "Active",
            },
        )
        self.material, _ = NexusMaterial.objects.update_or_create(
            workspace=self.workspace,
            material_code="MAT-NEXUS-DEMO-100",
            defaults={
                "description": "Hot rolled steel coil",
                "category": "Metals",
                "uom": self.uom,
                "unit_price": "25.5000",
                "status": "Active",
            },
        )

        self.quote, _ = NexusQuotationHeader.objects.update_or_create(
            workspace=self.workspace,
            quote_number="QT-NEXUS-DEMO-100",
            defaults={
                "supplier": self.supplier,
                "issue_date": date(2026, 4, 1),
                "valid_until": date(2026, 4, 30),
                "currency": self.currency,
                "total_value": "255.00",
                "status": "Accepted",
            },
        )
        self.quote_line, _ = NexusQuotationLine.objects.update_or_create(
            quote=self.quote,
            line_number=1,
            defaults={
                "material": self.material,
                "quantity": "10.0000",
                "uom": self.uom,
                "unit_price": "25.5000",
                "line_value": "255.00",
                "notes": "Synthetic demo quote line",
            },
        )

        self.po_header, _ = NexusPOHeader.objects.update_or_create(
            workspace=self.workspace,
            po_number=self.payload["po_number"],
            defaults={
                "workflow": self.workflow,
                "supplier": self.supplier,
                "quote": self.quote,
                "issue_date": date(2026, 4, 2),
                "expected_delivery": date(2026, 4, 15),
                "currency": self.currency,
                "total_value": "255.00",
                "incoterms": "DDP",
                "status": "Issued",
            },
        )
        self.po_line, _ = NexusPOLine.objects.update_or_create(
            po=self.po_header,
            line_number=1,
            defaults={
                "material": self.material,
                "quantity_ordered": "10.0000",
                "uom": self.uom,
                "unit_price": "25.5000",
                "line_value": "255.00",
                "delivery_address": "Northwind Warehouse Dock 3",
                "status": "Open",
            },
        )
        self.schedule, _ = NexusPOLineSchedule.objects.update_or_create(
            po_line=self.po_line,
            schedule_number=1,
            defaults={
                "scheduled_date": date(2026, 4, 15),
                "scheduled_qty": "10.0000",
                "status": "Pending",
            },
        )

        self.invoice, _ = NexusInvoiceHeader.objects.update_or_create(
            workspace=self.workspace,
            invoice_number="INV-NEXUS-DEMO-100",
            defaults={
                "po": self.po_header,
                "supplier": self.supplier,
                "invoice_date": date(2026, 4, 10),
                "due_date": date(2026, 5, 10),
                "currency": self.currency,
                "total_amount": "255.00",
                "tax_amount": "0.00",
                "payment_status": "Unpaid",
            },
        )
        self.invoice_line, _ = NexusInvoiceLine.objects.update_or_create(
            invoice=self.invoice,
            line_number=1,
            defaults={
                "po_line": self.po_line,
                "material": self.material,
                "quantity_invoiced": "10.0000",
                "uom": self.uom,
                "unit_price": "25.5000",
                "line_amount": "255.00",
            },
        )

        self.grn, _ = NexusGRNHeader.objects.update_or_create(
            workspace=self.workspace,
            grn_number="GRN-NEXUS-DEMO-100",
            defaults={
                "po": self.po_header,
                "receipt_date": date(2026, 4, 15),
                "warehouse_location": "WH-1",
                "received_by": "Receiving Team",
                "status": "Posted",
            },
        )
        self.grn_line, _ = NexusGRNLine.objects.update_or_create(
            grn=self.grn,
            line_number=1,
            defaults={
                "po_line": self.po_line,
                "material": self.material,
                "quantity_received": "10.0000",
                "quantity_accepted": "10.0000",
                "quantity_rejected": "0.0000",
                "uom": self.uom,
                "batch_number": "LOT-1",
                "rejection_reason": "",
            },
        )

        self.bol, _ = NexusBOLHeader.objects.update_or_create(
            workspace=self.workspace,
            bol_number="BOL-NEXUS-DEMO-100",
            defaults={
                "po": self.po_header,
                "ship_date": date(2026, 4, 12),
                "carrier": "Demo Carrier",
                "vessel_or_truck": "Truck-1",
                "origin_port": "Houston",
                "dest_port": "Dallas",
                "status": "Delivered",
            },
        )
        self.bol_line, _ = NexusBOLLine.objects.update_or_create(
            bol=self.bol,
            line_number=1,
            defaults={
                "po_line": self.po_line,
                "material": self.material,
                "quantity_shipped": "10.0000",
                "uom": self.uom,
                "gross_weight": "100.0000",
                "package_type": "Pallet",
                "container_number": "CONT-1",
            },
        )

        self.pod, _ = NexusPODHeader.objects.update_or_create(
            bol=self.bol,
            defaults={
                "workspace": self.workspace,
                "grn": self.grn,
                "delivery_date": date(2026, 4, 15),
                "signed_by": "Dock Lead",
                "delivery_status": "Complete",
                "notes": "Delivered in full",
            },
        )
        self.pod_line, _ = NexusPODLine.objects.update_or_create(
            pod=self.pod,
            line_number=1,
            defaults={
                "bol_line": self.bol_line,
                "material": self.material,
                "quantity_delivered": "10.0000",
                "uom": self.uom,
                "condition": "Good",
                "discrepancy_flag": False,
            },
        )

        self.rma, _ = NexusRMAHeader.objects.update_or_create(
            workspace=self.workspace,
            rma_number="RMA-NEXUS-DEMO-100",
            defaults={
                "po": self.po_header,
                "grn": self.grn,
                "raised_date": date(2026, 4, 20),
                "status": "Approved",
                "approved_by": "QA Lead",
            },
        )
        self.rma_line, _ = NexusRMALine.objects.update_or_create(
            rma=self.rma,
            line_number=1,
            defaults={
                "grn_line": self.grn_line,
                "material": self.material,
                "return_qty": "1.0000",
                "uom": self.uom,
                "reason_code": "DEFECTIVE",
                "disposition": "Replace",
            },
        )

        self.bundle, _ = NexusMatchingBundle.objects.update_or_create(
            po=self.po_header,
            defaults={
                "workspace": self.workspace,
                "match_type": "4-Way",
                "match_status": "Matched",
                "last_updated": timezone.now(),
                "created_by": self.user.email,
            },
        )
        self.match_line, _ = NexusMatchingLine.objects.update_or_create(
            bundle=self.bundle,
            po_line=self.po_line,
            defaults={
                "invoice_line": self.invoice_line,
                "grn_line": self.grn_line,
                "pod_line": self.pod_line,
                "variance_qty": "0.0000",
                "variance_amount": "0.00",
                "variance_flag": "None",
                "exception_code": "",
                "resolution_status": "Resolved",
            },
        )
        self.scorecard, _ = NexusSupplierScorecard.objects.update_or_create(
            workspace=self.workspace,
            supplier=self.supplier,
            period="2026-04",
            defaults={
                "on_time_rate": "100.00",
                "quality_score": "100.00",
                "lead_time_avg": "3.00",
                "variance_violations": 0,
                "total_pos": 1,
                "fill_rate": "100.00",
            },
        )

        self.report["normalized_chain"] = {
            "uom": {"code": self.uom.uom_code},
            "currency": {"code": self.currency.currency_code},
            "supplier": {"id": str(self.supplier.id), "supplier_code": self.supplier.supplier_code},
            "material": {"id": str(self.material.id), "material_code": self.material.material_code},
            "quotation": {"id": str(self.quote.id), "quote_number": self.quote.quote_number},
            "quotation_line": {"id": str(self.quote_line.id), "line_number": self.quote_line.line_number},
            "po_header": {"id": str(self.po_header.id), "po_number": self.po_header.po_number},
            "po_line": {"id": str(self.po_line.id), "line_number": self.po_line.line_number},
            "po_schedule": {"id": str(self.schedule.id), "schedule_number": self.schedule.schedule_number},
            "invoice": {"id": str(self.invoice.id), "invoice_number": self.invoice.invoice_number},
            "invoice_line": {"id": str(self.invoice_line.id), "line_number": self.invoice_line.line_number},
            "grn": {"id": str(self.grn.id), "grn_number": self.grn.grn_number},
            "grn_line": {"id": str(self.grn_line.id), "line_number": self.grn_line.line_number},
            "bol": {"id": str(self.bol.id), "bol_number": self.bol.bol_number},
            "bol_line": {"id": str(self.bol_line.id), "line_number": self.bol_line.line_number},
            "pod": {"id": str(self.pod.id)},
            "pod_line": {"id": str(self.pod_line.id), "line_number": self.pod_line.line_number},
            "rma": {"id": str(self.rma.id), "rma_number": self.rma.rma_number},
            "rma_line": {"id": str(self.rma_line.id), "line_number": self.rma_line.line_number},
            "matching_bundle": {"id": str(self.bundle.id), "match_type": self.bundle.match_type},
            "matching_line": {"id": str(self.match_line.id)},
            "scorecard": {"id": str(self.scorecard.id), "period": self.scorecard.period},
        }

    def _validate_connections(self):
        workflow_documents = (self.workflow.data or {}).get("documents", {})
        uploaded_doc_entry = workflow_documents.get(str(self.uploaded_document.id), {})
        proofs = [
            (
                "workspace membership grants workspace visibility",
                self.membership.workspace_id == self.workspace.id and self.membership.user_id == self.user.id,
            ),
            (
                "workspace product entitlement enables nexus in the workspace",
                self.workspace_product.workspace_id == self.workspace.id
                and self.workspace_product.product_id == self.product.id
                and self.workspace_product.is_enabled,
            ),
            (
                "user product role assignment grants live nexus access",
                self.role_assignment.user_id == self.user.id
                and self.role_assignment.workspace_id == self.workspace.id
                and self.role_assignment.product_id == self.product.id,
            ),
            (
                "resolve_workspace_product_access returns the same workspace and product",
                self.product_access.workspace.id == self.workspace.id
                and self.product_access.product.id == self.product.id,
            ),
            (
                "product record anchors the nexus workflow",
                self.workflow.product_record_id == self.product_record.id,
            ),
            (
                "uploaded document points back to the same product record",
                self.uploaded_document.product_record_id == self.product_record.id,
            ),
            (
                "workflow stores the uploaded document result json",
                uploaded_doc_entry.get("doc_type") == "Purchase Order"
                and uploaded_doc_entry.get("result", {}).get("po_number") == self.payload["po_number"],
            ),
            (
                "document adapter created a runtime purchase order linked to workflow and uploaded document",
                self.runtime_purchase_order.workflow_id == self.workflow.id
                and self.runtime_purchase_order.uploaded_document_id == self.uploaded_document.id,
            ),
            (
                "runtime purchase order line items were created from the extracted payload",
                len(self.runtime_line_items) == len(self.payload["line_items"]),
            ),
            (
                "normalized po header links back to the same nexus workflow",
                self.po_header.workflow_id == self.workflow.id,
            ),
            (
                "quotation line connects quote to material",
                self.quote_line.quote_id == self.quote.id and self.quote_line.material_id == self.material.id,
            ),
            (
                "po line and schedule connect to the normalized po header",
                self.po_line.po_id == self.po_header.id and self.schedule.po_line_id == self.po_line.id,
            ),
            (
                "invoice line connects invoice back to the po line",
                self.invoice_line.invoice_id == self.invoice.id and self.invoice_line.po_line_id == self.po_line.id,
            ),
            (
                "grn line connects receipt back to the po line",
                self.grn_line.grn_id == self.grn.id and self.grn_line.po_line_id == self.po_line.id,
            ),
            (
                "bol line connects shipment back to the po line",
                self.bol_line.bol_id == self.bol.id and self.bol_line.po_line_id == self.po_line.id,
            ),
            (
                "pod connects bol and grn, and pod line connects to the bol line",
                self.pod.bol_id == self.bol.id
                and self.pod.grn_id == self.grn.id
                and self.pod_line.pod_id == self.pod.id
                and self.pod_line.bol_line_id == self.bol_line.id,
            ),
            (
                "rma line connects return flow back to the received grn line",
                self.rma.grn_id == self.grn.id and self.rma_line.grn_line_id == self.grn_line.id,
            ),
            (
                "matching line compares po, invoice, grn, and pod lines together",
                self.match_line.bundle_id == self.bundle.id
                and self.match_line.po_line_id == self.po_line.id
                and self.match_line.invoice_line_id == self.invoice_line.id
                and self.match_line.grn_line_id == self.grn_line.id
                and self.match_line.pod_line_id == self.pod_line.id,
            ),
            (
                "supplier scorecard rolls up metrics for the same supplier",
                self.scorecard.supplier_id == self.supplier.id,
            ),
        ]

        failed = []
        self.report["proofs"] = []
        for description, passed in proofs:
            self.report["proofs"].append({"description": description, "passed": passed})
            if not passed:
                failed.append(description)

        if failed:
            self.report["status"] = "failed"
            self.write_report()
            raise CommandError("Nexus connection demo failed checks: " + "; ".join(failed))

    def print_summary(self):
        self.stdout.write(self.style.SUCCESS("Nexus connection demo completed"))
        self.stdout.write(f"Workspace: {self.workspace.name} ({self.workspace.id})")
        self.stdout.write(f"User: {self.user.email}")
        self.stdout.write(f"Workflow: {self.workflow.id}")
        self.stdout.write(f"UploadedDocument: {self.uploaded_document.id}")
        self.stdout.write(
            f"Runtime purchase order: {self.runtime_purchase_order.po_number} ({self.runtime_purchase_order.id})"
        )
        self.stdout.write(f"Normalized PO header: {self.po_header.po_number} ({self.po_header.id})")
        self.stdout.write(f"Matching bundle: {self.bundle.id}")
        self.stdout.write(f"Proof report: {self.output_path}")


class Command(BaseCommand):
    help = (
        "Seed dummy Nexus PDF/JSON demo data, build the Django runtime and normalized schema connections, "
        "and write a proof report."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--demo-key",
            help="Optional stable suffix for demo users, workspace, and file names.",
        )
        parser.add_argument(
            "--output",
            help="Optional JSON output path for the generated proof report.",
        )

    def handle(self, *args, **options):
        demo_key = _normalize_demo_key(options.get("demo_key")) or uuid4().hex[:8]
        output_path = options.get("output") or (
            Path(settings.BASE_DIR) / "logs" / f"nexus-connection-demo-{demo_key}.json"
        )
        runner = NexusConnectionDemoRunner(
            stdout=self.stdout,
            style=self.style,
            demo_key=demo_key,
            output_path=output_path,
        )
        runner.run()
        runner.print_summary()
