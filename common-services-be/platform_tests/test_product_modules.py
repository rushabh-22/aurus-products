from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import Role
from products.models import Product, ProductRecord, UserProductRoleAssignment, WorkspaceProduct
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
    NexusQuotationHeader,
    NexusQuotationLine,
    NexusRMAHeader,
    NexusRMALine,
    NexusSupplier,
    NexusSupplierScorecard,
    NexusUnitOfMeasure,
    NexusWorkflow,
)
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


class ProductModuleTests(TestCase):
    def setUp(self):
        ensure_default_products()
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="products@example.com",
            email="products@example.com",
            password="pass1234",
        )
        self.workspace = Workspace.objects.create(name="Products Org", created_by=self.user)
        WorkspaceMembership.objects.create(user=self.user, workspace=self.workspace, membership_type="owner")
        self.client.force_authenticate(user=self.user)

    def test_nexus_workflow_create_and_list(self):
        nexus = Product.objects.get(slug="nexus")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=nexus, is_enabled=True)
        nexus_role, _ = Role.objects.get_or_create(
            product=nexus,
            name="nexus_admin",
            defaults={"code": "nexus-admin", "priority": 10},
        )
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=nexus,
            role=nexus_role,
        )

        create_response = self.client.post(
            "/api/products/nexus/",
            {
                "workspace_id": str(self.workspace.id),
                "title": "Vendor Intake",
                "status": "new",
                "data": {"source": "test"},
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, 201)
        payload = create_response.json()
        self.assertEqual(payload["title"], "Vendor Intake")
        self.assertTrue(payload["product_record_id"])

        list_response = self.client.get(f"/api/products/nexus/?workspace_id={self.workspace.id}")
        self.assertEqual(list_response.status_code, 200)
        list_payload = list_response.json()
        self.assertEqual(len(list_payload), 1)
        self.assertEqual(list_payload[0]["id"], payload["id"])

    def test_nexus_full_schema_relationships(self):
        nexus = Product.objects.get(slug="nexus")
        product_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="PO-100",
            created_by=self.user,
        )
        workflow = NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=product_record,
            created_by=self.user,
            title="PO-100 Workflow",
            status="active",
            data={},
        )

        uom = NexusUnitOfMeasure.objects.create(uom_code="EA", description="Each")
        currency = NexusCurrency.objects.create(currency_code="USD", currency_name="US Dollar", exchange_rate="1.000000")
        supplier = NexusSupplier.objects.create(
            workspace=self.workspace,
            supplier_code="SUP-001",
            name="Acme Supply",
            country="US",
            contact_email="ops@acme.test",
            payment_terms="Net 30",
            currency=currency,
            status="Active",
        )
        material = NexusMaterial.objects.create(
            workspace=self.workspace,
            material_code="MAT-100",
            description="Widget",
            category="Components",
            uom=uom,
            unit_price="25.5000",
            status="Active",
        )

        quote = NexusQuotationHeader.objects.create(
            workspace=self.workspace,
            supplier=supplier,
            quote_number="QT-100",
            issue_date=date(2026, 4, 1),
            valid_until=date(2026, 4, 30),
            currency=currency,
            total_value="255.00",
            status="Accepted",
        )
        quote_line = NexusQuotationLine.objects.create(
            quote=quote,
            material=material,
            line_number=1,
            quantity="10.0000",
            uom=uom,
            unit_price="25.5000",
            line_value="255.00",
            notes="Primary quote line",
        )

        po = NexusPOHeader.objects.create(
            workspace=self.workspace,
            workflow=workflow,
            supplier=supplier,
            quote=quote,
            po_number="PO-100",
            issue_date=date(2026, 4, 2),
            expected_delivery=date(2026, 4, 15),
            currency=currency,
            total_value="255.00",
            incoterms="DDP",
            status="Issued",
        )
        po_line = NexusPOLine.objects.create(
            po=po,
            material=material,
            line_number=1,
            quantity_ordered="10.0000",
            uom=uom,
            unit_price="25.5000",
            line_value="255.00",
            delivery_address="Warehouse A",
            status="Open",
        )
        schedule = NexusPOLineSchedule.objects.create(
            po_line=po_line,
            schedule_number=1,
            scheduled_date=date(2026, 4, 15),
            scheduled_qty="10.0000",
            status="Pending",
        )

        invoice = NexusInvoiceHeader.objects.create(
            workspace=self.workspace,
            po=po,
            supplier=supplier,
            invoice_number="INV-100",
            invoice_date=date(2026, 4, 10),
            due_date=date(2026, 5, 10),
            currency=currency,
            total_amount="255.00",
            tax_amount="0.00",
            payment_status="Unpaid",
        )
        invoice_line = NexusInvoiceLine.objects.create(
            invoice=invoice,
            po_line=po_line,
            material=material,
            line_number=1,
            quantity_invoiced="10.0000",
            uom=uom,
            unit_price="25.5000",
            line_amount="255.00",
        )

        grn = NexusGRNHeader.objects.create(
            workspace=self.workspace,
            po=po,
            grn_number="GRN-100",
            receipt_date=date(2026, 4, 15),
            warehouse_location="WH-1",
            received_by="Receiver",
            status="Posted",
        )
        grn_line = NexusGRNLine.objects.create(
            grn=grn,
            po_line=po_line,
            material=material,
            line_number=1,
            quantity_received="10.0000",
            quantity_accepted="10.0000",
            quantity_rejected="0.0000",
            uom=uom,
            batch_number="LOT-1",
        )

        bol = NexusBOLHeader.objects.create(
            workspace=self.workspace,
            po=po,
            bol_number="BOL-100",
            ship_date=date(2026, 4, 12),
            carrier="Carrier",
            vessel_or_truck="Truck-1",
            origin_port="Origin",
            dest_port="Destination",
            status="Delivered",
        )
        bol_line = NexusBOLLine.objects.create(
            bol=bol,
            po_line=po_line,
            material=material,
            line_number=1,
            quantity_shipped="10.0000",
            uom=uom,
            gross_weight="100.0000",
            package_type="Pallet",
            container_number="CONT-1",
        )

        pod = NexusPODHeader.objects.create(
            workspace=self.workspace,
            bol=bol,
            grn=grn,
            delivery_date=date(2026, 4, 15),
            signed_by="Dock Lead",
            delivery_status="Complete",
            notes="Delivered in full",
        )
        pod_line = NexusPODLine.objects.create(
            pod=pod,
            bol_line=bol_line,
            material=material,
            line_number=1,
            quantity_delivered="10.0000",
            uom=uom,
            condition="Good",
            discrepancy_flag=False,
        )

        rma = NexusRMAHeader.objects.create(
            workspace=self.workspace,
            po=po,
            grn=grn,
            rma_number="RMA-100",
            raised_date=date(2026, 4, 20),
            status="Approved",
            approved_by="QA Lead",
        )
        rma_line = NexusRMALine.objects.create(
            rma=rma,
            grn_line=grn_line,
            material=material,
            line_number=1,
            return_qty="1.0000",
            uom=uom,
            reason_code="DEFECTIVE",
            disposition="Replace",
        )

        bundle = NexusMatchingBundle.objects.create(
            workspace=self.workspace,
            po=po,
            match_type="4-Way",
            match_status="Matched",
            created_by="system",
        )
        match_line = NexusMatchingLine.objects.create(
            bundle=bundle,
            po_line=po_line,
            invoice_line=invoice_line,
            grn_line=grn_line,
            pod_line=pod_line,
            variance_qty="0.0000",
            variance_amount="0.00",
            variance_flag="None",
            resolution_status="Resolved",
        )
        scorecard = NexusSupplierScorecard.objects.create(
            workspace=self.workspace,
            supplier=supplier,
            period="2026-04",
            on_time_rate="100.00",
            quality_score="100.00",
            lead_time_avg="3.00",
            variance_violations=0,
            total_pos=1,
            fill_rate="100.00",
        )

        self.assertEqual(quote.lines.get(), quote_line)
        self.assertEqual(po.lines.get(), po_line)
        self.assertEqual(po_line.schedules.get(), schedule)
        self.assertEqual(invoice.lines.get(), invoice_line)
        self.assertEqual(grn.lines.get(), grn_line)
        self.assertEqual(bol.lines.get(), bol_line)
        self.assertEqual(pod.lines.get(), pod_line)
        self.assertEqual(rma.lines.get(), rma_line)
        self.assertEqual(po.matching_bundle, bundle)
        self.assertEqual(bundle.lines.get(), match_line)
        self.assertEqual(scorecard.supplier, supplier)
