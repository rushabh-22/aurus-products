from datetime import date

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.utils import timezone

from companies.models import CompanyProfile
from documents.models import DocumentType, ProcessingTask, UploadedDocument
from notifications.services import emit_notification_event
from products.models import Product, ProductRecord, UserProductRoleAssignment, UserWorkspacePreference
from products.modules.loan.models import LoanApplication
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
    NexusQuotationHeader,
    NexusQuotationLine,
    NexusRMAHeader,
    NexusRMALine,
    NexusSupplier,
    NexusSupplierScorecard,
    NexusUnitOfMeasure,
    NexusWorkflow,
)
from workspaces.models import Workspace, WorkspaceMembership

from billing.models import BillingSettings, PricingPlan
from billing.services import apply_plan_to_workspace
from accounts.models import Menu, Role


DEMO_WORKSPACES = {
    "approved": {
        "name": "Dokrunch Demo Workspace",
        "slug": "dokrunch-demo",
        "company_status": "approved",
    },
    "pending": {
        "name": "Pending Review Workspace",
        "slug": "dokrunch-pending",
        "company_status": "pending_review",
    },
}

DEMO_USERS = (
    {
        "email": "alex.admin@dokrunch.local",
        "password": "Admin12345!",
        "first_name": "Alex",
        "last_name": "Admin",
        "membership_type": "owner",
        "workspace_key": "approved",
        "is_staff": True,
        "roles": (
            ("loan", "client_admin"),
            ("loan", "underwriter"),
            ("nexus", "nexus_admin"),
        ),
        "default_context": ("loan", "live", "client_admin"),
    },
    {
        "email": "amy.applicant@dokrunch.local",
        "password": "Applicant12345!",
        "first_name": "Amy",
        "last_name": "Applicant",
        "membership_type": "member",
        "workspace_key": "approved",
        "roles": (
            ("loan", "loan_applicant"),
        ),
        "default_context": ("loan", "live", "loan_applicant"),
    },
    {
        "email": "peter.pending@dokrunch.local",
        "password": "Pending12345!",
        "first_name": "Peter",
        "last_name": "Pending",
        "membership_type": "owner",
        "workspace_key": "pending",
        "is_staff": False,
        "roles": (),
        "default_context": None,
    },
)


