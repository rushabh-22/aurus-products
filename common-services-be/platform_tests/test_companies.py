from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.menu_service import ensure_platform_menus
from accounts.models import Role
from companies.models import CompanyProfile
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


class CompanyOnboardingTests(TestCase):
    def setUp(self):
        ensure_default_products()
        ensure_platform_menus()
        self.client = APIClient()
        self.approver = get_user_model().objects.create_user(
            username="ops@example.com",
            email="ops@example.com",
            password="pass1234",
            is_staff=True,
        )

    def test_registration_creates_pending_company(self):
        response = self.client.post(
            "/api/companies/registrations/",
            {
                "email": "owner@example.com",
                "password": "pass1234",
                "first_name": "Owner",
                "last_name": "User",
                "workspace_name": "North Branch",
                "display_name": "North Branch",
                "legal_name": "North Branch LLC",
                "agreement_accepted": True,
                "training_acknowledged": True,
                "purpose_acknowledged": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        workspace_id = response.json()["workspace"]["id"]
        company = CompanyProfile.objects.get(workspace_id=workspace_id)
        self.assertEqual(company.status, "pending_review")
        self.assertEqual(company.workspace.status, "trial")

    def test_staff_can_approve_company(self):
        owner = get_user_model().objects.create_user(
            username="owner@example.com",
            email="owner@example.com",
            password="pass1234",
        )
        workspace = Workspace.objects.create(name="North Branch", created_by=owner, status="trial")
        WorkspaceMembership.objects.create(user=owner, workspace=workspace, membership_type="owner")
        CompanyProfile.objects.create(
            workspace=workspace,
            display_name="North Branch",
            legal_name="North Branch LLC",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        self.client.force_authenticate(user=self.approver)
        response = self.client.post(
            f"/api/companies/{workspace.id}/approval/",
            {
                "status": "approved",
                "due_diligence_status": "approved",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        company = CompanyProfile.objects.get(workspace=workspace)
        self.assertEqual(company.status, "approved")
        self.assertEqual(company.approved_by, self.approver)
        self.assertEqual(company.workspace.status, "active")

    def test_individual_registration_auto_approves_workspace(self):
        response = self.client.post(
            "/api/companies/registrations/",
            {
                "registration_type": "individual",
                "email": "solo@example.com",
                "password": "pass1234",
                "first_name": "Solo",
                "last_name": "Founder",
                "agreement_accepted": True,
                "training_acknowledged": True,
                "purpose_acknowledged": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        workspace_id = response.json()["workspace"]["id"]
        workspace = Workspace.objects.get(id=workspace_id)
        company = CompanyProfile.objects.get(workspace=workspace)

        self.assertEqual(company.onboarding_type, "individual")
        self.assertEqual(company.display_name, "Solo Founder")
        self.assertEqual(company.legal_name, "Solo Founder")
        self.assertEqual(company.company_type, "individual")
        self.assertEqual(company.status, "approved")
        self.assertEqual(company.due_diligence_status, "approved")
        self.assertIsNone(company.approved_by)
        self.assertIsNotNone(company.approved_at)
        self.assertEqual(workspace.status, "active")
        self.assertEqual(workspace.metadata["onboarding_state"], "approved")
        self.assertEqual(workspace.name, "Solo Founder Workspace")

    def test_platform_admin_clients_excludes_individual_internal_profiles(self):
        owner = get_user_model().objects.create_user(
            username="org-owner@example.com",
            email="org-owner@example.com",
            password="pass1234",
        )
        org_workspace = Workspace.objects.create(name="North Branch", created_by=owner, status="active")
        WorkspaceMembership.objects.create(user=owner, workspace=org_workspace, membership_type="owner")
        CompanyProfile.objects.create(
            workspace=org_workspace,
            onboarding_type="organization",
            display_name="North Branch",
            legal_name="North Branch LLC",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        borrower = get_user_model().objects.create_user(
            username="borrower@example.com",
            email="borrower@example.com",
            password="pass1234",
        )
        borrower_workspace = Workspace.objects.create(name="Borrower Workspace", created_by=borrower, status="active")
        WorkspaceMembership.objects.create(user=borrower, workspace=borrower_workspace, membership_type="owner")
        CompanyProfile.objects.create(
            workspace=borrower_workspace,
            onboarding_type="individual",
            display_name="Borrower User",
            legal_name="Borrower User",
            company_type="individual",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        client_admin = get_user_model().objects.create_user(
            username="client-admin@example.com",
            email="client-admin@example.com",
            password="pass1234",
        )
        admin_workspace = Workspace.objects.create(name="Admin Workspace", created_by=client_admin, status="active")
        WorkspaceMembership.objects.create(user=client_admin, workspace=admin_workspace, membership_type="owner")
        CompanyProfile.objects.create(
            workspace=admin_workspace,
            onboarding_type="individual",
            display_name="Admin Owner",
            legal_name="Admin Owner",
            company_type="individual",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )
        loan = Product.objects.get(slug="loan")
        WorkspaceProduct.objects.create(workspace=admin_workspace, product=loan, is_enabled=True)
        UserProductRoleAssignment.objects.create(
            user=client_admin,
            workspace=admin_workspace,
            product=loan,
            role=Role.objects.get(product=loan, name="client_admin"),
            is_active=True,
        )

        self.client.force_authenticate(user=self.approver)
        response = self.client.get("/api/platform-admin/companies/?product_slug=loan")

        self.assertEqual(response.status_code, 200)
        names = [item["display_name"] for item in response.json()]
        self.assertEqual(names, ["Admin Owner", "North Branch"])

        detail_response = self.client.get(f"/api/platform-admin/companies/{borrower_workspace.id}/")
        self.assertEqual(detail_response.status_code, 404)
