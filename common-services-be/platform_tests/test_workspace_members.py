from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.menu_service import ensure_platform_menus
from accounts.models import LoanOfficerProfile, Role
from products.models import UserProductRoleAssignment
from products.models import Product, WorkspaceProduct
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


@override_settings(FASTAPI_SERVICE_URL="")
class WorkspaceMemberFlowTests(TestCase):
    def setUp(self):
        ensure_default_products()
        ensure_platform_menus()
        self.client = APIClient()
        self.owner = get_user_model().objects.create_user(
            username="owner@platform.local",
            email="owner@platform.local",
            password="pass1234",
            first_name="Owner",
            last_name="User",
        )
        self.workspace = Workspace.objects.create(name="Platform Org", created_by=self.owner)
        WorkspaceMembership.objects.create(
            user=self.owner,
            workspace=self.workspace,
            membership_type="owner",
        )
        self.loan = Product.objects.get(slug="loan")
        self.nexus = Product.objects.get(slug="nexus")
        WorkspaceProduct.objects.create(workspace=self.workspace, product=self.loan, is_enabled=True)
        WorkspaceProduct.objects.create(workspace=self.workspace, product=self.nexus, is_enabled=True)
        self.client.force_authenticate(user=self.owner)

    def test_member_catalog_exposes_enabled_products_roles_and_menus(self):
        response = self.client.get(f"/api/workspaces/{self.workspace.id}/members/catalog/")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        product_slugs = [entry["product"]["slug"] for entry in payload["products"]]
        self.assertEqual(product_slugs, ["loan", "nexus"])
        loan_catalog = next(entry for entry in payload["products"] if entry["product"]["slug"] == "loan")
        nexus_catalog = next(entry for entry in payload["products"] if entry["product"]["slug"] == "nexus")
        self.assertIn("client_admin", [role["name"] for role in loan_catalog["roles"]])
        self.assertIn("loan_officer", [role["name"] for role in loan_catalog["roles"]])
        self.assertIn("closer", [role["name"] for role in loan_catalog["roles"]])
        self.assertIn("nexus_admin", [role["name"] for role in nexus_catalog["roles"]])
        self.assertTrue(loan_catalog["menus"])
        self.assertTrue(nexus_catalog["role_menus"]["nexus_admin"])

    def test_owner_can_invite_member_and_accept_into_multi_product_contexts(self):
        invite_response = self.client.post(
            f"/api/workspaces/{self.workspace.id}/members/",
            {
                "email": "analyst@platform.local",
                "first_name": "Ava",
                "last_name": "Analyst",
                "membership_type": "member",
                "send_invite": True,
                "assignments": [
                    {"product_slug": "loan", "roles": ["processor"]},
                    {"product_slug": "nexus", "roles": ["ap_manager"]},
                ],
            },
            format="json",
        )
        self.assertEqual(invite_response.status_code, 201)
        invite = invite_response.json()["invite"]
        self.assertEqual(invite["ref_code"], invite["invite_token"])
        self.assertIn(f"ref={invite['invite_token']}", invite["ref_url"])
        self.assertIn("/invites/accept?", invite["ref_url"])
        self.assertTrue(invite["api_accept_url"].endswith(f"/api/workspaces/invites/{invite['invite_token']}/accept/"))
        self.assertEqual(len(invite["assignment_snapshot"]), 2)

        resolve_response = self.client.get(f"/api/workspaces/invites/resolve/?ref={invite['ref_code']}")
        self.assertEqual(resolve_response.status_code, 200)
        self.assertEqual(resolve_response.json()["ref_code"], invite["ref_code"])

        accept_response = self.client.post(
            f"/api/workspaces/invites/{invite['invite_token']}/accept/",
            {
                "email": "analyst@platform.local",
                "password": "pass1234",
                "enroll_mfa": True,
            },
            format="json",
        )
        self.assertEqual(accept_response.status_code, 200)
        member_payload = accept_response.json()["member"]
        self.assertEqual(member_payload["membership_type"], "member")
        assignment_map = {
            assignment["product"]["slug"]: assignment
            for assignment in member_payload["product_assignments"]
        }
        self.assertEqual(assignment_map["loan"]["roles"], ["processor"])
        self.assertEqual(assignment_map["nexus"]["roles"], ["ap_manager"])
        self.assertTrue(assignment_map["loan"]["menu_items"])
        self.assertTrue(assignment_map["nexus"]["menu_items"])
        self.assertTrue(member_payload["user"]["mfa_enabled"])

        member_user = get_user_model().objects.get(email="analyst@platform.local")
        member_client = APIClient()
        member_client.force_authenticate(user=member_user)

        discovery_response = member_client.get(f"/api/products/discover/?workspace_id={self.workspace.id}")
        self.assertEqual(discovery_response.status_code, 200)
        self.assertEqual(len(discovery_response.json()["products"]), 2)

        loan_context_response = member_client.post(
            "/api/auth/context/switch/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "loan",
                "access_mode": "live",
            },
            format="json",
        )
        self.assertEqual(loan_context_response.status_code, 200)
        self.assertEqual(loan_context_response.json()["current_context"]["roles"], ["processor"])

        nexus_context_response = member_client.post(
            "/api/auth/context/switch/",
            {
                "workspace_id": str(self.workspace.id),
                "product_slug": "nexus",
                "access_mode": "live",
            },
            format="json",
        )
        self.assertEqual(nexus_context_response.status_code, 200)
        self.assertEqual(nexus_context_response.json()["current_context"]["roles"], ["ap_manager"])

    def test_invite_resolve_rejects_malformed_ref_without_server_error(self):
        response = self.client.get("/api/workspaces/invites/resolve/?ref=not-a-uuid")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["detail"], "Invite not found.")

    def test_client_admin_can_manage_workspace_members(self):
        client_admin = get_user_model().objects.create_user(
            username="client-admin@platform.local",
            email="client-admin@platform.local",
            password="pass1234",
        )
        WorkspaceMembership.objects.create(
            user=client_admin,
            workspace=self.workspace,
            membership_type="member",
        )
        client_admin_role = Role.objects.get(product=self.loan, name="client_admin")
        UserProductRoleAssignment.objects.create(
            user=client_admin,
            workspace=self.workspace,
            product=self.loan,
            role=client_admin_role,
        )

        client_admin_client = APIClient()
        client_admin_client.force_authenticate(user=client_admin)

        catalog_response = client_admin_client.get(f"/api/workspaces/{self.workspace.id}/members/catalog/")
        self.assertEqual(catalog_response.status_code, 200)

        invite_response = client_admin_client.post(
            f"/api/workspaces/{self.workspace.id}/members/",
            {
                "email": "processor2@platform.local",
                "first_name": "Pat",
                "last_name": "Processor",
                "membership_type": "member",
                "send_invite": True,
                "assignments": [
                    {"product_slug": "loan", "roles": ["processor"]},
                ],
            },
            format="json",
        )
        self.assertEqual(invite_response.status_code, 201)

    def test_client_admin_can_create_and_update_loan_officer_profile(self):
        client_admin = get_user_model().objects.create_user(
            username="profile-admin@platform.local",
            email="profile-admin@platform.local",
            password="pass1234",
        )
        WorkspaceMembership.objects.create(
            user=client_admin,
            workspace=self.workspace,
            membership_type="member",
        )
        client_admin_role = Role.objects.get(product=self.loan, name="client_admin")
        UserProductRoleAssignment.objects.create(
            user=client_admin,
            workspace=self.workspace,
            product=self.loan,
            role=client_admin_role,
        )

        client_admin_client = APIClient()
        client_admin_client.force_authenticate(user=client_admin)

        create_response = client_admin_client.post(
            f"/api/workspaces/{self.workspace.id}/members/?product_slug=loan",
            {
                "email": "loan-officer@platform.local",
                "first_name": "Lena",
                "last_name": "Officer",
                "phone": "5551234567",
                "password": "pass1234",
                "membership_type": "member",
                "send_invite": False,
                "nmls_id": "1234567",
                "business_address": "100 Market St, San Francisco, CA",
                "dre_number": "DRE123",
                "dre_expiry": "2027-12-31",
                "assignments": [
                    {"product_slug": "loan", "roles": ["loan_officer"]},
                ],
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, 201)
        created_member = create_response.json()["member"]
        self.assertEqual(created_member["user"]["phone"], "5551234567")
        self.assertEqual(created_member["user"]["loan_officer_profile"]["nmls_id"], "1234567")
        self.assertIn("ref=", created_member["user"]["loan_officer_profile"]["referral_url"])
        self.assertEqual(created_member["product_assignments"][0]["roles"], ["loan_officer"])

        loan_officer = get_user_model().objects.get(email="loan-officer@platform.local")
        profile = LoanOfficerProfile.objects.get(user=loan_officer)
        self.assertEqual(profile.company_name, self.workspace.name)
        self.assertEqual(profile.business_address, "100 Market St, San Francisco, CA")
        self.assertEqual(profile.verification_status, "pending")

        update_response = client_admin_client.put(
            f"/api/workspaces/{self.workspace.id}/members/{loan_officer.id}/?product_slug=loan",
            {
                "first_name": "Lena",
                "last_name": "Processor",
                "phone": "5557654321",
                "nmls_id": "7654321",
                "business_address": "200 Mission St, San Francisco, CA",
                "dre_number": "DRE999",
                "dre_expiry": "2028-01-31",
                "assignments": [
                    {"product_slug": "loan", "roles": ["loan_officer", "processor"]},
                ],
            },
            format="json",
        )
        self.assertEqual(update_response.status_code, 200)
        updated_member = update_response.json()
        assignment = next(
            item for item in updated_member["product_assignments"]
            if item["product"]["slug"] == "loan"
        )
        self.assertEqual(assignment["roles"], ["loan_officer", "processor"])
        self.assertEqual(updated_member["user"]["phone"], "5557654321")
        self.assertEqual(updated_member["user"]["loan_officer_profile"]["nmls_id"], "7654321")
        self.assertEqual(updated_member["user"]["loan_officer_profile"]["dre_expiry"], "2028-01-31")
        self.assertIn("ref=", updated_member["user"]["loan_officer_profile"]["referral_url"])

        profile.refresh_from_db()
        self.assertEqual(profile.business_address, "200 Mission St, San Francisco, CA")
        self.assertEqual(profile.dre_number, "DRE999")

    def test_nexus_admin_is_scoped_to_the_current_product(self):
        nexus_admin = get_user_model().objects.create_user(
            username="nexus-admin@platform.local",
            email="nexus-admin@platform.local",
            password="pass1234",
        )
        WorkspaceMembership.objects.create(
            user=nexus_admin,
            workspace=self.workspace,
            membership_type="member",
        )
        nexus_admin_role = Role.objects.get(product=self.nexus, name="nexus_admin")
        UserProductRoleAssignment.objects.create(
            user=nexus_admin,
            workspace=self.workspace,
            product=self.nexus,
            role=nexus_admin_role,
        )

        nexus_admin_client = APIClient()
        nexus_admin_client.force_authenticate(user=nexus_admin)

        catalog_response = nexus_admin_client.get(
            f"/api/workspaces/{self.workspace.id}/members/catalog/?product_slug=nexus"
        )
        self.assertEqual(catalog_response.status_code, 200)
        payload = catalog_response.json()
        self.assertEqual(payload["management_scope"]["mode"], "product")
        self.assertFalse(payload["management_scope"]["can_manage_all_products"])
        self.assertEqual([entry["product"]["slug"] for entry in payload["products"]], ["nexus"])

        rejected_response = nexus_admin_client.post(
            f"/api/workspaces/{self.workspace.id}/members/?product_slug=nexus",
            {
                "email": "loan-user@platform.local",
                "first_name": "Loan",
                "last_name": "Only",
                "membership_type": "member",
                "send_invite": True,
                "assignments": [
                    {"product_slug": "loan", "roles": ["processor"]},
                ],
            },
            format="json",
        )
        self.assertEqual(rejected_response.status_code, 403)

        invite_response = nexus_admin_client.post(
            f"/api/workspaces/{self.workspace.id}/members/?product_slug=nexus",
            {
                "email": "ap-clerk@platform.local",
                "first_name": "Ari",
                "last_name": "Payables",
                "membership_type": "member",
                "send_invite": True,
                "assignments": [
                    {"product_slug": "nexus", "roles": ["ap_clerk"]},
                ],
            },
            format="json",
        )
        self.assertEqual(invite_response.status_code, 201)
        invite_payload = invite_response.json()
        self.assertEqual(
            invite_payload["invite"]["assignment_snapshot"],
            [{"product_slug": "nexus", "roles": ["ap_clerk"]}],
        )

    def test_product_admin_updates_only_the_managed_product_assignments(self):
        nexus_admin = get_user_model().objects.create_user(
            username="scoped-admin@platform.local",
            email="scoped-admin@platform.local",
            password="pass1234",
        )
        WorkspaceMembership.objects.create(
            user=nexus_admin,
            workspace=self.workspace,
            membership_type="member",
        )
        nexus_admin_role = Role.objects.get(product=self.nexus, name="nexus_admin")
        processor_role = Role.objects.get(product=self.loan, name="processor")
        viewer_role = Role.objects.get(product=self.nexus, name="nexus_viewer")
        UserProductRoleAssignment.objects.create(
            user=nexus_admin,
            workspace=self.workspace,
            product=self.nexus,
            role=nexus_admin_role,
        )

        target_user = get_user_model().objects.create_user(
            username="multi-product@platform.local",
            email="multi-product@platform.local",
            password="pass1234",
            first_name="Multi",
            last_name="Product",
        )
        WorkspaceMembership.objects.create(
            user=target_user,
            workspace=self.workspace,
            membership_type="member",
        )
        UserProductRoleAssignment.objects.create(
            user=target_user,
            workspace=self.workspace,
            product=self.loan,
            role=processor_role,
        )
        UserProductRoleAssignment.objects.create(
            user=target_user,
            workspace=self.workspace,
            product=self.nexus,
            role=viewer_role,
        )

        nexus_admin_client = APIClient()
        nexus_admin_client.force_authenticate(user=nexus_admin)

        update_response = nexus_admin_client.put(
            f"/api/workspaces/{self.workspace.id}/members/{target_user.id}/?product_slug=nexus",
            {
                "first_name": "Updated",
                "assignments": [
                    {"product_slug": "nexus", "roles": ["ap_manager"]},
                ],
            },
            format="json",
        )
        self.assertEqual(update_response.status_code, 200)
        active_roles = set(
            UserProductRoleAssignment.objects.filter(
                user=target_user,
                workspace=self.workspace,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
        self.assertEqual(active_roles, {"processor", "ap_manager"})

        status_response = nexus_admin_client.put(
            f"/api/workspaces/{self.workspace.id}/members/{target_user.id}/?product_slug=nexus",
            {
                "is_active": False,
                "assignments": [
                    {"product_slug": "nexus", "roles": ["ap_manager"]},
                ],
            },
            format="json",
        )
        self.assertEqual(status_response.status_code, 403)
