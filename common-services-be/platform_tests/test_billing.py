from decimal import Decimal
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from billing.models import (
    Customer,
    PaymentSession,
    PricingPlan,
    PricingPlanProduct,
    PricingPlanVersion,
    Subscription,
    WorkspacePlanAssignment,
)
from billing.gateways import ManualBillingGateway
from billing.services import apply_plan_to_workspace, build_checkout_payload, build_workspace_subscription_context
from companies.models import CompanyProfile
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


class BillingTests(TestCase):
    def setUp(self):
        ensure_default_products()
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="billing@example.com",
            email="billing@example.com",
            password="pass1234",
            first_name="Billing",
            last_name="User",
        )
        self.workspace = Workspace.objects.create(name="Billing Org", created_by=self.user)
        WorkspaceMembership.objects.create(user=self.user, workspace=self.workspace, membership_type="owner")
        CompanyProfile.objects.create(
            workspace=self.workspace,
            display_name="Billing Org",
            legal_name="Billing Org LLC",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
            approved_by=self.user,
        )
        self.plan = PricingPlan.objects.create(
            slug="starter",
            name="Starter",
            description="Starter demo plan",
            base_price=Decimal("29.00"),
            document_credits_per_month=250,
            is_active=True,
            is_featured=True,
        )
        self.loan = Product.objects.get(slug="loan")
        self.nexus = Product.objects.get(slug="nexus")
        PricingPlanProduct.objects.create(plan=self.plan, product=self.loan, is_enabled=True, user_limit=5)
        PricingPlanProduct.objects.create(plan=self.plan, product=self.nexus, is_enabled=True, user_limit=5)

    def test_apply_onboarding_plan_creates_workspace_assignment(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/billing/onboarding/apply-plan/",
            {
                "workspace_id": str(self.workspace.id),
                "plan_id": str(self.plan.id),
                "onboarding_type": "organization",
                "company_name": "North Branch",
                "contact_name": "Billing User",
                "billing_email": "billing@example.com",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        response_payload = response.json()
        self.assertEqual(response_payload["user"]["subscription_context"]["plan_id"], str(self.plan.id))
        self.assertEqual(response_payload["user"]["subscription_context"]["plan_name"], self.plan.name)
        self.assertEqual(response_payload["user"]["subscription_context"]["billing_status"], "active")
        self.assertEqual(response_payload["user"]["workspace_id"], str(self.workspace.id))
        assignment = WorkspacePlanAssignment.objects.get(workspace=self.workspace)
        self.assertEqual(assignment.plan, self.plan)
        self.assertEqual(assignment.config_snapshot["document_credits_per_month"], 250)
        self.assertEqual(assignment.config_snapshot["selected_product_slugs"], ["loan", "nexus"])
        self.assertEqual(len(assignment.config_snapshot["products"]), 2)
        assigned_roles = set(
            UserProductRoleAssignment.objects.filter(
                user=self.user,
                workspace=self.workspace,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
        self.assertEqual(assigned_roles, {"client_admin", "nexus_admin"})

    def test_purchased_workspace_keeps_snapshot_limits_after_live_plan_changes(self):
        first_assignment = apply_plan_to_workspace(
            workspace=self.workspace,
            plan=self.plan,
            onboarding_type="organization",
            company_name="North Branch",
            contact_name="Billing User",
            billing_email="billing@example.com",
            selected_product_slugs=["loan"],
            applied_by=self.user,
        )

        self.plan.name = "Starter Live Updated"
        self.plan.document_credits_per_month = 900
        self.plan.max_users = 12
        self.plan.max_storage_gb = 50
        self.plan.api_calls_per_month = 20000
        self.plan.plan_features = ["Updated live entitlement"]
        self.plan.save(
            update_fields=[
                "name",
                "document_credits_per_month",
                "max_users",
                "max_storage_gb",
                "api_calls_per_month",
                "plan_features",
                "updated_at",
            ]
        )
        PricingPlanProduct.objects.filter(plan=self.plan, product=self.loan).update(
            user_limit=12,
            config={"live_entitlement": True},
        )

        first_assignment = WorkspacePlanAssignment.objects.select_related(
            "workspace",
            "plan",
            "customer",
            "subscription",
        ).get(pk=first_assignment.pk)
        first_context = build_workspace_subscription_context(first_assignment)
        self.assertEqual(first_context["plan_name"], "Starter")
        self.assertEqual(first_context["usage_metrics"]["documentCreditsLimit"], 250)
        self.assertEqual(first_context["usage_metrics"]["licensedUsers"], 5)
        self.assertEqual(first_context["usage"]["users"]["limit"], 5)
        self.assertEqual(first_context["usage_context"]["limits"]["document_credits_per_month"], 250)
        self.assertEqual(first_context["usage_context"]["limits"]["max_users"], 5)
        self.assertEqual(first_context["config_snapshot"]["products"][0]["user_limit"], 5)

        second_user = get_user_model().objects.create_user(
            username="later-buyer@example.com",
            email="later-buyer@example.com",
            password="pass1234",
            first_name="Later",
            last_name="Buyer",
        )
        second_workspace = Workspace.objects.create(name="Later Buyer Org", created_by=second_user)
        WorkspaceMembership.objects.create(
            user=second_user,
            workspace=second_workspace,
            membership_type="owner",
        )
        CompanyProfile.objects.create(
            workspace=second_workspace,
            display_name="Later Buyer Org",
            legal_name="Later Buyer Org LLC",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
            approved_by=self.user,
        )

        second_assignment = apply_plan_to_workspace(
            workspace=second_workspace,
            plan=self.plan,
            onboarding_type="organization",
            company_name="Later Buyer Org",
            contact_name="Later Buyer",
            billing_email="later-buyer@example.com",
            selected_product_slugs=["loan"],
            applied_by=second_user,
        )

        self.assertEqual(second_assignment.config_snapshot["name"], "Starter Live Updated")
        self.assertEqual(second_assignment.config_snapshot["document_credits_per_month"], 900)
        self.assertEqual(second_assignment.config_snapshot["max_users"], 12)
        self.assertEqual(second_assignment.config_snapshot["products"][0]["user_limit"], 12)

    def test_demo_checkout_create_and_confirm_with_manual_gateway(self):
        self.client.force_authenticate(user=self.user)
        with patch("billing.services.get_demo_checkout_gateway", return_value=ManualBillingGateway()):
            create_response = self.client.post(
                "/api/billing/demo-checkout/",
                {
                    "plan_id": str(self.plan.id),
                    "product_slugs": ["loan"],
                    "buyer_type": "company",
                    "contact_name": "Billing User",
                    "billing_email": "billing@example.com",
                    "organization_name": "North Branch",
                    "origin": "http://localhost:3000",
                },
                format="json",
            )
        self.assertEqual(create_response.status_code, 200)
        self.assertEqual(create_response.json()["provider"], "manual")
        session_id = create_response.json()["sessionId"]

        with patch("billing.services.get_demo_checkout_gateway", return_value=ManualBillingGateway()):
            confirm_response = self.client.post(
                "/api/billing/demo-checkout/confirm/",
                {
                    "session_id": session_id,
                    "workspace_id": str(self.workspace.id),
                },
                format="json",
            )
        self.assertEqual(confirm_response.status_code, 200)
        self.assertEqual(Customer.objects.count(), 1)
        self.assertEqual(Subscription.objects.count(), 1)
        self.assertEqual(WorkspacePlanAssignment.objects.count(), 1)
        assignment = WorkspacePlanAssignment.objects.get(workspace=self.workspace)
        self.assertEqual(assignment.config_snapshot["selected_product_slugs"], ["loan"])
        enabled_products = set(
            WorkspaceProduct.objects.filter(workspace=self.workspace, is_enabled=True)
            .values_list("product__slug", flat=True)
        )
        self.assertEqual(enabled_products, {"loan"})
        self.assertEqual(PaymentSession.objects.get(provider_session_id=session_id).status, "completed")

    def test_demo_checkout_accepts_legacy_individual_officer_buyer_type(self):
        self.client.force_authenticate(user=self.user)
        with patch("billing.services.get_demo_checkout_gateway", return_value=ManualBillingGateway()):
            response = self.client.post(
                "/api/billing/demo-checkout/",
                {
                    "plan_id": str(self.plan.id),
                    "product_slugs": ["loan"],
                    "buyer_type": "individual_officer",
                    "contact_name": "Billing User",
                    "billing_email": "billing@example.com",
                    "organization_name": "North Branch",
                    "origin": "http://localhost:3000",
                },
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        payment_session = PaymentSession.objects.get(provider_session_id=response.json()["sessionId"])
        self.assertEqual(payment_session.request_snapshot["buyer_type"], "individual")

    def test_demo_checkout_confirm_attaches_plan_for_pending_workspace_without_activation(self):
        pending_user = get_user_model().objects.create_user(
            username="pending-checkout@example.com",
            email="pending-checkout@example.com",
            password="pass1234",
            first_name="Pending",
            last_name="Checkout",
        )
        pending_workspace = Workspace.objects.create(name="Pending Checkout Org", created_by=pending_user, status="trial")
        WorkspaceMembership.objects.create(
            user=pending_user,
            workspace=pending_workspace,
            membership_type="owner",
        )
        CompanyProfile.objects.create(
            workspace=pending_workspace,
            onboarding_type="organization",
            display_name="Pending Checkout Org",
            legal_name="Pending Checkout Org LLC",
            status="pending_review",
            due_diligence_status="pending",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        self.client.force_authenticate(user=pending_user)
        with patch("billing.services.get_demo_checkout_gateway", return_value=ManualBillingGateway()):
            create_response = self.client.post(
                "/api/billing/demo-checkout/",
                {
                    "plan_id": str(self.plan.id),
                    "product_slugs": ["loan", "nexus"],
                    "buyer_type": "company",
                    "contact_name": "Pending Checkout",
                    "billing_email": "pending-checkout@example.com",
                    "organization_name": "Pending Checkout Org",
                    "origin": "http://localhost:3000",
                },
                format="json",
            )
        self.assertEqual(create_response.status_code, 200)

        with patch("billing.services.get_demo_checkout_gateway", return_value=ManualBillingGateway()):
            confirm_response = self.client.post(
                "/api/billing/demo-checkout/confirm/",
                {
                    "session_id": create_response.json()["sessionId"],
                    "workspace_id": str(pending_workspace.id),
                },
                format="json",
            )
        self.assertEqual(confirm_response.status_code, 200)

        assignment = WorkspacePlanAssignment.objects.get(workspace=pending_workspace)
        self.assertEqual(assignment.plan, self.plan)
        self.assertEqual(assignment.config_snapshot["selected_product_slugs"], ["loan", "nexus"])
        self.assertFalse(
            WorkspaceProduct.objects.filter(workspace=pending_workspace, is_enabled=True).exists()
        )
        self.assertFalse(
            UserProductRoleAssignment.objects.filter(
                user=pending_user,
                workspace=pending_workspace,
                is_active=True,
            ).exists()
        )

    def test_build_checkout_payload_matches_stripe_checkout_contract(self):
        with patch.dict("os.environ", {"STRIPE_DEMO_CURRENCY": "usd"}, clear=False):
            payload = build_checkout_payload(
                self.plan,
                {
                    "plan_id": str(self.plan.id),
                    "product_slugs": ["loan"],
                    "buyer_type": "individual",
                    "contact_name": "Billing User",
                    "billing_email": "billing@example.com",
                    "organization_name": "North Branch",
                    "origin": "http://localhost:3000",
                    "success_path": "/onboarding/checkout-return",
                    "cancel_path": "/onboarding/checkout-return",
                    "ui_mode": "embedded",
                },
            )

        self.assertEqual(payload["line_items[0][price_data][currency]"], "usd")
        self.assertEqual(payload["billing_address_collection"], "required")
        self.assertEqual(payload["ui_mode"], "embedded")
        self.assertEqual(payload["redirect_on_completion"], "never")
        self.assertNotIn("amount", payload)

    @override_settings(
        PLATFORM_APP_ORIGIN="http://localhost:3002",
        CORS_ALLOWED_ORIGINS=["http://localhost:3002"],
    )
    def test_build_checkout_payload_defaults_to_platform_app_origin(self):
        payload = build_checkout_payload(
            self.plan,
            {
                "plan_id": str(self.plan.id),
                "product_slugs": ["loan"],
                "buyer_type": "company",
                "contact_name": "Billing User",
                "billing_email": "billing@example.com",
                "organization_name": "North Branch",
                "success_path": "/products/nexus/pricing",
                "cancel_path": "/products/nexus/pricing",
                "ui_mode": "hosted",
            },
        )

        self.assertTrue(payload["success_url"].startswith("http://localhost:3002/products/nexus/pricing"))
        self.assertTrue(payload["cancel_url"].startswith("http://localhost:3002/products/nexus/pricing"))

    @override_settings(
        CORS_ALLOW_ALL_ORIGINS=False,
        CORS_ALLOWED_ORIGINS=[
            "http://localhost:3002",
            "http://127.0.0.1:3002",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ],
    )
    def test_local_loopback_origins_are_allowed_for_billing_and_document_preflight(self):
        for origin in [
            "http://localhost:3002",
            "http://127.0.0.1:3002",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]:
            billing_response = self.client.get(
                "/api/billing/plans/active/?product_slug=loan",
                HTTP_ORIGIN=origin,
            )
            self.assertEqual(billing_response.headers.get("Access-Control-Allow-Origin"), origin)

            upload_preflight = self.client.options(
                "/api/documents/uploads/",
                HTTP_ORIGIN=origin,
                HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
                HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type",
            )
            self.assertEqual(upload_preflight.status_code, 200)
            self.assertEqual(upload_preflight.headers.get("Access-Control-Allow-Origin"), origin)

            contextual_preflight = self.client.options(
                "/api/products/nexus/?workspace_id=ac6561c0-4383-4090-83c5-83e3335845ce",
                HTTP_ORIGIN=origin,
                HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
                HTTP_ACCESS_CONTROL_REQUEST_HEADERS=(
                    "authorization,content-type,x-workspace-id,x-product-slug,x-access-mode,x-role-name"
                ),
            )
            self.assertEqual(contextual_preflight.status_code, 200)
            self.assertEqual(contextual_preflight.headers.get("Access-Control-Allow-Origin"), origin)
            allowed_headers = contextual_preflight.headers.get("Access-Control-Allow-Headers", "").lower()
            self.assertIn("x-workspace-id", allowed_headers)
            self.assertIn("x-product-slug", allowed_headers)
            self.assertIn("x-access-mode", allowed_headers)
            self.assertIn("x-role-name", allowed_headers)

    def test_apply_onboarding_plan_can_scope_bundle_to_selected_products(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/billing/onboarding/apply-plan/",
            {
                "workspace_id": str(self.workspace.id),
                "plan_id": str(self.plan.id),
                "product_slugs": ["loan"],
                "onboarding_type": "organization",
                "company_name": "North Branch",
                "contact_name": "Billing User",
                "billing_email": "billing@example.com",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        assignment = WorkspacePlanAssignment.objects.get(workspace=self.workspace)
        self.assertEqual(assignment.config_snapshot["selected_product_slugs"], ["loan"])
        self.assertEqual(len(assignment.config_snapshot["products"]), 1)
        enabled_products = set(
            WorkspaceProduct.objects.filter(workspace=self.workspace, is_enabled=True)
            .values_list("product__slug", flat=True)
        )
        self.assertEqual(enabled_products, {"loan"})
        assigned_roles = set(
            UserProductRoleAssignment.objects.filter(
                user=self.user,
                workspace=self.workspace,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
        self.assertEqual(assigned_roles, {"client_admin"})

    def test_apply_onboarding_plan_defaults_to_individual_workspace_profile(self):
        individual_user = get_user_model().objects.create_user(
            username="solo@example.com",
            email="solo@example.com",
            password="pass1234",
            first_name="Solo",
            last_name="Founder",
        )
        individual_workspace = Workspace.objects.create(name="Solo Founder Workspace", created_by=individual_user)
        WorkspaceMembership.objects.create(
            user=individual_user,
            workspace=individual_workspace,
            membership_type="owner",
        )
        CompanyProfile.objects.create(
            workspace=individual_workspace,
            onboarding_type="individual",
            display_name="Solo Founder",
            legal_name="Solo Founder",
            company_type="individual",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        self.client.force_authenticate(user=individual_user)
        response = self.client.post(
            "/api/billing/onboarding/apply-plan/",
            {
                "workspace_id": str(individual_workspace.id),
                "plan_id": str(self.plan.id),
                "billing_email": "solo@example.com",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        assignment = WorkspacePlanAssignment.objects.get(workspace=individual_workspace)
        self.assertEqual(assignment.onboarding_type, "individual")
        self.assertEqual(assignment.customer.customer_type, "individual")
        self.assertEqual(assignment.customer.company_name, "Solo Founder")

    def test_apply_onboarding_plan_rejects_mismatched_workspace_onboarding_type(self):
        individual_user = get_user_model().objects.create_user(
            username="mismatch@example.com",
            email="mismatch@example.com",
            password="pass1234",
        )
        individual_workspace = Workspace.objects.create(name="Mismatch Workspace", created_by=individual_user)
        WorkspaceMembership.objects.create(
            user=individual_user,
            workspace=individual_workspace,
            membership_type="owner",
        )
        CompanyProfile.objects.create(
            workspace=individual_workspace,
            onboarding_type="individual",
            display_name="Mismatch User",
            legal_name="Mismatch User",
            company_type="individual",
            status="approved",
            due_diligence_status="approved",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        self.client.force_authenticate(user=individual_user)
        response = self.client.post(
            "/api/billing/onboarding/apply-plan/",
            {
                "workspace_id": str(individual_workspace.id),
                "plan_id": str(self.plan.id),
                "onboarding_type": "organization",
                "billing_email": "mismatch@example.com",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("does not match", response.json()["detail"])

    def test_plan_list_endpoints_can_filter_by_product_slug(self):
        loan_only_plan = PricingPlan.objects.create(
            slug="loan-only",
            name="Loan Only",
            description="Loan plan",
            base_price="39.00",
            document_credits_per_month=300,
            is_active=True,
            is_featured=False,
        )
        PricingPlanProduct.objects.create(
            plan=loan_only_plan,
            product=self.loan,
            is_enabled=True,
            user_limit=3,
        )

        nexus_only_featured = PricingPlan.objects.create(
            slug="nexus-only",
            name="Nexus Only",
            description="Nexus plan",
            base_price="49.00",
            document_credits_per_month=400,
            is_active=True,
            is_featured=True,
        )
        PricingPlanProduct.objects.create(
            plan=nexus_only_featured,
            product=self.nexus,
            is_enabled=True,
            user_limit=4,
        )

        active_response = self.client.get("/api/billing/plans/active/?product_slug=loan")
        self.assertEqual(active_response.status_code, 200)
        active_slugs = {plan["slug"] for plan in active_response.json()}
        self.assertEqual(active_slugs, {"starter", "loan-only"})

        featured_response = self.client.get("/api/billing/plans/featured/?product_slug=loan")
        self.assertEqual(featured_response.status_code, 200)
        featured_slugs = {plan["slug"] for plan in featured_response.json()}
        self.assertEqual(featured_slugs, {"starter"})

        bundle_response = self.client.get("/api/billing/plans/active/?product_slugs=loan,nexus")
        self.assertEqual(bundle_response.status_code, 200)
        bundle_slugs = {plan["slug"] for plan in bundle_response.json()}
        self.assertEqual(bundle_slugs, {"starter"})

    def test_platform_admin_plan_changes_are_live_and_not_cached(self):
        admin_user = get_user_model().objects.create_user(
            username="plans-admin@example.com",
            email="plans-admin@example.com",
            password="pass1234",
            is_staff=True,
        )
        self.client.force_authenticate(user=admin_user)

        create_response = self.client.post(
            "/api/platform-admin/plans/",
            {
                "slug": "live-plan",
                "name": "Live Plan",
                "description": "Plan created from Aurus Admin",
                "base_price": "79.00",
                "document_credits_per_month": 700,
                "max_users": 7,
                "is_active": True,
                "is_featured": True,
                "plan_features": ["Feature A", "Feature B"],
                "product_slug": "loan",
                "product_configs": [
                    {
                        "product_slug": "loan",
                        "is_enabled": True,
                        "user_limit": 7,
                        "config": {"live_feature": True},
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, 201)
        self.assertIn("no-store", create_response["Cache-Control"])
        plan_id = create_response.json()["id"]
        self.assertEqual(create_response.json()["version"], 1)
        self.assertEqual(PricingPlanVersion.objects.filter(plan_object_id=plan_id).count(), 1)

        duplicate_response = self.client.post(
            "/api/platform-admin/plans/",
            {"slug": "live-plan", "name": "Duplicate Live Plan", "product_slug": "loan"},
            format="json",
        )
        self.assertEqual(duplicate_response.status_code, 400)

        active_response = self.client.get("/api/billing/plans/active/?product_slug=loan")
        self.assertEqual(active_response.status_code, 200)
        self.assertIn("no-store", active_response["Cache-Control"])
        active_plan = next(plan for plan in active_response.json() if plan["slug"] == "live-plan")
        self.assertEqual(active_plan["plan_features"], ["Feature A", "Feature B"])

        update_response = self.client.patch(
            f"/api/platform-admin/plans/{plan_id}/",
            {
                "product_slug": "loan",
                "plan_features": ["Feature B", "Feature C"],
                "is_featured": False,
                "product_configs": [
                    {
                        "product_slug": "loan",
                        "is_enabled": False,
                        "user_limit": 7,
                        "config": {"live_feature": False},
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.json()["plan_features"], ["Feature B", "Feature C"])
        self.assertEqual(update_response.json()["version"], 2)
        self.assertEqual(PricingPlanVersion.objects.filter(plan_object_id=plan_id).count(), 2)

        versions_response = self.client.get(f"/api/platform-admin/plans/{plan_id}/versions/")
        self.assertEqual(versions_response.status_code, 200)
        self.assertIn("no-store", versions_response["Cache-Control"])
        versions = versions_response.json()
        self.assertEqual([version["version"] for version in versions], [2, 1])
        self.assertEqual(versions[0]["change_type"], "update")
        self.assertEqual(versions[0]["snapshot"]["plan_features"], ["Feature B", "Feature C"])
        self.assertFalse(versions[0]["snapshot"]["products"][0]["is_enabled"])
        self.assertEqual(versions[1]["change_type"], "create")
        self.assertEqual(versions[1]["snapshot"]["base_price"], "79.00")

        hidden_response = self.client.get("/api/billing/plans/active/?product_slug=loan")
        self.assertEqual(hidden_response.status_code, 200)
        self.assertNotIn("live-plan", {plan["slug"] for plan in hidden_response.json()})

    def test_platform_admin_can_manage_multi_product_plan_lifecycle(self):
        admin_user = get_user_model().objects.create_user(
            username="bundle-admin@example.com",
            email="bundle-admin@example.com",
            password="pass1234",
            is_staff=True,
        )
        self.client.force_authenticate(user=admin_user)

        create_response = self.client.post(
            "/api/platform-admin/plans/",
            {
                "slug": "bundle-live",
                "name": "Bundle Live",
                "description": "Bundle controlled by Aurus Admin",
                "base_price": "119.00",
                "document_credits_per_month": 1200,
                "max_users": 12,
                "is_active": True,
                "is_featured": True,
                "plan_features": ["Loan processing", "AP matching"],
                "product_configs": [
                    {
                        "product_slug": "loan",
                        "is_enabled": True,
                        "user_limit": 8,
                        "config": {"live_feature": True, "feature_key": "loan_processing"},
                    },
                    {
                        "product_slug": "nexus",
                        "is_enabled": True,
                        "user_limit": 4,
                        "config": {"live_feature": True, "feature_key": "ap_matching"},
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, 201)
        self.assertIn("no-store", create_response["Cache-Control"])
        plan_id = create_response.json()["id"]
        created_products = {
            product["product_slug"]: product
            for product in create_response.json()["products"]
        }
        self.assertEqual(set(created_products), {"loan", "nexus"})
        self.assertTrue(created_products["loan"]["config"]["live_feature"])

        bundle_response = self.client.get("/api/billing/plans/active/?product_slugs=loan,nexus")
        self.assertEqual(bundle_response.status_code, 200)
        self.assertIn("no-store", bundle_response["Cache-Control"])
        bundle_plan = next(plan for plan in bundle_response.json() if plan["slug"] == "bundle-live")
        self.assertEqual(bundle_plan["plan_features"], ["Loan processing", "AP matching"])

        update_response = self.client.patch(
            f"/api/platform-admin/plans/{plan_id}/",
            {
                "plan_features": ["Loan processing", "Audit export"],
                "product_configs": [
                    {
                        "product_slug": "nexus",
                        "is_enabled": False,
                        "user_limit": 4,
                        "config": {"live_feature": False, "feature_key": "ap_matching"},
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.json()["plan_features"], ["Loan processing", "Audit export"])
        updated_products = {
            product["product_slug"]: product
            for product in update_response.json()["products"]
        }
        self.assertFalse(updated_products["nexus"]["is_enabled"])
        self.assertFalse(updated_products["nexus"]["config"]["live_feature"])

        hidden_bundle_response = self.client.get("/api/billing/plans/active/?product_slugs=loan,nexus")
        self.assertEqual(hidden_bundle_response.status_code, 200)
        self.assertNotIn("bundle-live", {plan["slug"] for plan in hidden_bundle_response.json()})

        loan_only_response = self.client.get("/api/billing/plans/active/?product_slug=loan")
        self.assertEqual(loan_only_response.status_code, 200)
        self.assertIn("bundle-live", {plan["slug"] for plan in loan_only_response.json()})

        scoped_delete_response = self.client.delete(f"/api/platform-admin/plans/{plan_id}/?product_slug=loan")
        self.assertEqual(scoped_delete_response.status_code, 204)
        self.assertIn("no-store", scoped_delete_response["Cache-Control"])
        self.assertTrue(PricingPlan.objects.filter(pk=plan_id).exists())
        self.assertFalse(PricingPlanProduct.objects.filter(plan_id=plan_id, product=self.loan).exists())

        removed_from_loan_response = self.client.get("/api/billing/plans/active/?product_slug=loan")
        self.assertEqual(removed_from_loan_response.status_code, 200)
        self.assertNotIn("bundle-live", {plan["slug"] for plan in removed_from_loan_response.json()})

        delete_response = self.client.delete(f"/api/platform-admin/plans/{plan_id}/")
        self.assertEqual(delete_response.status_code, 204)
        self.assertFalse(PricingPlan.objects.filter(pk=plan_id).exists())

    @patch("billing.gateways.requests.post")
    def test_demo_checkout_stripe_payload_includes_selected_products_and_redirect_context(self, mock_post):
        stripe_response = Mock()
        stripe_response.raise_for_status.return_value = None
        stripe_response.json.return_value = {
            "id": "cs_test_bundle_123",
            "url": "https://checkout.stripe.com/c/pay/cs_test_bundle_123",
        }
        mock_post.return_value = stripe_response

        self.client.force_authenticate(user=self.user)
        with patch.dict("os.environ", {"STRIPE_SECRET_KEY": "sk_test_demo_123"}, clear=False):
            response = self.client.post(
                "/api/billing/demo-checkout/",
                {
                    "plan_id": str(self.plan.id),
                    "product_slugs": ["loan", "nexus"],
                    "buyer_type": "company",
                    "contact_name": "Billing User",
                    "billing_email": "billing@example.com",
                    "organization_name": "North Branch",
                    "origin": "http://localhost:3000",
                    "success_path": "/products/loan/pricing",
                    "cancel_path": "/products/loan/pricing",
                },
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["provider"], "stripe")
        self.assertEqual(response.json()["buyerType"], "company")
        request_payload = mock_post.call_args.kwargs["data"]
        self.assertEqual(request_payload["metadata[selected_product_slugs]"], "loan,nexus")
        self.assertEqual(request_payload["metadata[billing_cycle]"], self.plan.billing_cycle)
        self.assertIn("session_id=", request_payload["success_url"])
        self.assertIn("plan_id=", request_payload["success_url"])
        self.assertIn("product_slugs=", request_payload["success_url"])

    def test_pending_company_plan_assignment_activates_after_approval(self):
        pending_user = get_user_model().objects.create_user(
            username="pending@example.com",
            email="pending@example.com",
            password="pass1234",
            first_name="Pending",
            last_name="Owner",
        )
        approver = get_user_model().objects.create_user(
            username="approver@example.com",
            email="approver@example.com",
            password="pass1234",
            is_staff=True,
        )
        pending_workspace = Workspace.objects.create(name="Pending Org", created_by=pending_user, status="trial")
        WorkspaceMembership.objects.create(
            user=pending_user,
            workspace=pending_workspace,
            membership_type="owner",
        )
        CompanyProfile.objects.create(
            workspace=pending_workspace,
            onboarding_type="organization",
            display_name="Pending Org",
            legal_name="Pending Org LLC",
            status="pending_review",
            due_diligence_status="pending",
            agreement_accepted=True,
            training_acknowledged=True,
            purpose_acknowledged=True,
        )

        self.client.force_authenticate(user=pending_user)
        apply_response = self.client.post(
            "/api/billing/onboarding/apply-plan/",
            {
                "workspace_id": str(pending_workspace.id),
                "plan_id": str(self.plan.id),
                "product_slugs": ["loan"],
                "onboarding_type": "organization",
                "company_name": "Pending Org",
                "contact_name": "Pending Owner",
                "billing_email": "pending@example.com",
            },
            format="json",
        )
        self.assertEqual(apply_response.status_code, 200)
        self.assertEqual(
            WorkspaceProduct.objects.filter(workspace=pending_workspace, is_enabled=True).count(),
            0,
        )
        self.assertFalse(
            UserProductRoleAssignment.objects.filter(
                user=pending_user,
                workspace=pending_workspace,
                is_active=True,
            ).exists()
        )

        self.client.force_authenticate(user=approver)
        approval_response = self.client.post(
            f"/api/companies/{pending_workspace.id}/approval/",
            {
                "status": "approved",
                "due_diligence_status": "approved",
            },
            format="json",
        )
        self.assertEqual(approval_response.status_code, 200)
        enabled_products = set(
            WorkspaceProduct.objects.filter(workspace=pending_workspace, is_enabled=True)
            .values_list("product__slug", flat=True)
        )
        self.assertEqual(enabled_products, {"loan"})
        active_roles = set(
            UserProductRoleAssignment.objects.filter(
                user=pending_user,
                workspace=pending_workspace,
                is_active=True,
            ).values_list("role__name", flat=True)
        )
        self.assertEqual(active_roles, {"client_admin"})