NEXUS_DEMO_PURCHASE_ORDER_PAYLOAD = {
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


def seed_nexus_connection_demo_data(*, workspace, user, product, product_record, workflow):
    payload = dict(NEXUS_DEMO_PURCHASE_ORDER_PAYLOAD)
    document_type = DocumentType.objects.filter(name="Purchase Order").first()
    if document_type is None:
        document_type = DocumentType.objects.create(name="Purchase Order", model="purchase-order")

    file_url = "https://example.com/nexus-demo-purchase-order.pdf"
    processing_task, _ = ProcessingTask.objects.update_or_create(
        workspace=workspace,
        product=product,
        product_record=product_record,
        file_url=file_url,
        defaults={
            "created_by": user,
            "remote_task_id": "seed-nexus-demo-remote-task",
            "idempotency_key": "seed-nexus-demo-task",
            "request_payload": {"seed": "postman-demo", "product": "nexus"},
            "callback_token": "seed-nexus-demo-callback-token",
            "remote_status": "completed",
            "status": "completed",
            "requested_document_type": "Purchase Order",
            "detected_document_type": "Purchase Order",
            "result_data": payload,
            "raw_result_data": payload,
            "processing_time": 1.25,
            "completed_at": timezone.now(),
        },
    )
    uploaded_document, _ = UploadedDocument.objects.update_or_create(
        workspace=workspace,
        product_record=product_record,
        name="nexus-demo-purchase-order.pdf",
        defaults={
            "task": processing_task,
            "uploaded_by": user,
            "file_url": file_url,
            "source_file_url": file_url,
            "file_size_bytes": 4096,
            "storage_provider": "passthrough",
            "source_system": "seed",
            "external_source_id": "seed-nexus-demo-pdf",
            "source_metadata": {
                "source": "seed_postman_demo",
                "file_format": "pdf",
            },
            "document_type": document_type,
            "status": "completed",
            "validated_status": "approved",
            "notes": "Synthetic purchase order used for the Nexus ORM demo.",
            "extracted_payload": payload,
            "raw_extracted_payload": payload,
            "upload_batch_id": "seed-nexus-batch",
            "upload_batch_size": 1,
        },
    )

    apply_document_result(uploaded_document, normalized_payload=payload)
    workflow.refresh_from_db()
    product_record.refresh_from_db()

    uom, _ = NexusUnitOfMeasure.objects.update_or_create(
        uom_code="EA",
        defaults={"description": "Each"},
    )
    currency, _ = NexusCurrency.objects.update_or_create(
        currency_code="USD",
        defaults={"currency_name": "US Dollar", "exchange_rate": "1.000000"},
    )
    supplier, _ = NexusSupplier.objects.update_or_create(
        workspace=workspace,
        supplier_code="SUP-NEXUS-DEMO",
        defaults={
            "name": "Acme Supply",
            "country": "US",
            "contact_email": "ops@acme.test",
            "payment_terms": "Net 30",
            "currency": currency,
            "status": "Active",
        },
    )
    material, _ = NexusMaterial.objects.update_or_create(
        workspace=workspace,
        material_code="MAT-NEXUS-DEMO-100",
        defaults={
            "description": "Hot rolled steel coil",
            "category": "Metals",
            "uom": uom,
            "unit_price": "25.5000",
            "status": "Active",
        },
    )
    quote, _ = NexusQuotationHeader.objects.update_or_create(
        workspace=workspace,
        quote_number="QT-NEXUS-DEMO-100",
        defaults={
            "supplier": supplier,
            "issue_date": date(2026, 4, 1),
            "valid_until": date(2026, 4, 30),
            "currency": currency,
            "total_value": "255.00",
            "status": "Accepted",
        },
    )
    NexusQuotationLine.objects.update_or_create(
        quote=quote,
        line_number=1,
        defaults={
            "material": material,
            "quantity": "10.0000",
            "uom": uom,
            "unit_price": "25.5000",
            "line_value": "255.00",
            "notes": "Synthetic demo quote line",
        },
    )

    po_header, _ = NexusPOHeader.objects.update_or_create(
        workspace=workspace,
        po_number=payload["po_number"],
        defaults={
            "workflow": workflow,
            "supplier": supplier,
            "quote": quote,
            "issue_date": date(2026, 4, 2),
            "expected_delivery": date(2026, 4, 15),
            "currency": currency,
            "total_value": "255.00",
            "incoterms": "DDP",
            "status": "Issued",
        },
    )
    po_line, _ = NexusPOLine.objects.update_or_create(
        po=po_header,
        line_number=1,
        defaults={
            "material": material,
            "quantity_ordered": "10.0000",
            "uom": uom,
            "unit_price": "25.5000",
            "line_value": "255.00",
            "delivery_address": "Northwind Warehouse Dock 3",
            "status": "Open",
        },
    )
    NexusPOLineSchedule.objects.update_or_create(
        po_line=po_line,
        schedule_number=1,
        defaults={
            "scheduled_date": date(2026, 4, 15),
            "scheduled_qty": "10.0000",
            "status": "Pending",
        },
    )

    invoice, _ = NexusInvoiceHeader.objects.update_or_create(
        workspace=workspace,
        invoice_number="INV-NEXUS-DEMO-100",
        defaults={
            "po": po_header,
            "supplier": supplier,
            "invoice_date": date(2026, 4, 10),
            "due_date": date(2026, 5, 10),
            "currency": currency,
            "total_amount": "255.00",
            "tax_amount": "0.00",
            "payment_status": "Unpaid",
        },
    )
    invoice_line, _ = NexusInvoiceLine.objects.update_or_create(
        invoice=invoice,
        line_number=1,
        defaults={
            "po_line": po_line,
            "material": material,
            "quantity_invoiced": "10.0000",
            "uom": uom,
            "unit_price": "25.5000",
            "line_amount": "255.00",
        },
    )

    grn, _ = NexusGRNHeader.objects.update_or_create(
        workspace=workspace,
        grn_number="GRN-NEXUS-DEMO-100",
        defaults={
            "po": po_header,
            "receipt_date": date(2026, 4, 15),
            "warehouse_location": "WH-1",
            "received_by": "Receiving Team",
            "status": "Posted",
        },
    )
    grn_line, _ = NexusGRNLine.objects.update_or_create(
        grn=grn,
        line_number=1,
        defaults={
            "po_line": po_line,
            "material": material,
            "quantity_received": "10.0000",
            "quantity_accepted": "10.0000",
            "quantity_rejected": "0.0000",
            "uom": uom,
            "batch_number": "LOT-1",
            "rejection_reason": "",
        },
    )

    bol, _ = NexusBOLHeader.objects.update_or_create(
        workspace=workspace,
        bol_number="BOL-NEXUS-DEMO-100",
        defaults={
            "po": po_header,
            "ship_date": date(2026, 4, 12),
            "carrier": "Demo Carrier",
            "vessel_or_truck": "Truck-1",
            "origin_port": "Houston",
            "dest_port": "Dallas",
            "status": "Delivered",
        },
    )
    bol_line, _ = NexusBOLLine.objects.update_or_create(
        bol=bol,
        line_number=1,
        defaults={
            "po_line": po_line,
            "material": material,
            "quantity_shipped": "10.0000",
            "uom": uom,
            "gross_weight": "100.0000",
            "package_type": "Pallet",
            "container_number": "CONT-1",
        },
    )

    pod, _ = NexusPODHeader.objects.update_or_create(
        bol=bol,
        defaults={
            "workspace": workspace,
            "grn": grn,
            "delivery_date": date(2026, 4, 15),
            "signed_by": "Dock Lead",
            "delivery_status": "Complete",
            "notes": "Delivered in full",
        },
    )
    NexusPODLine.objects.update_or_create(
        pod=pod,
        line_number=1,
        defaults={
            "bol_line": bol_line,
            "material": material,
            "quantity_delivered": "10.0000",
            "uom": uom,
            "condition": "Good",
            "discrepancy_flag": False,
        },
    )

    rma, _ = NexusRMAHeader.objects.update_or_create(
        workspace=workspace,
        rma_number="RMA-NEXUS-DEMO-100",
        defaults={
            "po": po_header,
            "grn": grn,
            "raised_date": date(2026, 4, 20),
            "status": "Approved",
            "approved_by": "QA Lead",
        },
    )
    NexusRMALine.objects.update_or_create(
        rma=rma,
        line_number=1,
        defaults={
            "grn_line": grn_line,
            "material": material,
            "return_qty": "1.0000",
            "uom": uom,
            "reason_code": "DEFECTIVE",
            "disposition": "Replace",
        },
    )

    bundle, _ = NexusMatchingBundle.objects.update_or_create(
        po=po_header,
        defaults={
            "workspace": workspace,
            "match_type": "4-Way",
            "match_status": "Matched",
            "last_updated": timezone.now(),
            "created_by": user.email,
        },
    )
    NexusMatchingLine.objects.update_or_create(
        bundle=bundle,
        po_line=po_line,
        defaults={
            "invoice_line": invoice_line,
            "grn_line": grn_line,
            "pod_line": pod.lines.get(line_number=1),
            "variance_qty": "0.0000",
            "variance_amount": "0.00",
            "variance_flag": "None",
            "exception_code": "",
            "resolution_status": "Resolved",
        },
    )
    NexusSupplierScorecard.objects.update_or_create(
        workspace=workspace,
        supplier=supplier,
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


class Command(BaseCommand):
    help = "Seed deterministic demo data for the Postman walkthrough."

    def handle(self, *args, **options):
        call_command("seed_platform_baseline")

        workspaces = {}
        for key, seed in DEMO_WORKSPACES.items():
            workspace, _ = Workspace.objects.update_or_create(
                slug=seed["slug"],
                defaults={
                    "name": seed["name"],
                    "status": "active" if seed["company_status"] == "approved" else "trial",
                    "metadata": {"seed": "postman-demo", "company_status": seed["company_status"]},
                },
            )
            company_profile, _ = CompanyProfile.objects.update_or_create(
                workspace=workspace,
                defaults={
                    "display_name": seed["name"],
                    "legal_name": f"{seed['name']} LLC",
                    "tax_id": f"TAX-{seed['slug']}",
                    "registration_country": "US",
                    "registration_state": "CA",
                    "hq_address": "123 Demo Street, San Francisco, CA",
                    "company_type": "demo-enterprise",
                    "agreement_accepted": True,
                    "training_acknowledged": True,
                    "purpose_acknowledged": True,
                    "status": seed["company_status"],
                    "due_diligence_status": "approved" if seed["company_status"] == "approved" else "in_progress",
                    "approved_at": timezone.now() if seed["company_status"] == "approved" else None,
                },
            )
            workspaces[key] = (workspace, company_profile)

        User = get_user_model()
        users_by_email = {}
        for seed in DEMO_USERS:
            user, created = User.objects.get_or_create(
                email=seed["email"],
                defaults={
                    "username": seed["email"],
                    "first_name": seed["first_name"],
                    "last_name": seed["last_name"],
                    "is_staff": seed.get("is_staff", False),
                },
            )
            if not created:
                user.username = seed["email"]
                user.first_name = seed["first_name"]
                user.last_name = seed["last_name"]
                user.is_staff = seed.get("is_staff", False)
            user.set_password(seed["password"])
            user.save()
            users_by_email[seed["email"]] = user

            workspace, company_profile = workspaces[seed["workspace_key"]]
            if company_profile.status == "approved" and company_profile.approved_by_id is None and user.is_staff:
                company_profile.approved_by = user
                company_profile.approved_at = company_profile.approved_at or timezone.now()
                company_profile.save(update_fields=["approved_by", "approved_at", "updated_at"])

            WorkspaceMembership.objects.update_or_create(
                user=user,
                workspace=workspace,
                defaults={"membership_type": seed["membership_type"], "is_active": True},
            )

            for product_slug, role_name in seed["roles"]:
                product = Product.objects.get(slug=product_slug)
                role = Role.objects.filter(product=product, name=role_name).first() or Role.objects.filter(
                    name=role_name,
                    product__isnull=True,
                ).first()
                if role is None:
                    continue
                UserProductRoleAssignment.objects.update_or_create(
                    user=user,
                    workspace=workspace,
                    product=product,
                    role=role,
                    defaults={"is_active": True},
                )

            if seed["default_context"]:
                default_product_slug, access_mode, default_role_name = seed["default_context"]
                default_product = Product.objects.get(slug=default_product_slug)
                default_role = Role.objects.filter(product=default_product, name=default_role_name).first()
                UserWorkspacePreference.objects.update_or_create(
                    user=user,
                    workspace=workspace,
                    defaults={
                        "product": default_product,
                        "access_mode": access_mode,
                        "role": default_role,
                    },
                )

        approved_workspace = workspaces["approved"][0]
        starter_plan = PricingPlan.objects.get(slug="growth")
        billing_settings = BillingSettings.get_solo()
        apply_plan_to_workspace(
            workspace=approved_workspace,
            plan=starter_plan,
            onboarding_type="organization",
            company_name=approved_workspace.name,
            contact_name="Alex Admin",
            billing_email="alex.admin@dokrunch.local",
            settings_obj=billing_settings,
            applied_by=users_by_email["alex.admin@dokrunch.local"],
        )

        loan_product = Product.objects.get(slug="loan")
        nexus_product = Product.objects.get(slug="nexus")

        loan_record, _ = ProductRecord.objects.update_or_create(
            workspace=approved_workspace,
            product=loan_product,
            external_ref="LN-DEMO-001",
            defaults={
                "title": "Loan Demo File",
                "status": "active",
                "created_by": users_by_email["alex.admin@dokrunch.local"],
            },
        )
        LoanApplication.objects.update_or_create(
            workspace=approved_workspace,
            product_record=loan_record,
            defaults={
                "applicant": users_by_email["amy.applicant@dokrunch.local"],
                "created_by": users_by_email["alex.admin@dokrunch.local"],
                "loan_id": "LN-DEMO-001",
                "amount": "250000.00",
                "status": "in_review",
                "data": {"source": "seed_postman_demo"},
            },
        )

        nexus_record = (
            ProductRecord.objects.filter(
                workspace=approved_workspace,
                product=nexus_product,
                title="Nexus Demo Workflow",
            )
            .order_by("created_at")
            .first()
        )
        if nexus_record is None:
            nexus_record = ProductRecord.objects.create(
                workspace=approved_workspace,
                product=nexus_product,
                external_ref=NEXUS_DEMO_PURCHASE_ORDER_PAYLOAD["po_number"],
                title="Nexus Demo Workflow",
                status="active",
                created_by=users_by_email["alex.admin@dokrunch.local"],
            )
        else:
            nexus_record.external_ref = NEXUS_DEMO_PURCHASE_ORDER_PAYLOAD["po_number"]
            nexus_record.title = "Nexus Demo Workflow"
            nexus_record.status = "active"
            nexus_record.created_by = users_by_email["alex.admin@dokrunch.local"]
            nexus_record.save(update_fields=["external_ref", "title", "status", "created_by", "updated_at"])

        nexus_workflow, _ = NexusWorkflow.objects.update_or_create(
            workspace=approved_workspace,
            product_record=nexus_record,
            defaults={
                "created_by": users_by_email["alex.admin@dokrunch.local"],
                "title": "Nexus Demo Workflow",
                "status": "active",
                "data": {"source": "seed_postman_demo"},
            },
        )
        seed_nexus_connection_demo_data(
            workspace=approved_workspace,
            user=users_by_email["alex.admin@dokrunch.local"],
            product=nexus_product,
            product_record=nexus_record,
            workflow=nexus_workflow,
        )

        landing_menu = Menu.objects.filter(product=loan_product, code="loan-underwriter").first()
        if landing_menu is not None:
            users_by_email["alex.admin@dokrunch.local"].product_preferences.update_or_create(
                workspace=approved_workspace,
                product=loan_product,
                access_mode="live",
                defaults={"preferred_landing_menu": landing_menu},
            )

        processing_task, _ = ProcessingTask.objects.update_or_create(
            workspace=approved_workspace,
            product=loan_product,
            product_record=loan_record,
            file_url="https://example.com/demo-bank-statement.pdf",
            defaults={
                "created_by": users_by_email["alex.admin@dokrunch.local"],
                "status": "completed",
                "remote_status": "completed",
                "idempotency_key": "seed-demo-task",
                "callback_token": "seed-demo-callback-token",
                "requested_document_type": "Bank Statement",
                "detected_document_type": "Bank Statement",
                "result_data": {"balance": "12000", "source": "seed"},
                "request_payload": {"seed": "postman-demo"},
                "processing_time": 2.4,
                "completed_at": timezone.now(),
            },
        )
        UploadedDocument.objects.update_or_create(
            workspace=approved_workspace,
            product_record=loan_record,
            task=processing_task,
            defaults={
                "uploaded_by": users_by_email["alex.admin@dokrunch.local"],
                "name": "demo-bank-statement.pdf",
                "file_url": "https://example.com/demo-bank-statement.pdf",
                "file_size_bytes": 2048,
                "status": "completed",
                "validated_status": "approved",
                "extracted_payload": {"balance": "12000", "source": "seed"},
                "upload_batch_id": "seed-batch",
                "upload_batch_size": 1,
            },
        )

        emit_notification_event(
            workspace=approved_workspace,
            recipient=users_by_email["amy.applicant@dokrunch.local"],
            code="postman_demo_notification",
            product=loan_product,
            sender=users_by_email["alex.admin@dokrunch.local"],
            context={"message": "This notification is generated for the Dokrunch Postman demo."},
        )

        self.stdout.write(self.style.SUCCESS("Postman demo data is ready"))
        self.stdout.write(f"Approved workspace ID: {approved_workspace.id}")
        self.stdout.write(f"Pending workspace ID: {workspaces['pending'][0].id}")
        self.stdout.write("Users:")
        for seed in DEMO_USERS:
            self.stdout.write(f"  - {seed['email']} / {seed['password']}")
