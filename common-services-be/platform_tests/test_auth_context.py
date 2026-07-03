import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings
from unittest.mock import patch
from rest_framework.test import APIClient

from accounts.menu_service import ensure_platform_menus
from accounts.models import LoanOfficerProfile, Menu, Role
from companies.models import CompanyProfile
from products.models import Product, UserProductPreference, UserProductRoleAssignment, UserWorkspacePreference, WorkspaceProduct
from products.modules.loan.models import LoanApplication as NativeLoanApplication
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


@override_settings(FASTAPI_SERVICE_URL="")
class AuthContextTests(TestCase):
    def setUp(self):
        ensure_default_products()
        ensure_platform_menus()
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="owner@example.com",
            email="owner@example.com",
            password="pass1234",
            first_name="Owner",
            last_name="User",
        )
        self.workspace = Workspace.objects.create(name="North Branch", created_by=self.user)
        WorkspaceMembership.objects.create(
            user=self.user,
            workspace=self.workspace,
            membership_type="owner",
        )
        self.loan = Product.objects.get(slug="loan")
        self.nexus = Product.objects.get(slug="nexus")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=self.loan)
        WorkspaceProduct.objects.create(workspace=self.workspace, product=self.nexus)
        self.client_admin_role = Role.objects.get(product=self.loan, name="client_admin")
        self.underwriter_role = Role.objects.get(product=self.loan, name="underwriter")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.loan,
            role=self.client_admin_role,
        )
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.loan,
            role=self.underwriter_role,
        )
        UserWorkspacePreference.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.loan,
            access_mode="live",
            role=self.client_admin_role,
        )

    def test_login_uses_saved_default_context(self):
        response = self.client.post(
            "/api/auth/login/",
            {
                "identifier": "owner@example.com",
                "password": "pass1234",
                "workspace_id": str(self.workspace.id),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["session"]["current_context"]["product"]["slug"],
            "loan",
        )
        self.assertEqual(
            response.json()["session"]["current_context"]["role"],
            "client_admin",
        )
        self.assertEqual(
            response.json()["session"]["current_context"]["roles"],
            ["client_admin"],
        )

    def test_login_works_without_csrf_when_browser_sends_session_cookie(self):
        browser_client = Client(enforce_csrf_checks=True)
        browser_client.force_login(self.user)

        response = browser_client.post(
            "/api/auth/login/",
            data={
                "identifier": "owner@example.com",
                "password": "pass1234",
                "workspace_id": str(self.workspace.id),
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["session"]["current_context"]["product"]["slug"],
            "loan",
        )

    def test_context_switch_can_persist_demo_context(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.put(
            "/api/auth/preferences/default-context/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "access_mode": "demo",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["current_context"]["product"]["slug"],
            "nexus",
        )
        self.assertEqual(
            response.json()["current_context"]["access_mode"],
            "demo",
        )

        preference = UserWorkspacePreference.objects.get(user=self.user, workspace=self.workspace)
        self.assertEqual(preference.product.slug, "nexus")
        self.assertEqual(preference.access_mode, "demo")
        self.assertIsNone(preference.role)

    def test_legacy_check_auth_uses_requested_product_roles(self):
        nexus_role = Role.objects.get(product=self.nexus, name="nexus_admin")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.nexus,
            role=nexus_role,
        )
        self.client.force_authenticate(user=self.user)

        response = self.client.get(
            "/api/legacy-auth/check-auth/?product_slug=nexus&selectedRole=nexus_admin"
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        payload = response.json()["user"]
        self.assertEqual(payload["role"], ["nexus_admin"])
        self.assertEqual(payload["activeRole"], "nexus_admin")

    def test_legacy_register_maps_client_admin_to_requested_product_admin_role(self):
        response = self.client.post(
            "/api/legacy-auth/register/",
            {
                "email": "nexus-owner@example.com",
                "password": "pass1234",
                "first_name": "Nexus",
                "last_name": "Owner",
                "registration_type": "organization",
                "role": "client_admin",
                "product_slug": "nexus",
                "company_name": "Nexus Org",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        payload = response.json()["user"]
        self.assertEqual(payload["role"], ["nexus_admin"])
        self.assertTrue(payload["client_id"].startswith("nexus-"))
        self.assertFalse(Role.objects.filter(product=self.nexus, name="client_admin").exists())

    def test_legacy_register_attaches_loan_applicant_referral(self):
        loan_officer = get_user_model().objects.create_user(
            username="officer@example.com",
            email="officer@example.com",
            password="pass1234",
            first_name="Lena",
            last_name="Officer",
        )
        profile = LoanOfficerProfile.objects.create(
            user=loan_officer,
            company_name="North Branch",
            verification_status="approved",
        )

        response = self.client.post(
            "/api/legacy-auth/register/",
            {
                "email": "borrower@example.com",
                "password": "pass1234",
                "first_name": "Bree",
                "last_name": "Borrower",
                "role": "loan_applicant",
                "product_slug": "loan",
                "ref": profile.referral_code,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        borrower = get_user_model().objects.get(email="borrower@example.com")
        self.assertEqual(borrower.referred_by, loan_officer)
        self.assertEqual(response.json()["user"]["role"], ["loan_applicant"])
        self.assertEqual(response.json()["user"]["referred_by"]["id"], loan_officer.id)
        self.assertTrue(response.json()["user"]["referred_by"]["is_active"])
        self.assertTrue(response.json()["user"]["referred_by"]["has_loan_officer_profile"])
        self.assertEqual(response.json()["user"]["referred_by"]["verification_status"], "approved")
        self.assertTrue(response.json()["user"]["loan_application"]["loan_id"].startswith("DK-"))
        self.assertTrue(
            NativeLoanApplication.objects.filter(
                applicant=borrower,
                loan_id=response.json()["user"]["loan_application"]["loan_id"],
            ).exists()
        )

    def test_legacy_login_repairs_missing_loan_applicant_application(self):
        borrower = get_user_model().objects.create_user(
            username="existing-borrower@example.com",
            email="existing-borrower@example.com",
            password="pass1234",
            first_name="Existing",
            last_name="Borrower",
        )
        workspace = Workspace.objects.create(name="Existing Borrower Workspace", created_by=borrower)
        WorkspaceMembership.objects.create(
            user=borrower,
            workspace=workspace,
            membership_type="owner",
        )
        WorkspaceProduct.objects.create(workspace=workspace, product=self.loan)
        applicant_role = Role.objects.get(product=self.loan, name="loan_applicant")
        borrower.roles.add(applicant_role)
        UserProductRoleAssignment.objects.create(
            user=borrower,
            workspace=workspace,
            product=self.loan,
            role=applicant_role,
        )

        self.assertFalse(NativeLoanApplication.objects.filter(applicant=borrower).exists())

        response = self.client.post(
            "/api/legacy-auth/login/",
            {
                "email": "existing-borrower@example.com",
                "password": "pass1234",
                "product_slug": "loan",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        loan_payload = response.json()["user"]["loan_application"]
        self.assertTrue(loan_payload["loan_id"].startswith("DK-"))
        self.assertTrue(
            NativeLoanApplication.objects.filter(
                applicant=borrower,
                loan_id=loan_payload["loan_id"],
            ).exists()
        )

    def test_legacy_1003_get_and_save_uses_native_loan_application(self):
        loan_officer = get_user_model().objects.create_user(
            username="compat-officer@example.com",
            email="compat-officer@example.com",
            password="pass1234",
            first_name="Compat",
            last_name="Officer",
        )
        profile = LoanOfficerProfile.objects.create(
            user=loan_officer,
            company_name="Compat Branch",
            verification_status="approved",
        )
        register_response = self.client.post(
            "/api/legacy-auth/register/",
            {
                "email": "compat-borrower@example.com",
                "password": "pass1234",
                "first_name": "Compat",
                "last_name": "Borrower",
                "role": "loan_applicant",
                "product_slug": "loan",
                "ref": profile.referral_code,
            },
            format="json",
        )
        self.assertEqual(register_response.status_code, 201)
        loan_id = register_response.json()["user"]["loan_application"]["loan_id"]
        borrower = get_user_model().objects.get(email="compat-borrower@example.com")
        self.client.force_authenticate(user=borrower)

        get_response = self.client.get(f"/api/core/get-loan/?loan_id={loan_id}")
        self.assertEqual(get_response.status_code, 200)
        self.assertEqual(get_response.json()["loan"]["loan_id"], loan_id)
        self.assertEqual(get_response.json()["uploaded_files"], [])
        self.assertEqual(
            get_response.json()["loan"]["form_data"]["borrower-info"]["email"],
            "compat-borrower@example.com",
        )

        save_response = self.client.post(
            "/api/core/save-form-data/",
            {
                "loan_id": loan_id,
                "form_data": json.dumps(
                    {
                        "borrower-info": {
                            "fullName": "Compat Saved",
                            "email": "compat-borrower@example.com",
                        },
                        "income": {"incomes": []},
                    }
                ),
                "page_statuses": json.dumps({"borrower-info": "Completed"}),
                "all_borrowers": json.dumps([]),
                "extracted_data": json.dumps({}),
                "identities": json.dumps([]),
            },
            format="json",
        )
        self.assertEqual(save_response.status_code, 200)

        get_response = self.client.get(f"/api/core/get-loan/?loan_id={loan_id}")
        self.assertEqual(get_response.status_code, 200)
        self.assertEqual(
            get_response.json()["loan"]["form_data"]["borrower-info"]["fullName"],
            "Compat Saved",
        )
        self.assertEqual(
            get_response.json()["loan"]["page_statuses"]["borrower-info"],
            "Completed",
        )

    def test_legacy_register_rejects_loan_applicant_without_valid_referral(self):
        response = self.client.post(
            "/api/legacy-auth/register/",
            {
                "email": "borrower-no-ref@example.com",
                "password": "pass1234",
                "first_name": "No",
                "last_name": "Ref",
                "role": "loan_applicant",
                "product_slug": "loan",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 422)
        self.assertFalse(get_user_model().objects.filter(email="borrower-no-ref@example.com").exists())

    @patch("accounts.legacy_views._verify_firebase_token")
    def test_legacy_firebase_referral_registers_loan_applicant(self, verify_token):
        loan_officer = get_user_model().objects.create_user(
            username="google-officer@example.com",
            email="google-officer@example.com",
            password="pass1234",
            first_name="Gina",
            last_name="Officer",
        )
        profile = LoanOfficerProfile.objects.create(
            user=loan_officer,
            company_name="Google Branch",
            verification_status="approved",
        )
        verify_token.return_value = {
            "email": "google-borrower@example.com",
            "given_name": "Google",
            "family_name": "Borrower",
        }

        response = self.client.post(
            "/api/legacy-auth/firebase/",
            {
                "token": "firebase-token",
                "product_slug": "loan",
                "ref": profile.referral_code,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["user_created"])
        borrower = get_user_model().objects.get(email="google-borrower@example.com")
        self.assertEqual(borrower.referred_by, loan_officer)
        self.assertEqual(response.json()["user"]["role"], ["loan_applicant"])
        self.assertEqual(response.json()["user"]["referred_by"]["id"], loan_officer.id)
        self.assertEqual(response.json()["user"]["referred_by"]["verification_status"], "approved")

    @patch("accounts.legacy_views._verify_firebase_token")
    def test_google_registration_keeps_requested_product_context(self, verify_token):
        verify_token.return_value = {
            "email": "google-nexus@example.com",
            "given_name": "Google",
            "family_name": "Owner",
        }

        response = self.client.post(
            "/api/legacy-auth/firebase/",
            {
                "token": "firebase-token",
                "registration_type": "organization",
                "role": "client_admin",
                "product_slug": "nexus",
                "company_name": "Google Nexus Org",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["user_created"])
        payload = response.json()["user"]
        self.assertEqual(payload["role"], ["nexus_admin"])
        self.assertEqual(payload["organization"]["verification_status"], "pending_review")
        self.assertTrue(payload["client_id"].startswith("nexus-"))

    @patch("accounts.platform_views._verify_google_credential")
    def test_platform_google_registration_waits_for_requested_product_approval(self, verify_credential):
        approver = get_user_model().objects.create_user(
            username="google-approver@example.com",
            email="google-approver@example.com",
            password="pass1234",
            is_staff=True,
        )

        for product_slug, expected_role in (
            ("loan", "client_admin"),
            ("nexus", "nexus_admin"),
            ("provenza", "client_admin"),
        ):
            with self.subTest(product_slug=product_slug):
                email = f"google-{product_slug}@example.com"
                verify_credential.return_value = {
                    "email": email,
                    "given_name": "Google",
                    "family_name": product_slug.title(),
                    "name": f"Google {product_slug.title()}",
                }
                self.client.force_authenticate(user=None)

                register_response = self.client.post(
                    "/api/auth/google/",
                    {
                        "credential": f"google-token-{product_slug}",
                        "product_slug": product_slug,
                        "workspace_name": f"{product_slug.title()} Google Org",
                        "display_name": f"{product_slug.title()} Google Org",
                        "legal_name": f"{product_slug.title()} Google Org LLC",
                        "company_type": "healthcare provider",
                        "agreement_accepted": True,
                        "training_acknowledged": True,
                        "purpose_acknowledged": True,
                    },
                    format="json",
                )

                self.assertEqual(register_response.status_code, 200)
                pending_session = register_response.json()["session"]
                self.assertEqual(pending_session["active_workspace"]["company_status"], "pending_review")
                self.assertIsNone(pending_session["current_context"])
                self.assertEqual(pending_session["menu_items"], [])

                google_user = get_user_model().objects.get(email=email)
                workspace = Workspace.objects.get(created_by=google_user, name=f"{product_slug.title()} Google Org")
                company = CompanyProfile.objects.get(workspace=workspace)
                self.assertEqual(company.status, "pending_review")
                self.assertEqual(workspace.metadata["requested_product_slug"], product_slug)
                self.assertEqual(company.compliance_metadata["requested_product_slug"], product_slug)

                self.client.force_authenticate(user=approver)
                approval_response = self.client.post(
                    f"/api/platform-admin/companies/{workspace.id}/approval/",
                    {
                        "status": "approved",
                        "due_diligence_status": "approved",
                        "product_slugs": [product_slug],
                    },
                    format="json",
                )

                self.assertEqual(approval_response.status_code, 200)
                self.assertIn("no-store", approval_response["Cache-Control"])
                enabled_product_slugs = {
                    product["slug"]
                    for product in approval_response.json()["enabled_products"]
                }
                self.assertEqual(enabled_product_slugs, {product_slug})
                self.assertTrue(
                    WorkspaceProduct.objects.filter(
                        workspace=workspace,
                        product__slug=product_slug,
                        is_enabled=True,
                    ).exists()
                )
                self.assertTrue(
                    UserProductRoleAssignment.objects.filter(
                        user=google_user,
                        workspace=workspace,
                        product__slug=product_slug,
                        role__name=expected_role,
                        is_active=True,
                    ).exists()
                )

                self.client.force_authenticate(user=google_user)
                session_response = self.client.get(f"/api/auth/session/?workspace_id={workspace.id}")
                self.assertEqual(session_response.status_code, 200)
                session_context = session_response.json()["current_context"]
                self.assertEqual(session_context["product"]["slug"], product_slug)
                self.assertEqual(session_context["role"], expected_role)
                self.assertTrue(session_context["menu_items"])

    def test_context_switch_defaults_to_primary_role_menu_items(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/auth/context/switch/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "access_mode": "live",
                "save_as_default": False,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        current_context = response.json()["current_context"]
        self.assertEqual(current_context["role"], "client_admin")
        self.assertEqual(current_context["roles"], ["client_admin"])
        menu_names = [item["name"] for item in current_context["menu_items"]]
        self.assertIn("Loan Dashboard", menu_names)
        self.assertEqual(response.json()["menu_items"], current_context["menu_items"])

    def test_context_switch_with_role_name_returns_role_specific_menu_items(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/auth/context/switch/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "access_mode": "live",
                "role_name": "underwriter",
                "save_as_default": False,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        current_context = response.json()["current_context"]
        self.assertEqual(current_context["role"], "underwriter")
        self.assertEqual(current_context["roles"], ["underwriter"])
        menu_names = [item["name"] for item in current_context["menu_items"]]
        self.assertIn("Underwriter", menu_names)
        self.assertNotIn("Loan Dashboard", menu_names)

    def test_loan_applicant_menu_lands_on_application_form(self):
        self.client.force_authenticate(user=self.user)
        applicant_role = Role.objects.get(product=self.loan, name="loan_applicant")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.loan,
            role=applicant_role,
        )

        response = self.client.post(
            "/api/auth/context/switch/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "access_mode": "live",
                "role_name": "loan_applicant",
                "save_as_default": False,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        current_context = response.json()["current_context"]
        self.assertEqual(current_context["role"], "loan_applicant")
        self.assertEqual(current_context["landing_route"], "/1003-form")
        self.assertIn("/1003-form", [item["url"] for item in current_context["menu_items"]])

    def test_preferences_endpoint_returns_saved_preference_and_available_contexts(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get(f"/api/auth/preferences/?workspace_id={self.workspace.id}")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["saved_preference"]["product"]["slug"], "loan")
        self.assertEqual(payload["saved_preference"]["role"], "client_admin")
        self.assertTrue(payload["preferences"])
        self.assertIn("product_preferences", payload)
        self.assertTrue(payload["menu_items"])

    def test_product_landing_preference_overrides_role_default(self):
        self.client.force_authenticate(user=self.user)
        underwriter_menu = Menu.objects.get(product=self.loan, code="loan-underwriter")
        response = self.client.put(
            "/api/auth/preferences/product-landing/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "access_mode": "live",
                "preferred_landing_menu_id": underwriter_menu.id,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        current_context = response.json()["current_context"]
        self.assertEqual(current_context["landing_route"], underwriter_menu.url)
        preference = UserProductPreference.objects.get(
            user=self.user,
            workspace=self.workspace,
            product=self.loan,
            access_mode="live",
        )
        self.assertEqual(preference.preferred_landing_menu, underwriter_menu)
