from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from unittest.mock import MagicMock, patch

from accounts.menu_service import ensure_platform_menus
from accounts.models import Role
from documents.constants import SOURCE_GOOGLE_DRIVE
from documents.google_drive import list_google_drive_files
from documents.models import DocumentBatch, DocumentSourceConnection, ProcessingTask, UploadedDocument
from documents.services import create_remote_task, fetch_remote_analysis_models
from documents.storage_service import StoredDocumentResult
from products.models import Product, ProductRecord, UserProductRoleAssignment, WorkspaceProduct
from products.modules.loan.models import LoanApplication
from products.modules.nexus.models import NexusPurchaseOrder, NexusWorkflow
from products.modules.supply.models import SupplyWorkflow
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


class DocumentFlowSetupMixin:
    def setUp(self):
        ensure_default_products()
        ensure_platform_menus()
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="docs@example.com",
            email="docs@example.com",
            password="pass1234",
        )
        self.workspace = Workspace.objects.create(name="Docs Org", created_by=self.user)
        WorkspaceMembership.objects.create(user=self.user, workspace=self.workspace, membership_type="owner")
        self.product = Product.objects.get(slug="loan")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=self.product)
        role = Role.objects.get(product=self.product, name="processor")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.product,
            role=role,
        )
        self.record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=self.product,
            title="Loan-001",
            created_by=self.user,
        )
        self.loan_application = LoanApplication.objects.create(
            workspace=self.workspace,
            product_record=self.record,
            created_by=self.user,
            loan_id="LN-001",
            amount="1000.00",
        )
        self.client.force_authenticate(user=self.user)

    def _enable_nexus_access(self):
        nexus = Product.objects.get(slug="nexus")
        WorkspaceProduct.objects.get_or_create(workspace=self.workspace, product=nexus, defaults={"is_enabled": True})
        nexus_role = Role.objects.get(product=nexus, name="nexus_admin")
        UserProductRoleAssignment.objects.get_or_create(
            user=self.user,
            workspace=self.workspace,
            product=nexus,
            role=nexus_role,
        )
        return nexus

    def _enable_provenza_access(self):
        provenza = Product.objects.get(slug="provenza")
        WorkspaceProduct.objects.get_or_create(
            workspace=self.workspace,
            product=provenza,
            defaults={"is_enabled": True},
        )
        provenza_role = Role.objects.get(product=provenza, name="client_admin")
        UserProductRoleAssignment.objects.get_or_create(
            user=self.user,
            workspace=self.workspace,
            product=provenza,
            role=provenza_role,
        )
        return provenza


