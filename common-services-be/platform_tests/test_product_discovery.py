from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.menu_service import ensure_platform_menus
from accounts.models import Role, RoleMenu
from billing.models import PricingPlan, PricingPlanProduct
from billing.services import apply_plan_to_workspace
from companies.models import CompanyProfile
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


class ProductDiscoveryTests(TestCase):
    def setUp(self):
        ensure_default_products()
        ensure_platform_menus()
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="multi@example.com",
            email="multi@example.com",
            password="pass1234",
        )
        self.workspace = Workspace.objects.create(name="Platform Org", created_by=self.user)
        WorkspaceMembership.objects.create(user=self.user, workspace=self.workspace, membership_type="owner")
        self.loan = Product.objects.get(slug="loan")
        self.nexus = Product.objects.get(slug="nexus")
        self.insurance = Product.objects.create(
            slug="insurance",
            name="Insurance",
            status="preview",
            sort_order=30,
            is_demo_enabled=True,
            default_landing_route="/products/insurance",
            demo_landing_route="/products/insurance/demo",
        )
        for product in (self.loan, self.nexus, self.insurance):
            WorkspaceProduct.objects.create(workspace=self.workspace, product=product)

        role = Role.objects.get(product=self.loan, name="client_admin")
        UserProductRoleAssignment.objects.create(
            user=self.user,
            workspace=self.workspace,
            product=self.loan,
            role=role,
        )
        self.client.force_authenticate(user=self.user)

    def test_discovery_includes_third_product_demo_without_special_casing(self):
        response = self.client.get(f"/api/products/discover/?workspace_id={self.workspace.id}")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        product_slugs = [item["product"]["slug"] for item in payload["products"]]
        self.assertEqual(product_slugs, ["loan", "nexus", "insurance"])

        insurance_item = next(item for item in payload["products"] if item["product"]["slug"] == "insurance")
        self.assertTrue(insurance_item["demo_available"])
        self.assertEqual(insurance_item["demo_context"]["access_mode"], "demo")
        self.assertEqual(insurance_item["demo_context"]["landing_route"], "/products/insurance/demo")

        live_contexts = [context for context in payload["available_contexts"] if context["access_mode"] == "live"]
        demo_contexts = [context for context in payload["available_contexts"] if context["access_mode"] == "demo"]
        self.assertEqual(len(live_contexts), 1)
        self.assertGreaterEqual(len(demo_contexts), 3)
        self.assertTrue(all("menu_items" in context for context in payload["available_contexts"]))
        self.assertEqual(payload["products"][0]["live_contexts"][0]["roles"], ["client_admin"])

    def test_catalog_menus_reflect_live_role_menu_mapping(self):
        response = self.client.get(
            f"/api/products/catalog/menus/?workspace_id={self.workspace.id}&product_slug=loan&role=client_admin"
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertTrue(payload["role_found"])
        menu_urls = [item["url"] for item in payload["menu_items"]]
        self.assertIn("/dashboard", menu_urls)

        RoleMenu.objects.filter(
            role=Role.objects.get(product=self.loan, name="client_admin"),
            menu__url="/dashboard",
        ).delete()
        updated_response = self.client.get(
            f"/api/products/catalog/menus/?workspace_id={self.workspace.id}&product_slug=loan&role=client_admin"
        )
        self.assertEqual(updated_response.status_code, 200)
        updated_urls = [item["url"] for item in updated_response.json()["menu_items"]]
        self.assertNotIn("/dashboard", updated_urls)

    def test_platform_menu_seed_preserves_admin_role_menu_changes(self):
        client_admin_role = Role.objects.get(product=self.loan, name="client_admin")
        RoleMenu.objects.filter(role=client_admin_role, menu__url="/dashboard").delete()

        ensure_platform_menus()

        response = self.client.get(
            f"/api/products/catalog/menus/?workspace_id={self.workspace.id}&product_slug=loan&role=client_admin"
        )
        self.assertEqual(response.status_code, 200)
        menu_urls = [item["url"] for item in response.json()["menu_items"]]
        self.assertNotIn("/dashboard", menu_urls)

    def test_platform_baseline_seed_preserves_admin_pricing_plan_changes(self):
        plan = PricingPlan.objects.create(
            slug="starter",
            name="Starter Custom",
            description="Admin edited starter plan",
            base_price="79.00",
            document_credits_per_month=900,
            max_users=12,
            max_storage_gb=7,
            api_calls_per_month=12345,
            plan_features=[{"key": "support", "type": "text", "value": "Priority"}],
            is_active=True,
            is_featured=True,
        )
        PricingPlanProduct.objects.create(
            plan=plan,
            product=self.loan,
            is_enabled=False,
            user_limit=12,
            config={"admin_override": True},
        )

        call_command("seed_platform_baseline", verbosity=0)

        plan.refresh_from_db()
        entitlement = PricingPlanProduct.objects.get(plan=plan, product=self.loan)
        self.assertEqual(plan.name, "Starter Custom")
        self.assertEqual(str(plan.base_price), "79.00")
        self.assertEqual(plan.document_credits_per_month, 900)
        self.assertEqual(plan.max_users, 12)
        self.assertEqual(plan.plan_features, [{"key": "support", "type": "text", "value": "Priority"}])
        self.assertTrue(plan.is_featured)
        self.assertFalse(entitlement.is_enabled)
        self.assertEqual(entitlement.user_limit, 12)
        self.assertEqual(entitlement.config, {"admin_override": True})

    def test_platform_admin_role_menu_update_is_live_and_not_cached(self):
        admin_user = get_user_model().objects.create_user(
            username="platform-admin@example.com",
            email="platform-admin@example.com",
            password="pass1234",
            is_staff=True,
        )
        client_admin_role = Role.objects.get(product=self.loan, name="client_admin")
        next_menu_codes = list(
            RoleMenu.objects.filter(role=client_admin_role)
            .exclude(menu__url="/dashboard")
            .values_list("menu__code", flat=True)
        )

        self.client.force_authenticate(user=admin_user)
        update_response = self.client.patch(
            "/api/platform-admin/products/loan/roles/client-admin/",
            {"menu_codes": next_menu_codes},
            format="json",
        )
        self.assertEqual(update_response.status_code, 200)
        self.assertIn("no-store", update_response["Cache-Control"])

        self.client.force_authenticate(user=self.user)
        catalog_response = self.client.get(
            f"/api/products/catalog/menus/?workspace_id={self.workspace.id}&product_slug=loan&role=client_admin"
        )
        self.assertEqual(catalog_response.status_code, 200)
        self.assertIn("no-store", catalog_response["Cache-Control"])
        menu_urls = [item["url"] for item in catalog_response.json()["menu_items"]]
        self.assertNotIn("/dashboard", menu_urls)

    def test_catalog_clients_returns_concord_directory_shape(self):
        response = self.client.get(
            f"/api/products/catalog/clients/?workspace_id={self.workspace.id}&product_slug=loan"
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["total_count"], 1)
        self.assertEqual(payload["seat_used"], 1)
        user_payload = payload["users"][0]
        self.assertEqual(user_payload["email"], "multi@example.com")
        self.assertEqual(user_payload["role"], ["client_admin"])
        self.assertTrue(user_payload["read_only"])

    def test_catalog_clients_uses_purchased_seat_snapshot_after_live_plan_changes(self):
        CompanyProfile.objects.create(
            workspace=self.workspace,
            onboarding_type="organization",
            display_name="Platform Org",
            legal_name="Platform Org LLC",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )
        plan = PricingPlan.objects.create(
            slug="seat-snapshot",
            name="Seat Snapshot",
            description="Seat snapshot plan",
            base_price="49.00",
            document_credits_per_month=300,
            max_users=6,
            is_active=True,
        )
        PricingPlanProduct.objects.create(plan=plan, product=self.loan, is_enabled=True, user_limit=6)

        apply_plan_to_workspace(
            workspace=self.workspace,
            plan=plan,
            onboarding_type="organization",
            company_name="Platform Org",
            contact_name="Platform Owner",
            billing_email="multi@example.com",
            selected_product_slugs=["loan"],
            applied_by=self.user,
        )

        plan.max_users = 20
        plan.document_credits_per_month = 1200
        plan.save(update_fields=["max_users", "document_credits_per_month", "updated_at"])
        PricingPlanProduct.objects.filter(plan=plan, product=self.loan).update(user_limit=20)

        response = self.client.get(
            f"/api/products/catalog/clients/?workspace_id={self.workspace.id}&product_slug=loan"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["seat_limit"], 6)

    def test_catalog_menus_deny_live_access_when_product_disabled(self):
        WorkspaceProduct.objects.filter(workspace=self.workspace, product=self.loan).update(is_enabled=False)
        response = self.client.get(
            f"/api/products/catalog/menus/?workspace_id={self.workspace.id}&product_slug=loan&role=client_admin"
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertFalse(payload["role_found"])
        self.assertEqual(payload["menu_items"], [])

    def test_discovery_self_heals_approved_workspace_missing_products_and_roles(self):
        CompanyProfile.objects.create(
            workspace=self.workspace,
            onboarding_type="organization",
            display_name="Platform Org",
            legal_name="Platform Org LLC",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )
        plan = PricingPlan.objects.create(
            slug="heal-test",
            name="Heal Test",
            description="Recovery plan",
            base_price="99.00",
            document_credits_per_month=900,
            max_users=8,
            max_storage_gb=4,
            api_calls_per_month=9000,
            is_active=True,
        )
        PricingPlanProduct.objects.create(plan=plan, product=self.loan, is_enabled=True, user_limit=8)
        PricingPlanProduct.objects.create(plan=plan, product=self.nexus, is_enabled=True, user_limit=8)

        apply_plan_to_workspace(
            workspace=self.workspace,
            plan=plan,
            onboarding_type="organization",
            company_name="Platform Org",
            contact_name="Platform Owner",
            billing_email="multi@example.com",
            selected_product_slugs=["loan", "nexus"],
            applied_by=self.user,
        )

        UserProductRoleAssignment.objects.filter(workspace=self.workspace).delete()
        WorkspaceProduct.objects.filter(workspace=self.workspace).delete()

        response = self.client.get(f"/api/products/discover/?workspace_id={self.workspace.id}")
        self.assertEqual(response.status_code, 200)
        payload = response.json()

        product_slugs = [item["product"]["slug"] for item in payload["products"]]
        self.assertEqual(product_slugs, ["loan", "nexus"])

        live_contexts = [context for context in payload["available_contexts"] if context["access_mode"] == "live"]
        self.assertEqual(len(live_contexts), 2)
        self.assertTrue(all(context["menu_items"] for context in live_contexts))

        active_roles = set(
            UserProductRoleAssignment.objects.filter(
                workspace=self.workspace,
                user=self.user,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
        self.assertEqual(active_roles, {"client_admin", "nexus_admin"})
