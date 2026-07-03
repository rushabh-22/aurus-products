from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.menu_service import ensure_platform_menus
from billing.models import PricingPlan, PricingPlanProduct
from companies.models import CompanyProfile
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.registry import ensure_default_products


@override_settings(FASTAPI_SERVICE_URL="")
class PlatformDemoFlowTests(TestCase):
    def setUp(self):
        ensure_default_products()
        ensure_platform_menus()
        self.client = APIClient()
        self.ops = get_user_model().objects.create_user(
            username="ops@example.com",
            email="ops@example.com",
            password="pass1234",
            is_staff=True,
        )
        self.loan = Product.objects.get(slug="loan")
        self.nexus = Product.objects.get(slug="nexus")
        self.plan = PricingPlan.objects.create(
            slug="starter",
            name="Starter",
            description="Starter",
            base_price="29.00",
            document_credits_per_month=250,
            is_active=True,
            is_featured=True,
        )
        PricingPlanProduct.objects.create(plan=self.plan, product=self.loan, is_enabled=True, user_limit=5)
        PricingPlanProduct.objects.create(plan=self.plan, product=self.nexus, is_enabled=True, user_limit=5)

    def test_demo_flow_registers_approves_enables_and_processes_document(self):
        registration = self.client.post(
            "/api/companies/registrations/",
            {
                "email": "owner@example.com",
                "password": "pass1234",
                "first_name": "Owner",
                "last_name": "User",
                "workspace_name": "North Branch",
                "display_name": "North Branch",
                "agreement_accepted": True,
                "training_acknowledged": True,
                "purpose_acknowledged": True,
            },
            format="json",
        )
        self.assertEqual(registration.status_code, 201)
        workspace_id = registration.json()["workspace"]["id"]
        owner = get_user_model().objects.get(email="owner@example.com")

        self.client.force_authenticate(user=self.ops)
        approval = self.client.post(
            f"/api/companies/{workspace_id}/approval/",
            {"status": "approved", "due_diligence_status": "approved"},
            format="json",
        )
        self.assertEqual(approval.status_code, 200)
        workspace = CompanyProfile.objects.get(workspace_id=workspace_id).workspace

        self.client.force_authenticate(user=owner)
        apply_plan = self.client.post(
            "/api/billing/onboarding/apply-plan/",
            {
                "workspace_id": workspace_id,
                "plan_id": str(self.plan.id),
                "onboarding_type": "organization",
                "company_name": "North Branch",
                "contact_name": "Owner User",
                "billing_email": "owner@example.com",
            },
            format="json",
        )
        self.assertEqual(apply_plan.status_code, 200)
        self.assertEqual(WorkspaceProduct.objects.filter(workspace=workspace, is_enabled=True).count(), 2)

        assigned_roles = set(
            UserProductRoleAssignment.objects.filter(
                user=owner,
                workspace=workspace,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
        self.assertEqual(assigned_roles, {"client_admin", "nexus_admin"})

        discovery = self.client.get(f"/api/products/discover/?workspace_id={workspace_id}")
        self.assertEqual(discovery.status_code, 200)
        self.assertEqual(len(discovery.json()["products"]), 2)

        role_switch = self.client.post(
            "/api/auth/context/switch/",
            {
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "access_mode": "live",
                "save_as_default": True,
            },
            format="json",
        )
        self.assertEqual(role_switch.status_code, 200)
        self.assertEqual(role_switch.json()["current_context"]["product"]["slug"], "loan")

        emit = self.client.post(
            "/api/notifications/events/emit/",
            {
                "workspace_id": workspace_id,
                "recipient_email": "owner@example.com",
                "event_code": "postman_demo_notification",
                "context": {"message": "Welcome to the demo"},
            },
            format="json",
        )
        self.assertEqual(emit.status_code, 201)

        loan_create = self.client.post(
            "/api/products/loan/",
            {
                "workspace_id": workspace_id,
                "loan_id": "LN-001",
                "amount": "1000.00",
                "status": "new",
                "title": "Loan-001",
            },
            format="json",
        )
        self.assertEqual(loan_create.status_code, 201)

        upload = self.client.post(
            "/api/documents/uploads/",
            {
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "record_id": loan_create.json()["product_record_id"],
                "name": "bank_statement.pdf",
                "file_url": "https://example.com/bank_statement.pdf",
                "file_size_bytes": 123,
                "file_format": "file",
                "skip_remote_processing": True,
            },
            format="json",
        )
        self.assertEqual(upload.status_code, 201)
        complete = self.client.post(
            f"/api/documents/tasks/{upload.json()['task']['id']}/complete/",
            {
                "status": "completed",
                "doc_type": "Bank Statement",
                "extracted_data": {"balance": "12000"},
            },
            format="json",
        )
        self.assertEqual(complete.status_code, 200)