@override_settings(FASTAPI_SERVICE_URL="")
class DocumentFlowTests(DocumentFlowSetupMixin, TestCase):
    def test_legacy_core_register_upload_creates_platform_document(self):
        response = self.client.post(
            "/api/core/register-upload/",
            {
                "loanID": self.loan_application.loan_id,
                "name": "bank_statement.pdf",
                "file_url": "https://example.com/bank_statement.pdf",
                "type": "file",
                "file_size_bytes": 12345,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        uploaded_document = UploadedDocument.objects.get(id=payload["file_id"])
        self.assertEqual(uploaded_document.product_record, self.record)
        self.assertEqual(str(uploaded_document.task_id), payload["task_id"])

        loan_response = self.client.get(
            "/api/core/get-loan/",
            {"loan_id": self.loan_application.loan_id},
        )
        self.assertEqual(loan_response.status_code, 200)
        loan_payload = loan_response.json()
        self.assertEqual(loan_payload["loan"]["uploaded_files_count"], 1)
        self.assertEqual(loan_payload["uploaded_files"][0]["id"], str(uploaded_document.id))
        self.assertEqual(loan_payload["uploaded_files"][0]["file"], "https://example.com/bank_statement.pdf")

    def test_legacy_core_check_status_maps_completed_platform_task_to_validated(self):
        upload_response = self.client.post(
            "/api/core/register-upload/",
            {
                "loanID": self.loan_application.loan_id,
                "name": "paystub.pdf",
                "file_url": "https://example.com/paystub.pdf",
                "type": "file",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 200)
        task_id = upload_response.json()["task_id"]

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Paystub",
                "extracted_data": {"EmployeeName": "Borrower One"},
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        status_response = self.client.get(f"/api/core/check-status/{task_id}/")
        self.assertEqual(status_response.status_code, 200)
        self.assertEqual(status_response.json()["status"], "validated")
        self.assertEqual(status_response.json()["document_type"], "Paystub")

    def test_legacy_verify_identities_rebuilds_all_borrowers_from_submitted_roles(self):
        self.loan_application.data = {
            "form_data": {
                "borrower-info": {
                    "email": "primary@example.com",
                    "numberOfBorrowers": 1,
                }
            },
            "all_borrowers": [
                {
                    "id": "old-primary",
                    "name": "Old Borrower",
                    "role": "primary_borrower",
                    "borrower_info": {
                        "borrower-info": {
                            "fullName": "Old Borrower",
                            "email": "primary@example.com",
                        }
                    },
                }
            ],
        }
        self.loan_application.save(update_fields=["data", "updated_at"])

        response = self.client.post(
            "/api/core/verify-identities/",
            {
                "loanID": self.loan_application.loan_id,
                "identities": [
                    {
                        "id": "new-primary",
                        "name": "New Primary",
                        "role": "primary_borrower",
                        "sourceFileIds": ["doc-1"],
                    },
                    {
                        "id": "new-co",
                        "name": "New Co",
                        "role": "co_borrower1",
                        "sourceFileIds": ["doc-2"],
                    },
                    {
                        "id": "unassigned",
                        "name": "Still Unassigned",
                        "role": "unknown",
                    },
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        borrower_names = [item["name"] for item in payload["all_borrowers"]]
        self.assertEqual(borrower_names, ["New Primary", "New Co"])
        self.assertEqual(payload["all_borrowers"][0]["borrower_info"]["borrower-info"]["fullName"], "New Primary")
        self.assertEqual(payload["all_borrowers"][0]["borrower_info"]["borrower-info"]["email"], "primary@example.com")
        self.assertEqual(payload["all_borrowers"][0]["borrower_info"]["borrower-info"]["numberOfBorrowers"], 2)

        self.loan_application.refresh_from_db()
        persisted_names = [item["name"] for item in self.loan_application.data["all_borrowers"]]
        self.assertEqual(persisted_names, ["New Primary", "New Co"])

    def test_legacy_core_reset_loan_application_clears_documents_and_form_data(self):
        upload_response = self.client.post(
            "/api/core/register-upload/",
            {
                "loanID": self.loan_application.loan_id,
                "name": "drivers_license.pdf",
                "file_url": "https://example.com/drivers_license.pdf",
                "type": "file",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 200)
        file_id = upload_response.json()["file_id"]
        task_id = upload_response.json()["task_id"]

        self.loan_application.data = {
            "form_data": {"borrower-info": {"fullName": "Existing Borrower"}},
            "extracted_data": {file_id: {"first_name": "Existing"}},
            "all_borrowers": [{"id": "primary", "name": "Existing Borrower", "role": "primary_borrower"}],
            "document_candidates": [{"id": file_id, "name": "Existing Borrower"}],
            "identities": [{"id": file_id, "name": "Existing Borrower", "role": "primary_borrower"}],
        }
        self.loan_application.save(update_fields=["data", "updated_at"])

        response = self.client.post(
            "/api/core/reset-loan-application/",
            {"loanID": self.loan_application.loan_id},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["uploaded_files"], [])
        self.assertEqual(payload["loan"]["uploaded_files_count"], 0)
        self.assertEqual(payload["reset"]["deleted_documents"], 1)
        self.assertFalse(UploadedDocument.objects.filter(id=file_id).exists())
        self.assertFalse(ProcessingTask.objects.filter(id=task_id).exists())

        self.loan_application.refresh_from_db()
        self.assertEqual(self.loan_application.data["extracted_data"], {})
        self.assertEqual(self.loan_application.data["all_borrowers"], [])
        self.assertEqual(self.loan_application.data["document_candidates"], [])
        self.assertEqual(self.loan_application.data["identities"], [])

    def test_legacy_core_get_results_allows_visible_loan_applicant_without_workspace_membership(self):
        applicant = get_user_model().objects.create_user(
            username="borrower@example.com",
            email="borrower@example.com",
            password="pass1234",
        )
        self.loan_application.applicant = applicant
        self.loan_application.save(update_fields=["applicant", "updated_at"])

        upload_response = self.client.post(
            "/api/core/register-upload/",
            {
                "loanID": self.loan_application.loan_id,
                "name": "drivers_license.pdf",
                "file_url": "https://example.com/drivers_license.pdf",
                "type": "file",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 200)
        file_id = upload_response.json()["file_id"]
        task_id = upload_response.json()["task_id"]

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Driver's License",
                "extracted_data": {"FirstName": "Borrower", "LastName": "One"},
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        self.client.force_authenticate(user=applicant)
        loan_response = self.client.get(
            "/api/core/get-loan/",
            {"loan_id": self.loan_application.loan_id},
        )
        self.assertEqual(loan_response.status_code, 200)

        response = self.client.get("/api/core/get-results/", {"fileID": file_id})
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["id"], file_id)
        self.assertEqual(payload["extracted_data"]["validated_data"]["FirstName"], "Borrower")

    def test_upload_completion_dispatches_to_loan_adapter(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "bank_statement.pdf",
                "file_url": "https://example.com/bank_statement.pdf",
                "file_size_bytes": 12345,
                "file_format": "file",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task_id = upload_response.json()["task"]["id"]

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Bank Statement",
                "extracted_data": {"balance": "12000"},
                "processing_time": 3.4,
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        self.loan_application.refresh_from_db()
        self.assertIn("documents", self.loan_application.data)
        uploaded_document = UploadedDocument.objects.get(task_id=task_id)
        self.assertEqual(uploaded_document.status, "completed")
        self.assertEqual(uploaded_document.document_type.name, "Bank Statement")

    def test_completion_normalizes_goods_received_note_to_goods_receipt_note(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "goods-received-note.pdf",
                "file_url": "https://example.com/goods-received-note.pdf",
                "file_size_bytes": 12345,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task_id = upload_response.json()["task"]["id"]

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Goods Received Note",
                "extracted_data": {"grn_number": "GRN-001"},
                "processing_time": 1.2,
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        uploaded_document = UploadedDocument.objects.get(task_id=task_id)
        uploaded_document.task.refresh_from_db()
        self.assertEqual(uploaded_document.task.detected_document_type, "Goods Receipt Note")
        self.assertEqual(uploaded_document.document_type.name, "Goods Receipt Note")

    def test_completion_normalizes_billoflading_to_bill_of_lading(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "bill-of-lading.pdf",
                "file_url": "https://example.com/bill-of-lading.pdf",
                "file_size_bytes": 12345,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task_id = upload_response.json()["task"]["id"]

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "BillofLading",
                "model_id": "BillofLading",
                "extracted_data": {"bol_number": "BOL-001"},
                "processing_time": 1.2,
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        uploaded_document = UploadedDocument.objects.get(task_id=task_id)
        uploaded_document.task.refresh_from_db()
        self.assertEqual(uploaded_document.task.detected_document_type, "Bill of Lading")
        self.assertEqual(uploaded_document.document_type.name, "Bill of Lading")

    def test_nexus_purchase_order_completion_persists_normalized_purchase_order(self):
        nexus = self._enable_nexus_access()
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Nexus-001",
            created_by=self.user,
        )
        workflow = NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            created_by=self.user,
            title="Nexus-001",
            status="new",
            data={},
        )

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "record_id": str(nexus_record.id),
                "name": "purchase-order.pdf",
                "file_url": "https://example.com/purchase-order.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "skip_remote_processing": True,
                "document_type": "Purchase Order",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task_id = upload_response.json()["task"]["id"]

        extracted_data = {
            "po_number": "PO-MHG-2026-0818",
            "po_title": "PURCHASE ORDER",
            "quote_ref": "QTE-NHS-2026-0317",
            "date_issued": "2026-03-08",
            "vendor_name": "NATIONAL HOSPITALITY SUPPLY CO.",
            "vendor_id": "NHS-0415",
            "subtotal": 24195.00,
            "freight_amount": 190.00,
            "tax_rate": "8.60%",
            "tax_amount": 2080.77,
            "total_amount": 26465.77,
            "total_currency": "USD",
            "order_meta": {
                "buyer_name": "R. Santos, F&B; Procurement Mgr.",
                "required_delivery_date": "2026-03-28",
                "currency": "USD",
            },
            "line_items": [
                {
                    "line_number": 10,
                    "part_number": "NHS-EVW1L",
                    "description": "Evian Natural Spring Water, 1L/btl, 12 btl/case",
                    "quantity": 120,
                    "uom": "CS",
                    "unit_price": 22.00,
                    "extended_amount": 2640.00,
                },
                {
                    "line_number": 20,
                    "part_number": "NHS-ACP2B",
                    "description": "Premium Arabica Coffee, 2lb bag, 6 bags/case",
                    "quantity": 80,
                    "uom": "CS",
                    "unit_price": 68.00,
                    "extended_amount": 5440.00,
                },
            ],
        }

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Purchase Order",
                "extracted_data": extracted_data,
                "processing_time": 2.1,
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        uploaded_document = UploadedDocument.objects.get(task_id=task_id)
        purchase_order = NexusPurchaseOrder.objects.get(uploaded_document=uploaded_document)
        self.assertEqual(purchase_order.workflow, workflow)
        self.assertEqual(purchase_order.product_record, nexus_record)
        self.assertEqual(purchase_order.po_number, "PO-MHG-2026-0818")
        self.assertEqual(str(purchase_order.total_amount), "26465.77")
        self.assertEqual(str(purchase_order.tax_rate), "8.6000")
        self.assertEqual(purchase_order.line_items.count(), 2)

        nexus_record.refresh_from_db()
        self.assertEqual(nexus_record.external_ref, "PO-MHG-2026-0818")
        self.assertEqual(nexus_record.metadata["last_purchase_order_number"], "PO-MHG-2026-0818")

        workflow.refresh_from_db()
        workflow_entry = workflow.data["documents"][str(uploaded_document.id)]
        self.assertEqual(workflow_entry["purchase_order_id"], str(purchase_order.id))

    def test_provenza_completion_dispatches_to_supply_adapter(self):
        provenza = self._enable_provenza_access()
        provenza_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=provenza,
            title="Provenza-001",
            created_by=self.user,
        )
        workflow = SupplyWorkflow.objects.create(
            workspace=self.workspace,
            product_record=provenza_record,
            created_by=self.user,
            title="Provenza-001",
            status="new",
            data={},
        )

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "provenza",
                "record_id": str(provenza_record.id),
                "name": "provenza-po.pdf",
                "file_url": "https://example.com/provenza-po.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "skip_remote_processing": True,
                "document_type": "Purchase Order",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task_id = upload_response.json()["task"]["id"]

        extracted_data = {
            "po_number": "PO-PROVENZA-001",
            "vendor_name": "Acme Supply",
            "total_amount": 3450.00,
        }
        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Purchase Order",
                "extracted_data": extracted_data,
                "processing_time": 1.7,
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        uploaded_document = UploadedDocument.objects.get(task_id=task_id)
        workflow.refresh_from_db()
        self.assertEqual(workflow.data["documents"][str(uploaded_document.id)], extracted_data)

    def test_nexus_reconciliation_groups_completed_documents_by_po_number(self):
        nexus = self._enable_nexus_access()
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Nexus-Reconciliation",
            created_by=self.user,
        )
        NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            created_by=self.user,
            title="Nexus-Reconciliation",
            status="new",
            data={},
        )

        document_cases = [
            (
                "purchase-order.pdf",
                "Purchase Order",
                {
                    "po_number": "PO-RECON-100",
                    "vendor_name": "Acme Supply",
                    "total_amount": "255.00",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity": "10.0000",
                            "extended_amount": "255.00",
                        }
                    ],
                },
            ),
            (
                "invoice.pdf",
                "Invoice",
                {
                    "invoice_number": "INV-RECON-100",
                    "po_number": "PO-RECON-100",
                    "vendor_name": "Acme Supply",
                    "total_amount": "255.00",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity_invoiced": "10.0000",
                            "line_amount": "255.00",
                        }
                    ],
                },
            ),
            (
                "grn.pdf",
                "Goods Receipt Note",
                {
                    "grn_number": "GRN-RECON-100",
                    "po_number": "PO-RECON-100",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity_received": "10.0000",
                        }
                    ],
                },
            ),
            (
                "bol.pdf",
                "Bill of Lading",
                {
                    "bol_number": "BOL-RECON-100",
                    "po_number": "PO-RECON-100",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity_shipped": "10.0000",
                        }
                    ],
                },
            ),
        ]

        for file_name, doc_type, extracted_data in document_cases:
            upload_response = self.client.post(
                "/api/documents/uploads/",
                {
                    "workspace_id": str(self.workspace.id),
                    "product_slug": "nexus",
                    "record_id": str(nexus_record.id),
                    "name": file_name,
                    "file_url": f"https://example.com/{file_name}",
                    "file_size_bytes": 1200,
                    "file_format": "file",
                    "skip_remote_processing": True,
                    "document_type": doc_type,
                },
                format="json",
            )
            self.assertEqual(upload_response.status_code, 201)
            task_id = upload_response.json()["task"]["id"]

            complete_response = self.client.post(
                f"/api/documents/tasks/{task_id}/complete/",
                {
                    "status": "completed",
                    "doc_type": doc_type,
                    "extracted_data": extracted_data,
                    "processing_time": 1.1,
                },
                format="json",
            )
            self.assertEqual(complete_response.status_code, 200)

        response = self.client.get(
            "/api/products/nexus/reconciliation/",
            {
                "workspace_id": str(self.workspace.id),
                "record_id": str(nexus_record.id),
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()

        self.assertEqual(len(payload), 1)
        group = payload[0]
        self.assertEqual(group["po_number"], "PO-RECON-100")
        self.assertEqual(group["reconciliation_status"], "matched")
        self.assertEqual(group["document_count"], 4)
        self.assertEqual(group["document_counts"]["purchase_orders"], 1)
        self.assertEqual(group["document_counts"]["invoices"], 1)
        self.assertEqual(group["document_counts"]["goods_receipt_notes"], 1)
        self.assertEqual(group["document_counts"]["delivery_documents"], 1)
        self.assertEqual(group["totals"]["ordered_amount"], "255.00")
        self.assertEqual(group["totals"]["invoiced_amount"], "255.00")
        self.assertEqual(group["totals"]["ordered_quantity"], "10.0000")
        self.assertEqual(group["totals"]["invoiced_quantity"], "10.0000")
        self.assertEqual(group["totals"]["received_quantity"], "10.0000")
        self.assertEqual(group["totals"]["delivered_quantity"], "10.0000")
        self.assertEqual(group["totals"]["amount_variance"], "0.00")
        self.assertEqual(group["match_stages"]["two_way"]["status"], "completed")
        self.assertEqual(group["match_stages"]["three_way"]["status"], "completed")
        self.assertEqual(group["match_stages"]["four_way"]["status"], "completed")
        self.assertEqual(len(group["line_items"]), 1)
        self.assertEqual(group["line_items"][0]["status"], "matched")
        self.assertEqual(group["line_items"][0]["label"], "Line 1")

    def test_nexus_reconciliation_uses_po_line_number_to_link_invoice_and_delivery_docs(self):
        nexus = self._enable_nexus_access()
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Nexus-Reconciliation-PO-Line",
            created_by=self.user,
        )
        NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            created_by=self.user,
            title="Nexus-Reconciliation-PO-Line",
            status="new",
            data={},
        )

        document_cases = [
            (
                "purchase-order.pdf",
                "Purchase Order",
                {
                    "po_number": "PO-RECON-110",
                    "vendor_name": "Acme Supply",
                    "total_amount": "255.00",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 10,
                            "quantity": "10.0000",
                            "extended_amount": "255.00",
                        }
                    ],
                },
            ),
            (
                "invoice.pdf",
                "Invoice",
                {
                    "invoice_number": "INV-RECON-110",
                    "po_number": "PO-RECON-110",
                    "vendor_name": "Acme Supply",
                    "total_amount": "255.00",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "po_line_number": 10,
                            "quantity_invoiced": "10.0000",
                            "line_amount": "255.00",
                        }
                    ],
                },
            ),
            (
                "grn.pdf",
                "Goods Receipt Note",
                {
                    "grn_number": "GRN-RECON-110",
                    "po_number": "PO-RECON-110",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "po_line_number": 10,
                            "quantity_received": "10.0000",
                        }
                    ],
                },
            ),
            (
                "bol.pdf",
                "Bill of Lading",
                {
                    "bol_number": "BOL-RECON-110",
                    "po_number": "PO-RECON-110",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "po_line_number": 10,
                            "quantity_shipped": "10.0000",
                        }
                    ],
                },
            ),
        ]

        for file_name, doc_type, extracted_data in document_cases:
            upload_response = self.client.post(
                "/api/documents/uploads/",
                {
                    "workspace_id": str(self.workspace.id),
                    "product_slug": "nexus",
                    "record_id": str(nexus_record.id),
                    "name": file_name,
                    "file_url": f"https://example.com/{file_name}",
                    "file_size_bytes": 1200,
                    "file_format": "file",
                    "skip_remote_processing": True,
                    "document_type": doc_type,
                },
                format="json",
            )
            self.assertEqual(upload_response.status_code, 201)
            task_id = upload_response.json()["task"]["id"]

            complete_response = self.client.post(
                f"/api/documents/tasks/{task_id}/complete/",
                {
                    "status": "completed",
                    "doc_type": doc_type,
                    "extracted_data": extracted_data,
                    "processing_time": 1.1,
                },
                format="json",
            )
            self.assertEqual(complete_response.status_code, 200)

        response = self.client.get(
            "/api/products/nexus/reconciliation/",
            {
                "workspace_id": str(self.workspace.id),
                "record_id": str(nexus_record.id),
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()

        self.assertEqual(len(payload), 1)
        group = payload[0]
        self.assertEqual(group["po_number"], "PO-RECON-110")
        self.assertEqual(len(group["line_items"]), 1)
        self.assertEqual(group["line_items"][0]["label"], "Line 10")
        self.assertEqual(group["line_items"][0]["status"], "matched")
        self.assertEqual(group["line_items"][0]["ordered_quantity"], "10.0000")
        self.assertEqual(group["line_items"][0]["invoiced_quantity"], "10.0000")
        self.assertEqual(group["line_items"][0]["received_quantity"], "10.0000")
        self.assertEqual(group["line_items"][0]["delivered_quantity"], "10.0000")

    def test_nexus_reconciliation_accepts_proof_of_delivery_without_bill_of_lading(self):
        nexus = self._enable_nexus_access()
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Nexus-Delivery-Fallback",
            created_by=self.user,
        )
        NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            created_by=self.user,
            title="Nexus-Delivery-Fallback",
            status="new",
            data={},
        )

        document_cases = [
            (
                "purchase-order.pdf",
                "Purchase Order",
                {
                    "po_number": "PO-RECON-200",
                    "vendor_name": "Acme Supply",
                    "total_amount": "255.00",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity": "10.0000",
                            "extended_amount": "255.00",
                        }
                    ],
                },
            ),
            (
                "invoice.pdf",
                "Invoice",
                {
                    "invoice_number": "INV-RECON-200",
                    "po_number": "PO-RECON-200",
                    "vendor_name": "Acme Supply",
                    "total_amount": "255.00",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity_invoiced": "10.0000",
                            "line_amount": "255.00",
                        }
                    ],
                },
            ),
            (
                "grn.pdf",
                "Goods Receipt Note",
                {
                    "grn_number": "GRN-RECON-200",
                    "po_number": "PO-RECON-200",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity_received": "10.0000",
                        }
                    ],
                },
            ),
            (
                "pod.pdf",
                "Proof of Delivery",
                {
                    "pod_number": "POD-RECON-200",
                    "po_number": "PO-RECON-200",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                    "line_items": [
                        {
                            "line_number": 1,
                            "part_number": "MAT-100",
                            "description": "Widget",
                            "quantity_delivered": "10.0000",
                        }
                    ],
                },
            ),
        ]

        for file_name, doc_type, extracted_data in document_cases:
            upload_response = self.client.post(
                "/api/documents/uploads/",
                {
                    "workspace_id": str(self.workspace.id),
                    "product_slug": "nexus",
                    "record_id": str(nexus_record.id),
                    "name": file_name,
                    "file_url": f"https://example.com/{file_name}",
                    "file_size_bytes": 1200,
                    "file_format": "file",
                    "skip_remote_processing": True,
                    "document_type": doc_type,
                },
                format="json",
            )
            self.assertEqual(upload_response.status_code, 201)
            task_id = upload_response.json()["task"]["id"]

            complete_response = self.client.post(
                f"/api/documents/tasks/{task_id}/complete/",
                {
                    "status": "completed",
                    "doc_type": doc_type,
                    "extracted_data": extracted_data,
                    "processing_time": 1.1,
                },
                format="json",
            )
            self.assertEqual(complete_response.status_code, 200)

        response = self.client.get(
            "/api/products/nexus/reconciliation/",
            {
                "workspace_id": str(self.workspace.id),
                "record_id": str(nexus_record.id),
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()

        self.assertEqual(len(payload), 1)
        group = payload[0]
        self.assertEqual(group["po_number"], "PO-RECON-200")
        self.assertEqual(group["reconciliation_status"], "matched")
        self.assertEqual(group["document_count"], 4)
        self.assertEqual(group["document_counts"]["delivery_documents"], 1)
        self.assertEqual(group["match_stages"]["four_way"]["status"], "completed")
        self.assertTrue(any(item["document_kind"] == "proof_of_delivery" for item in group["documents"]))

    def test_upload_can_skip_remote_processing_for_demo(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "demo_w2.pdf",
                "file_url": "https://example.com/demo_w2.pdf",
                "file_size_bytes": 4321,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        self.assertEqual(upload_response.json()["status"], "pending")
        self.assertEqual(upload_response.json()["task"]["status"], "pending")

    def test_callback_completion_is_idempotent(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "callback_w2.pdf",
                "file_url": "https://example.com/callback_w2.pdf",
                "file_size_bytes": 999,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task = upload_response.json()["task"]

        first_callback = self.client.post(
            f"/api/documents/tasks/{task['id']}/callback/",
            {
                "callback_token": task["callback_token"],
                "status": "completed",
                "doc_type": "W2",
                "extracted_data": {"wages": "100000"},
            },
            format="json",
        )
        self.assertEqual(first_callback.status_code, 200)

        second_callback = self.client.post(
            f"/api/documents/tasks/{task['id']}/callback/",
            {
                "callback_token": task["callback_token"],
                "status": "completed",
                "doc_type": "W2",
                "extracted_data": {"wages": "100000"},
            },
            format="json",
        )
        self.assertEqual(second_callback.status_code, 200)
        self.assertEqual(second_callback.json()["status"], "completed")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_remote_submission_includes_platform_callback_context(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-123", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "remote_bank_statement.pdf",
                "file_url": "https://example.com/remote_bank_statement.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "document_type": "Bank Statement",
                "azure_model_id": "custom-po-model",
                "azure_model_label": "Purchase Order",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["document_type"], "Bank Statement")
        self.assertEqual(submitted_payload["model_id"], "custom-po-model")
        self.assertEqual(submitted_payload["options"]["product_slug"], "loan")
        self.assertEqual(submitted_payload["options"]["product_record_id"], str(self.record.id))
        self.assertTrue(submitted_payload["options"]["batch_id"])
        self.assertEqual(submitted_payload["options"]["source_system"], "upload")
        self.assertTrue(submitted_payload["options"]["platform_task_id"])
        self.assertTrue(submitted_payload["options"]["callback_token"])
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Purchase Order")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_purchase_order_document_type_defaults_to_purchase_order_azure_model(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-456", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "purchase-order.pdf",
                "file_url": "https://example.com/purchase-order.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "document_type": "PO",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["document_type"], "PO")
        self.assertEqual(submitted_payload["model_id"], "purchase-order")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "purchase-order")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Purchase Order")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "purchase-order")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Purchase Order")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_invoice_document_type_defaults_to_invoice_nexus_model(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-457a", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "invoice.pdf",
                "file_url": "https://example.com/invoice.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "document_type": "Invoice",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["document_type"], "Invoice")
        self.assertEqual(submitted_payload["model_id"], "invoice-nexus")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "invoice-nexus")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Invoice")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "invoice-nexus")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Invoice")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_goods_receipt_document_type_defaults_to_goods_receipt_model(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-457", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "goods-receipt.pdf",
                "file_url": "https://example.com/goods-receipt.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "document_type": "GRN",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["document_type"], "GRN")
        self.assertEqual(submitted_payload["model_id"], "goods-receipt-model")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "goods-receipt-model")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Goods Receipt Note")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "goods-receipt-model")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Goods Receipt Note")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_bill_of_lading_document_type_defaults_to_billoflading_model(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-459", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "bill-of-lading.pdf",
                "file_url": "https://example.com/bill-of-lading.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "document_type": "BOL",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["document_type"], "BOL")
        self.assertEqual(submitted_payload["model_id"], "BillofLading")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "BillofLading")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Bill of Lading")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "BillofLading")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Bill of Lading")


class DocumentRemoteServiceUrlTests(DocumentFlowSetupMixin, TestCase):
    @override_settings(
        FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents",
        FASTAPI_AUTH_TOKEN="shared-token",
    )
    @patch("documents.services.httpx.Client")
    def test_fetch_remote_analysis_models_uses_trailing_slash_catalog_url(self, http_client_cls):
        http_client = MagicMock()
        http_client.__enter__.return_value = http_client
        http_client.__exit__.return_value = None
        response = MagicMock()
        response.raise_for_status.return_value = None
        response.json.return_value = [
            {
                "model_id": "invoice-nexus",
                "display_name": "Invoice",
                "description": "Custom Nexus invoice extraction.",
                "model_type": "custom",
                "source": "azure",
            }
        ]
        http_client.get.return_value = response
        http_client_cls.return_value = http_client

        payload = fetch_remote_analysis_models()

        payload_by_id = {item["model_id"]: item for item in payload}
        self.assertIn("invoice-nexus", payload_by_id)
        self.assertEqual(payload_by_id["invoice-nexus"]["display_name"], "Invoice")
        http_client.get.assert_called_once_with(
            "http://document-processor.test/api/v1/documents/",
            headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer shared-token",
            },
        )

    @override_settings(
        FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents/",
        FASTAPI_AUTH_TOKEN="shared-token",
    )
    @patch("documents.services.httpx.Client")
    def test_create_remote_task_trims_trailing_slash_before_process_suffix(self, http_client_cls):
        http_client = MagicMock()
        http_client.__enter__.return_value = http_client
        http_client.__exit__.return_value = None
        response = MagicMock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"task_id": "remote-123", "status": "pending"}
        http_client.post.return_value = response
        http_client_cls.return_value = http_client

        payload = create_remote_task({"file_url": "https://example.com/invoice.pdf"})

        self.assertEqual(payload["task_id"], "remote-123")
        http_client.post.assert_called_once_with(
            "http://document-processor.test/api/v1/documents/process",
            json={"file_url": "https://example.com/invoice.pdf"},
            headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer shared-token",
            },
        )

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_invoice_model_id_without_label_backfills_invoice_label(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-457b", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "invoice.pdf",
                "file_url": "https://example.com/invoice.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "azure_model_id": "invoice-nexus",
                "azure_model_label": "",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["model_id"], "invoice-nexus")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "invoice-nexus")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Invoice")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "invoice-nexus")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Invoice")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_goods_receipt_model_id_without_label_backfills_goods_receipt_label(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-458", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "goods-receipt.pdf",
                "file_url": "https://example.com/goods-receipt.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "azure_model_id": "goods-receipt-model",
                "azure_model_label": "",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["model_id"], "goods-receipt-model")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "goods-receipt-model")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Goods Receipt Note")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "goods-receipt-model")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Goods Receipt Note")

    @override_settings(FASTAPI_SERVICE_URL="http://document-processor.test/api/v1/documents")
    @patch("documents.services.create_remote_task")
    def test_bill_of_lading_model_id_without_label_backfills_bill_of_lading_label(self, create_remote_task_mock):
        create_remote_task_mock.return_value = {"task_id": "remote-460", "status": "pending"}

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "bill-of-lading.pdf",
                "file_url": "https://example.com/bill-of-lading.pdf",
                "file_size_bytes": 1200,
                "file_format": "file",
                "azure_model_id": "BillofLading",
                "azure_model_label": "",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        submitted_payload = create_remote_task_mock.call_args.args[0]
        self.assertEqual(submitted_payload["model_id"], "BillofLading")
        self.assertEqual(submitted_payload["options"]["azure_model_id"], "BillofLading")
        self.assertEqual(submitted_payload["options"]["azure_model_label"], "Bill of Lading")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "BillofLading")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "Bill of Lading")

    @patch("documents.services.store_document_source")
    def test_upload_can_ingest_into_product_scoped_storage_provider(self, store_document_source_mock):
        captured = {}

        def _fake_store(**kwargs):
            captured.update(kwargs)
            return StoredDocumentResult(
                source_file_url=kwargs["source_url"],
                file_url="https://res.cloudinary.com/demo/raw/upload/workspaces/docs-org/products/loan/records/demo/bank_statement.pdf",
                storage_provider="cloudinary",
                storage_key="workspaces/docs-org/products/loan/records/demo/bank_statement",
                storage_metadata={"storage_path": kwargs["storage_path"]},
            )

        store_document_source_mock.side_effect = _fake_store

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "bank_statement.pdf",
                "file_url": "https://example.com/raw/bank_statement.pdf",
                "storage_provider": "cloudinary",
                "file_size_bytes": 12345,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        uploaded_document = UploadedDocument.objects.get(id=upload_response.json()["id"])
        self.assertEqual(uploaded_document.storage_provider, "cloudinary")
        self.assertEqual(uploaded_document.source_file_url, "https://example.com/raw/bank_statement.pdf")
        self.assertIn("/products/loan/", uploaded_document.file_url)
        self.assertIn("workspaces", captured["storage_path"])
        self.assertIn("products/loan", captured["storage_path"])
        self.assertEqual(uploaded_document.task.request_payload["storage_provider"], "cloudinary")

    def test_upload_collection_can_filter_by_product_slug(self):
        nexus = Product.objects.get(slug="nexus")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=nexus, is_enabled=True)
        nexus_role = Role.objects.get(product=nexus, name="nexus_admin")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=nexus,
            role=nexus_role,
        )
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Vendor Intake",
            created_by=self.user,
        )

        loan_upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "loan-doc.pdf",
                "file_url": "https://example.com/loan-doc.pdf",
                "file_size_bytes": 123,
                "file_format": "pdf",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(loan_upload_response.status_code, 201)

        nexus_upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "record_id": str(nexus_record.id),
                "name": "vendor-invoice.png",
                "file_url": "https://example.com/vendor-invoice.png",
                "file_size_bytes": 456,
                "file_format": "image",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(nexus_upload_response.status_code, 201)

        list_response = self.client.get(
            f"/api/documents/uploads/?workspace_id={self.workspace.id}&product_slug=nexus"
        )
        self.assertEqual(list_response.status_code, 200)
        payload = list_response.json()
        self.assertEqual(len(payload), 1)
        self.assertEqual(payload[0]["name"], "vendor-invoice.png")

    def test_reset_upload_collection_deletes_documents_tasks_and_empty_batches(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "reset-me.pdf",
                "file_url": "https://example.com/reset-me.pdf",
                "file_size_bytes": 321,
                "file_format": "pdf",
                "skip_remote_processing": True,
                "upload_batch_id": "loan-reset-batch",
                "upload_batch_size": 1,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        uploaded_document_id = upload_response.json()["id"]
        task_id = upload_response.json()["task"]["id"]
        self.assertTrue(DocumentBatch.objects.filter(id="loan-reset-batch").exists())

        reset_response = self.client.post(
            "/api/documents/uploads/reset/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
            },
            format="json",
        )
        self.assertEqual(reset_response.status_code, 200)
        payload = reset_response.json()

        self.assertEqual(payload["deleted_documents"], 1)
        self.assertEqual(payload["deleted_tasks"], 1)
        self.assertEqual(payload["deleted_batches"], 1)
        self.assertEqual(payload["deleted_document_ids"], [uploaded_document_id])
        self.assertFalse(UploadedDocument.objects.filter(id=uploaded_document_id).exists())
        self.assertFalse(ProcessingTask.objects.filter(id=task_id).exists())
        self.assertFalse(DocumentBatch.objects.filter(id="loan-reset-batch").exists())
        self.assertTrue(ProductRecord.objects.filter(id=self.record.id).exists())
        self.assertTrue(LoanApplication.objects.filter(id=self.loan_application.id).exists())

    def test_reset_upload_collection_cleans_nexus_workflow_state(self):
        nexus = self._enable_nexus_access()
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Reset Workflow",
            created_by=self.user,
        )
        workflow = NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            created_by=self.user,
            title="Reset Workflow",
            status="active",
            data={},
        )

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "record_id": str(nexus_record.id),
                "name": "purchase-order.pdf",
                "file_url": "https://example.com/purchase-order.pdf",
                "file_size_bytes": 456,
                "file_format": "pdf",
                "skip_remote_processing": True,
                "upload_batch_id": "nexus-reset-batch",
                "upload_batch_size": 1,
                "document_type": "Purchase Order",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task_id = upload_response.json()["task"]["id"]

        complete_response = self.client.post(
            f"/api/documents/tasks/{task_id}/complete/",
            {
                "status": "completed",
                "doc_type": "Purchase Order",
                "extracted_data": {
                    "po_number": "PO-RESET-001",
                    "vendor_name": "Acme Supply",
                    "total_currency": "USD",
                },
            },
            format="json",
        )
        self.assertEqual(complete_response.status_code, 200)

        uploaded_document = UploadedDocument.objects.get(task_id=task_id)
        purchase_order = NexusPurchaseOrder.objects.get(uploaded_document=uploaded_document)
        workflow.refresh_from_db()
        nexus_record.refresh_from_db()
        self.assertIn(str(uploaded_document.id), workflow.data["documents"])
        self.assertEqual(nexus_record.external_ref, "PO-RESET-001")
        self.assertEqual(nexus_record.metadata["last_purchase_order_id"], str(purchase_order.id))

        reset_response = self.client.post(
            "/api/documents/uploads/reset/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "record_id": str(nexus_record.id),
            },
            format="json",
        )
        self.assertEqual(reset_response.status_code, 200)
        payload = reset_response.json()

        self.assertEqual(payload["deleted_documents"], 1)
        self.assertEqual(payload["deleted_tasks"], 1)
        self.assertEqual(payload["deleted_batches"], 1)
        self.assertFalse(UploadedDocument.objects.filter(id=uploaded_document.id).exists())
        self.assertFalse(ProcessingTask.objects.filter(id=task_id).exists())
        self.assertFalse(NexusPurchaseOrder.objects.filter(id=purchase_order.id).exists())
        self.assertTrue(NexusWorkflow.objects.filter(id=workflow.id).exists())

        workflow.refresh_from_db()
        nexus_record.refresh_from_db()
        self.assertEqual(workflow.data, {})
        self.assertEqual(nexus_record.metadata, {})
        self.assertEqual(nexus_record.external_ref, "")

    def test_nexus_upload_uses_automatic_routing_when_override_is_blank(self):
        nexus = self._enable_nexus_access()
        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="PO Intake",
            created_by=self.user,
        )

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "record_id": str(nexus_record.id),
                "name": "purchase-order.pdf",
                "file_url": "https://example.com/purchase-order.pdf",
                "file_size_bytes": 456,
                "file_format": "pdf",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)

        payload = upload_response.json()
        self.assertEqual(payload["task"]["request_payload"]["document_type"], "")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_id"], "")
        self.assertEqual(payload["task"]["request_payload"]["azure_model_label"], "")

    def test_upload_accepts_internal_frontend_service_url(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "frontend-routed-upload.txt",
                "file_url": "http://frontend:3000/api/uploads/test-upload-id",
                "file_size_bytes": 64,
                "file_format": "txt",
                "skip_remote_processing": True,
                "callback_url": "http://backend:8000/api/documents/tasks/test-upload-id/callback/",
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        payload = upload_response.json()
        self.assertEqual(payload["file_url"], "http://frontend:3000/api/uploads/test-upload-id")
        self.assertEqual(
            payload["task"]["request_payload"]["file_url"],
            "http://frontend:3000/api/uploads/test-upload-id",
        )

    def test_document_type_catalog_lists_purchase_order(self):
        response = self.client.get("/api/documents/document-types/")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        purchase_order = next((item for item in payload if item["name"] == "Purchase Order"), None)
        self.assertIsNotNone(purchase_order)
        self.assertEqual(purchase_order["model"], "purchase-order")
        self.assertIsInstance(purchase_order["schema"], dict)
        self.assertIn("fields", purchase_order["schema"])
        self.assertIn("presentation", purchase_order["schema"])

    def test_document_type_catalog_lists_goods_receipt_note(self):
        response = self.client.get("/api/documents/document-types/")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        goods_receipt_note = next((item for item in payload if item["name"] == "Goods Receipt Note"), None)
        self.assertIsNotNone(goods_receipt_note)
        self.assertEqual(goods_receipt_note["model"], "goods-receipt-model")
        self.assertIsInstance(goods_receipt_note["schema"], dict)
        self.assertIn("fields", goods_receipt_note["schema"])
        self.assertIn("presentation", goods_receipt_note["schema"])

    def test_document_type_catalog_lists_bill_of_lading(self):
        response = self.client.get("/api/documents/document-types/")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        bill_of_lading = next((item for item in payload if item["name"] == "Bill of Lading"), None)
        self.assertIsNotNone(bill_of_lading)
        self.assertEqual(bill_of_lading["model"], "BillofLading")
        self.assertIsInstance(bill_of_lading["schema"], dict)
        self.assertIn("fields", bill_of_lading["schema"])
        self.assertIn("presentation", bill_of_lading["schema"])

    @patch(
        "documents.views.fetch_remote_analysis_models",
        return_value=[
            {
                "model_id": "custom-po-model",
                "display_name": "Purchase Order",
                "description": "Custom PO extraction model",
                "model_type": "custom",
                "source": "azure",
                "created_on": None,
                "expires_on": None,
                "tags": {"display_name": "Purchase Order"},
                "is_custom": True,
                "is_prebuilt": False,
            }
        ],
    )
    def test_analysis_model_catalog_returns_remote_models(self, _fetch_remote_analysis_models_mock):
        response = self.client.get("/api/documents/models/")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload[0]["model_id"], "custom-po-model")
        self.assertEqual(payload[0]["display_name"], "Purchase Order")

    def test_nexus_upload_with_title_auto_creates_workflow_and_batch(self):
        self._enable_nexus_access()

        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "title": "Vendor Intake Batch",
                "name": "vendor-invoice.pdf",
                "file_url": "https://example.com/vendor-invoice.pdf",
                "file_size_bytes": 2048,
                "file_format": "pdf",
                "skip_remote_processing": True,
                "upload_batch_id": "nexus-batch-1",
                "upload_batch_size": 1,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        payload = upload_response.json()

        self.assertTrue(payload["product_record"])
        self.assertEqual(payload["batch_id"], "nexus-batch-1")
        self.assertEqual(payload["source_system"], "upload")
        self.assertTrue(
            NexusWorkflow.objects.filter(
                product_record_id=payload["product_record"],
                workspace=self.workspace,
            ).exists()
        )
        self.assertTrue(DocumentBatch.objects.filter(id="nexus-batch-1").exists())

    def test_batch_detail_summarizes_terminal_counts(self):
        first_upload = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "one.pdf",
                "file_url": "https://example.com/one.pdf",
                "file_size_bytes": 100,
                "file_format": "pdf",
                "skip_remote_processing": True,
                "upload_batch_id": "loan-batch-1",
                "upload_batch_size": 2,
            },
            format="json",
        )
        second_upload = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "two.pdf",
                "file_url": "https://example.com/two.pdf",
                "file_size_bytes": 100,
                "file_format": "pdf",
                "skip_remote_processing": True,
                "upload_batch_id": "loan-batch-1",
                "upload_batch_size": 2,
            },
            format="json",
        )
        self.assertEqual(first_upload.status_code, 201)
        self.assertEqual(second_upload.status_code, 201)

        self.client.post(
            f"/api/documents/tasks/{first_upload.json()['task']['id']}/complete/",
            {"status": "completed", "doc_type": "Invoice", "extracted_data": {"invoice": "001"}},
            format="json",
        )
        self.client.post(
            f"/api/documents/tasks/{second_upload.json()['task']['id']}/complete/",
            {"status": "failed", "error_message": "bad file"},
            format="json",
        )

        batch_response = self.client.get("/api/documents/batches/loan-batch-1/")
        self.assertEqual(batch_response.status_code, 200)
        batch_payload = batch_response.json()
        self.assertEqual(batch_payload["total"], 2)
        self.assertEqual(batch_payload["completed"], 1)
        self.assertEqual(batch_payload["failed"], 1)
        self.assertTrue(batch_payload["is_terminal"])

    @patch("documents.views.list_google_drive_files")
    def test_source_summary_reports_upload_and_google_drive_counts(self, list_google_drive_files_mock):
        nexus = self._enable_nexus_access()
        connection = DocumentSourceConnection.objects.create(
            workspace=self.workspace,
            product=nexus,
            provider=SOURCE_GOOGLE_DRIVE,
            status="active",
            created_by=self.user,
            config={"folder_id": "folder-1"},
        )
        connection.set_access_token("token")
        connection.set_refresh_token("refresh-token")
        connection.save(update_fields=["access_token_encrypted", "refresh_token_encrypted", "updated_at"])

        self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "title": "Nexus Summary",
                "name": "pending.pdf",
                "file_url": "https://example.com/pending.pdf",
                "file_size_bytes": 100,
                "file_format": "pdf",
                "skip_remote_processing": True,
            },
            format="json",
        )
        list_google_drive_files_mock.return_value = {
            "folder_id": "folder-1",
            "folder_name": "AP Intake",
            "file_count": 2,
            "files": [],
        }

        response = self.client.get(
            f"/api/documents/sources/summary/?workspace_id={self.workspace.id}&product_slug=nexus"
        )
        self.assertEqual(response.status_code, 200)
        summary_by_key = {item["key"]: item for item in response.json()}
        self.assertEqual(summary_by_key["upload"]["pending_count"], 1)
        self.assertEqual(summary_by_key["upload"]["status"], "active")
        self.assertEqual(summary_by_key["google_drive"]["pending_count"], 2)
        self.assertEqual(summary_by_key["google_drive"]["status"], "connected")

    @patch("documents.views.download_google_drive_file")
    @patch("documents.views.list_google_drive_files")
    def test_google_drive_sync_creates_batch_and_documents(self, list_google_drive_files_mock, download_google_drive_file_mock):
        nexus = self._enable_nexus_access()
        connection = DocumentSourceConnection.objects.create(
            workspace=self.workspace,
            product=nexus,
            provider=SOURCE_GOOGLE_DRIVE,
            status="active",
            created_by=self.user,
            config={"folder_id": "folder-1", "folder_name": "AP Intake"},
        )
        connection.set_access_token("token")
        connection.set_refresh_token("refresh-token")
        connection.save(update_fields=["access_token_encrypted", "refresh_token_encrypted", "updated_at"])

        list_google_drive_files_mock.return_value = {
            "folder_id": "folder-1",
            "folder_name": "AP Intake",
            "file_count": 2,
            "files": [
                {
                    "id": "drive-1",
                    "name": "invoice-1.pdf",
                    "mime_type": "application/pdf",
                    "size": 120,
                    "web_view_link": "https://drive.google.com/file/d/drive-1/view",
                },
                {
                    "id": "drive-2",
                    "name": "invoice-2.pdf",
                    "mime_type": "application/pdf",
                    "size": 140,
                    "web_view_link": "https://drive.google.com/file/d/drive-2/view",
                },
            ],
        }
        download_google_drive_file_mock.return_value = (b"%PDF-1.4", "application/pdf")

        response = self.client.post(
            "/api/documents/sources/google-drive/sync/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "title": "Drive Intake",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        payload = response.json()
        self.assertEqual(payload["queued_count"], 2)
        self.assertEqual(payload["batch"]["source_system"], "google_drive")
        self.assertEqual(
            UploadedDocument.objects.filter(
                workspace=self.workspace,
                source_system="google_drive",
            ).count(),
            2,
        )

    @patch("documents.views.download_google_drive_file")
    @patch("documents.views.list_google_drive_files")
    def test_google_drive_sync_marks_image_files_with_image_format(self, list_google_drive_files_mock, download_google_drive_file_mock):
        nexus = self._enable_nexus_access()
        connection = DocumentSourceConnection.objects.create(
            workspace=self.workspace,
            product=nexus,
            provider=SOURCE_GOOGLE_DRIVE,
            status="active",
            created_by=self.user,
            config={"folder_id": "folder-1", "folder_name": "GRN Intake"},
        )
        connection.set_access_token("token")
        connection.set_refresh_token("refresh-token")
        connection.save(update_fields=["access_token_encrypted", "refresh_token_encrypted", "updated_at"])

        list_google_drive_files_mock.return_value = {
            "folder_id": "folder-1",
            "folder_name": "GRN Intake",
            "file_count": 1,
            "files": [
                {
                    "id": "drive-img-1",
                    "name": "grn-scan.jpg",
                    "mime_type": "image/jpeg",
                    "size": 320,
                    "web_view_link": "https://drive.google.com/file/d/drive-img-1/view",
                }
            ],
        }
        download_google_drive_file_mock.return_value = (b"\xff\xd8\xff\xdb", "image/jpeg")

        response = self.client.post(
            "/api/documents/sources/google-drive/sync/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "title": "GRN Drive Intake",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)

        uploaded_document = UploadedDocument.objects.get(
            workspace=self.workspace,
            source_system="google_drive",
            external_source_id="drive-img-1",
        )
        self.assertEqual(uploaded_document.task.request_payload["file_format"], "image")

    @patch(
        "documents.google_drive.get_google_drive_folder_metadata",
        return_value={"folder_id": "folder-1", "folder_name": "AP Intake", "parent_folder_id": "root"},
    )
    @patch("documents.google_drive._request_google_drive")
    def test_google_drive_listing_filters_already_synced_documents(self, request_google_drive_mock, _folder_metadata_mock):
        nexus = self._enable_nexus_access()
        connection = DocumentSourceConnection.objects.create(
            workspace=self.workspace,
            product=nexus,
            provider=SOURCE_GOOGLE_DRIVE,
            status="active",
            created_by=self.user,
            config={"folder_id": "folder-1"},
        )
        connection.set_access_token("token")
        connection.set_refresh_token("refresh-token")
        connection.token_expires_at = timezone.now() + timedelta(hours=1)
        connection.save()

        nexus_record = ProductRecord.objects.create(
            workspace=self.workspace,
            product=nexus,
            title="Drive Record",
            created_by=self.user,
        )
        NexusWorkflow.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            created_by=self.user,
            title="Drive Record",
        )
        UploadedDocument.objects.create(
            workspace=self.workspace,
            product_record=nexus_record,
            uploaded_by=self.user,
            name="synced.pdf",
            source_file_url="https://drive.google.com/file/d/drive-1/view",
            file_url="https://example.com/synced.pdf",
            source_system="google_drive",
            external_source_id="drive-1",
        )

        class _Response:
            status_code = 200

            def raise_for_status(self):
                return None

            def json(self):
                return {
                    "files": [
                        {
                            "id": "folder-2",
                            "name": "Statements",
                            "mimeType": "application/vnd.google-apps.folder",
                        },
                        {"id": "drive-1", "name": "synced.pdf", "mimeType": "application/pdf", "size": "120"},
                        {"id": "drive-2", "name": "new.pdf", "mimeType": "application/pdf", "size": "240"},
                    ]
                }

        request_google_drive_mock.return_value = _Response()

        listing = list_google_drive_files(
            connection=connection,
            product_access=type("Access", (), {"workspace": self.workspace, "product": nexus})(),
            folder_id="folder-1",
        )
        self.assertEqual(listing["file_count"], 1)
        self.assertEqual(listing["files"][0]["id"], "drive-2")
        self.assertEqual(listing["folder_name"], "AP Intake")
        self.assertEqual(listing["folders"][0]["id"], "folder-2")

    @override_settings(GOOGLE_DRIVE_CLIENT_ID="client-id", GOOGLE_DRIVE_CLIENT_SECRET="client-secret")
    def test_google_drive_listing_exposes_workspace_scoped_connection_state(self):
        self._enable_nexus_access()

        response = self.client.get(
            f"/api/documents/sources/google-drive/files/?workspace_id={self.workspace.id}&product_slug=nexus"
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["connection_status"], "needs_connection")
        self.assertFalse(payload["configured"])
        self.assertTrue(payload["available"])
        self.assertEqual(payload["scope"], "workspace")
        self.assertEqual(payload["workspace_name"], self.workspace.name)
        self.assertIn(self.workspace.name, payload["detail"])

    @override_settings(GOOGLE_DRIVE_CLIENT_ID="client-id", GOOGLE_DRIVE_CLIENT_SECRET="client-secret")
    def test_google_drive_connection_is_isolated_per_workspace(self):
        nexus = self._enable_nexus_access()
        connection = DocumentSourceConnection.objects.create(
            workspace=self.workspace,
            product=nexus,
            provider=SOURCE_GOOGLE_DRIVE,
            status="active",
            created_by=self.user,
            external_account_email="primary@company.com",
        )
        connection.set_access_token("token")
        connection.set_refresh_token("refresh-token")
        connection.token_expires_at = timezone.now() + timedelta(hours=1)
        connection.save()

        second_workspace = Workspace.objects.create(name="Second Org", created_by=self.user)
        WorkspaceMembership.objects.create(user=self.user, workspace=second_workspace, membership_type="owner")
        WorkspaceProduct.objects.create(workspace=second_workspace, product=nexus, is_enabled=True)
        nexus_role = Role.objects.get(product=nexus, name="nexus_admin")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=second_workspace,
            product=nexus,
            role=nexus_role,
        )

        response = self.client.get(
            f"/api/documents/sources/google-drive/files/?workspace_id={second_workspace.id}&product_slug=nexus"
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["connection_status"], "needs_connection")
        self.assertFalse(payload["configured"])
        self.assertEqual(payload["workspace_name"], second_workspace.name)
        self.assertEqual(payload["account_email"], "")

    def test_callback_uses_validated_payload_and_updates_validation_state(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "validated_invoice.pdf",
                "file_url": "https://example.com/validated_invoice.pdf",
                "file_size_bytes": 999,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task = upload_response.json()["task"]

        callback_response = self.client.post(
            f"/api/documents/tasks/{task['id']}/callback/",
            {
                "callback_token": task["callback_token"],
                "status": "completed",
                "doc_type": "Invoice",
                "extracted_data": {"InvoiceId": "bad", "unexpected": "value"},
                "validated_data": {"InvoiceId": "bad"},
                "raw_result_data": {
                    "documents": [
                        {
                            "doc_type": "Invoice",
                            "fields": {"InvoiceId": {"content": "bad"}, "unexpected": {"content": "value"}},
                        }
                    ]
                },
                "validated_status": "rejected",
                "validation_errors": [
                    {"type": "missing_data", "data": "Required field 'Vendor Name' is missing from the result"}
                ],
            },
            format="json",
        )
        self.assertEqual(callback_response.status_code, 200)
        self.assertEqual(
            callback_response.json()["raw_result_data"],
            {
                "documents": [
                    {
                        "doc_type": "Invoice",
                        "fields": {"InvoiceId": {"content": "bad"}, "unexpected": {"content": "value"}},
                    }
                ]
            },
        )

        uploaded_document = UploadedDocument.objects.get(task_id=task["id"])
        self.assertEqual(uploaded_document.validated_status, "rejected")
        self.assertEqual(uploaded_document.extracted_payload, {"InvoiceId": "bad"})
        self.assertEqual(
            uploaded_document.raw_extracted_payload,
            {
                "documents": [
                    {
                        "doc_type": "Invoice",
                        "fields": {"InvoiceId": {"content": "bad"}, "unexpected": {"content": "value"}},
                    }
                ]
            },
        )
        self.assertEqual(uploaded_document.task.raw_result_data, uploaded_document.raw_extracted_payload)
        self.assertIn("Vendor Name", uploaded_document.notes)

    def test_callback_persists_detected_model_id_for_auto_classified_document(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "classified_invoice.pdf",
                "file_url": "https://example.com/classified_invoice.pdf",
                "file_size_bytes": 999,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task = upload_response.json()["task"]
        self.assertEqual(task["request_payload"]["azure_model_id"], "")

        callback_response = self.client.post(
            f"/api/documents/tasks/{task['id']}/callback/",
            {
                "callback_token": task["callback_token"],
                "status": "completed",
                "doc_type": "Invoice",
                "model_id": "prebuilt-invoice",
                "extracted_data": {"InvoiceId": "INV-001"},
                "raw_result_data": {
                    "analyzeResult": {"modelId": "prebuilt-invoice"},
                    "documents": [{"doc_type": "Invoice"}],
                },
            },
            format="json",
        )
        self.assertEqual(callback_response.status_code, 200)
        self.assertEqual(callback_response.json()["model_id"], "prebuilt-invoice")
        self.assertEqual(callback_response.json()["request_payload"]["azure_model_id"], "prebuilt-invoice")
        self.assertEqual(callback_response.json()["request_payload"]["azure_model_label"], "Invoice")

        uploaded_document = UploadedDocument.objects.get(task_id=task["id"])
        uploaded_document.task.refresh_from_db()
        self.assertEqual(uploaded_document.task.request_payload["azure_model_id"], "prebuilt-invoice")
        self.assertEqual(uploaded_document.task.request_payload["azure_model_label"], "Invoice")
        self.assertEqual(uploaded_document.document_type.name, "Invoice")
        self.assertEqual(uploaded_document.document_type.model, "invoice-nexus")

    def test_callback_uses_model_id_to_classify_custom_invoice_without_doc_type(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "classified_invoice_nexus.pdf",
                "file_url": "https://example.com/classified_invoice_nexus.pdf",
                "file_size_bytes": 999,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task = upload_response.json()["task"]

        callback_response = self.client.post(
            f"/api/documents/tasks/{task['id']}/callback/",
            {
                "callback_token": task["callback_token"],
                "status": "completed",
                "model_id": "invoice-nexus",
                "extracted_data": {"invoice_number": "INV-100", "po_number": "PO-100"},
                "raw_result_data": {
                    "analyzeResult": {"modelId": "invoice-nexus"},
                },
            },
            format="json",
        )
        self.assertEqual(callback_response.status_code, 200)
        self.assertEqual(callback_response.json()["request_payload"]["azure_model_id"], "invoice-nexus")
        self.assertEqual(callback_response.json()["request_payload"]["azure_model_label"], "Invoice")
        self.assertEqual(callback_response.json()["detected_document_type"], "Invoice")

        uploaded_document = UploadedDocument.objects.get(task_id=task["id"])
        uploaded_document.task.refresh_from_db()
        self.assertEqual(uploaded_document.task.detected_document_type, "Invoice")
        self.assertEqual(uploaded_document.document_type.name, "Invoice")
        self.assertEqual(uploaded_document.document_type.model, "invoice-nexus")

    def test_callback_uses_model_id_to_classify_bill_of_lading_without_doc_type(self):
        upload_response = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "record_id": str(self.record.id),
                "name": "classified_bol.pdf",
                "file_url": "https://example.com/classified_bol.pdf",
                "file_size_bytes": 999,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload_response.status_code, 201)
        task = upload_response.json()["task"]

        callback_response = self.client.post(
            f"/api/documents/tasks/{task['id']}/callback/",
            {
                "callback_token": task["callback_token"],
                "status": "completed",
                "model_id": "BillofLading",
                "extracted_data": {"bol_number": "BOL-100", "po_number": "PO-100"},
                "raw_result_data": {
                    "analyzeResult": {"modelId": "BillofLading"},
                },
            },
            format="json",
        )
        self.assertEqual(callback_response.status_code, 200)
        self.assertEqual(callback_response.json()["request_payload"]["azure_model_id"], "BillofLading")
        self.assertEqual(callback_response.json()["request_payload"]["azure_model_label"], "Bill of Lading")
        self.assertEqual(callback_response.json()["detected_document_type"], "Bill of Lading")

        uploaded_document = UploadedDocument.objects.get(task_id=task["id"])
        uploaded_document.task.refresh_from_db()
        self.assertEqual(uploaded_document.task.detected_document_type, "Bill of Lading")
        self.assertEqual(uploaded_document.document_type.name, "Bill of Lading")
        self.assertEqual(uploaded_document.document_type.model, "BillofLading")
