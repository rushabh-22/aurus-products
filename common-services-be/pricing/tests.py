import json
from datetime import date, datetime, timedelta
from decimal import Decimal
from unittest.mock import Mock, patch

from django.contrib import admin as django_admin
from django.test import RequestFactory
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import ClientAccount, CustomUser, LoanOfficerProfile, Role
from core.models import UploadedFile

from .admin import PricingCatalogAdmin
from .management.commands.seed_default_plans import Command as SeedDefaultPlansCommand
from .models import (
    AuditLog,
    ClientPlanAssignment,
    Customer,
    Invoice,
    PricingCatalog,
    PricingPlan,
    Subscription,
)
from .usage import (
    calculate_document_credit_cost,
    PlanUsageLimitError,
    build_usage_payload,
    consume_api_calls_for_assignment,
    consume_document_credits_for_assignment,
    sync_usage_for_client_id,
)


@override_settings(ROOT_URLCONF="docAnalysis.urls")
class PricingCatalogTests(TestCase):
    def _create_catalog_with_plan(
        self,
        *,
        catalog_name="Default Pricing",
        is_default=True,
        is_active=True,
        plan_name="Starter",
        billing_cycle="monthly",
        base_price="49.00",
    ):
        catalog = PricingCatalog.objects.create(
            name=catalog_name,
            is_default=is_default,
            is_active=is_active,
        )
        plan = PricingPlan.objects.create(
            catalog=catalog,
            name=plan_name,
            description=f"{plan_name} demo plan",
            plan_type="basic",
            billing_cycle=billing_cycle,
            base_price=base_price,
            max_users=3,
            max_loan_applications=100,
            max_storage_gb=5,
        )
        return catalog, plan

    def _build_confirm_session_payload(self, plan, **overrides):
        payload = {
            "id": "cs_test_demo_confirm_123",
            "status": "complete",
            "payment_status": "paid",
            "mode": "subscription",
            "payment_intent": "pi_test_demo_123",
            "subscription": "sub_test_demo_123",
            "amount_subtotal": 7900,
            "amount_tax": 0,
            "amount_total": 7900,
            "created": 1710000000,
            "customer_email": "jamie@example.com",
            "customer_details": {
                "email": "jamie@example.com",
                "name": "Jamie Loan Officer",
            },
            "metadata": {
                "plan_id": str(plan.id),
                "buyer_type": "individual_officer",
                "contact_name": "Jamie Loan Officer",
                "billing_email": "jamie@example.com",
                "organization_name": "North Branch",
            },
        }
        payload.update(overrides)
        return payload

    def _create_user_with_roles(self, *, email, roles, client_id=None, first_name="Jamie", last_name="Lane"):
        role_objects = []
        for role_name in roles:
            role_obj, _ = Role.objects.get_or_create(name=role_name)
            role_objects.append(role_obj)

        user = CustomUser.objects.create_user(
            username=email.split("@", 1)[0],
            email=email,
            password="Testpass123!",
            first_name=first_name,
            last_name=last_name,
            client_id=client_id,
        )
        user.roles.set(role_objects)
        return user

    def _auth_headers_for(self, user):
        access_token = str(RefreshToken.for_user(user).access_token)
        return {"HTTP_AUTHORIZATION": f"Bearer {access_token}"}

    def test_scheduled_catalog_overrides_default_then_falls_back(self):
        default_catalog = PricingCatalog.objects.create(
            name="Default Pricing",
            is_default=True,
            is_active=True,
            manage_plan_header_title="Default Title",
            manage_plan_header_subtitle="Default Subtitle",
        )
        march_sale = PricingCatalog.objects.create(
            name="March Sale",
            is_active=True,
            start_date=date(2026, 3, 1),
            end_date=date(2026, 3, 31),
            priority=10,
            manage_plan_header_title="March Sale Title",
            manage_plan_header_subtitle="March Sale Subtitle",
        )

        self.assertEqual(PricingCatalog.get_active_catalog(date(2026, 2, 20)), default_catalog)
        self.assertEqual(PricingCatalog.get_active_catalog(date(2026, 3, 15)), march_sale)
        self.assertEqual(PricingCatalog.get_active_catalog(date(2026, 4, 1)), default_catalog)

    def test_sync_matrix_persists_tiers_and_features(self):
        catalog = PricingCatalog.objects.create(
            name="Default Pricing",
            is_default=True,
            is_active=True,
        )

        catalog.sync_matrix_config(
            {
                "tiers": [
                    {
                        "client_id": "starter",
                        "name": "Starter",
                        "description": "Entry tier",
                        "plan_type": "basic",
                        "billing_cycle": "monthly",
                        "base_price": "29.00",
                        "setup_fee": "0.00",
                        "monthly_discount_percent": "0.00",
                        "yearly_discount_percent": "10.00",
                        "is_active": True,
                        "is_featured": False,
                    },
                    {
                        "client_id": "growth",
                        "name": "Growth",
                        "description": "Team tier",
                        "plan_type": "standard",
                        "billing_cycle": "monthly",
                        "base_price": "99.00",
                        "setup_fee": "0.00",
                        "monthly_discount_percent": "0.00",
                        "yearly_discount_percent": "15.00",
                        "is_active": True,
                        "is_featured": True,
                    },
                ],
                "features": [
                    {
                        "client_id": "feature_users",
                        "key": "max_users",
                        "label": "Users",
                        "value_type": "count",
                        "show_on_pricing_table": True,
                        "values": {
                            "starter": {"value": 3, "is_visible": True},
                            "growth": {"value": 10, "is_visible": True},
                        },
                    },
                    {
                        "client_id": "feature_api",
                        "key": "api_access",
                        "label": "API Access",
                        "value_type": "boolean",
                        "show_on_pricing_table": True,
                        "values": {
                            "starter": {"value": False, "is_visible": True},
                            "growth": {"value": True, "is_visible": True},
                        },
                    },
                    {
                        "client_id": "feature_support",
                        "key": "support_channel",
                        "label": "Support",
                        "value_type": "text",
                        "show_on_pricing_table": True,
                        "values": {
                            "starter": {"value": "Email", "is_visible": True},
                            "growth": {"value": "Priority chat", "is_visible": True},
                        },
                    },
                ],
            }
        )

        self.assertEqual(catalog.plans.count(), 2)
        starter = catalog.plans.get(name="Starter")
        growth = catalog.plans.get(name="Growth")

        self.assertEqual(starter.max_users, 3)
        self.assertFalse(starter.api_access)
        self.assertEqual(growth.max_users, 10)
        self.assertTrue(growth.api_access)

        starter_features = starter.get_configured_plan_features(include_hidden=False)
        self.assertEqual(starter_features[0]["key"], "max_users")
        self.assertEqual(starter_features[0]["value"], 3)
        self.assertEqual(starter_features[1]["key"], "api_access")
        self.assertFalse(starter_features[1]["value"])
        self.assertEqual(starter_features[2]["key"], "support_channel")
        self.assertEqual(starter_features[2]["value"], "Email")

    def test_build_seed_matrix_config_clones_default_catalog_without_ids(self):
        catalog = PricingCatalog.objects.create(
            name="Default Pricing",
            is_default=True,
            is_active=True,
        )
        catalog.sync_matrix_config(
            {
                "tiers": [
                    {
                        "client_id": "starter",
                        "name": "Starter",
                        "description": "Entry tier",
                        "plan_type": "basic",
                        "billing_cycle": "monthly",
                        "base_price": "29.00",
                        "setup_fee": "0.00",
                        "monthly_discount_percent": "0.00",
                        "yearly_discount_percent": "10.00",
                        "is_active": True,
                        "is_featured": False,
                    }
                ],
                "features": [
                    {
                        "client_id": "feature_users",
                        "key": "max_users",
                        "label": "Users",
                        "value_type": "count",
                        "show_on_pricing_table": True,
                        "values": {
                            "starter": {"value": 3, "is_visible": True},
                        },
                    }
                ],
            }
        )

        seeded_matrix = PricingCatalog.build_seed_matrix_config(catalog)

        self.assertEqual(seeded_matrix["tiers"][0]["client_id"], "tier_1")
        self.assertEqual(seeded_matrix["tiers"][0]["id"], "")
        self.assertEqual(seeded_matrix["features"][0]["id"], "")
        self.assertEqual(seeded_matrix["features"][0]["values"]["tier_1"]["value"], 3)
        self.assertTrue(seeded_matrix["features"][0]["values"]["tier_1"]["is_visible"])

    def test_subscription_billing_returns_active_catalog_plans(self):
        default_catalog = PricingCatalog.objects.create(
            name="Default Pricing",
            is_default=True,
            is_active=True,
            manage_plan_header_title="Default Title",
            manage_plan_header_subtitle="Default Subtitle",
        )
        march_sale = PricingCatalog.objects.create(
            name="March Sale",
            is_active=True,
            start_date=date(2026, 3, 1),
            end_date=date(2026, 3, 31),
            priority=10,
            manage_plan_header_title="March Sale Title",
            manage_plan_header_subtitle="March Sale Subtitle",
        )

        PricingPlan.objects.create(
            catalog=default_catalog,
            name="Starter",
            description="Default starter",
            plan_type="basic",
            billing_cycle="monthly",
            base_price="49.00",
            max_users=3,
            max_loan_applications=100,
            max_storage_gb=5,
        )
        PricingPlan.objects.create(
            catalog=march_sale,
            name="Starter",
            description="March starter",
            plan_type="basic",
            billing_cycle="monthly",
            base_price="29.00",
            max_users=5,
            max_loan_applications=150,
            max_storage_gb=10,
        )

        march_now = timezone.make_aware(datetime(2026, 3, 15, 12, 0, 0))
        april_now = timezone.make_aware(datetime(2026, 4, 2, 12, 0, 0))

        with patch("pricing.models.timezone.now", return_value=march_now):
            response = self.client.get(reverse("subscription-billing"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["catalog"]["name"], "March Sale")
        self.assertEqual(len(response.json()["plans"]), 1)
        self.assertEqual(response.json()["plans"][0]["base_price"], "29.00")
        self.assertEqual(response.json()["nextChangeAt"], "2026-04-01T00:00:00+00:00")
        self.assertEqual(response.json()["managePlan"]["headerTitle"], "March Sale Title")
        self.assertEqual(response.json()["managePlan"]["headerSubtitle"], "March Sale Subtitle")

        with patch("pricing.models.timezone.now", return_value=april_now):
            response = self.client.get(reverse("subscription-billing"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["catalog"]["name"], "Default Pricing")
        self.assertEqual(response.json()["plans"][0]["base_price"], "49.00")
        self.assertIsNone(response.json()["nextChangeAt"])
        self.assertEqual(response.json()["managePlan"]["headerTitle"], "Default Title")
        self.assertEqual(response.json()["managePlan"]["headerSubtitle"], "Default Subtitle")

    @override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:3000"])
    def test_demo_checkout_requires_configured_stripe_key(self):
        _, plan = self._create_catalog_with_plan()

        with patch.dict("os.environ", {}, clear=True):
            response = self.client.post(
                reverse("pricing-demo-checkout"),
                data=json.dumps(
                    {
                        "plan_id": str(plan.id),
                        "buyer_type": "company",
                        "contact_name": "Demo Buyer",
                        "billing_email": "demo@example.com",
                        "organization_name": "Demo Mortgage",
                        "origin": "http://localhost:3000",
                    }
                ),
                content_type="application/json",
                HTTP_ORIGIN="http://localhost:3000",
            )

        self.assertEqual(response.status_code, 503)
        self.assertIn("STRIPE_SECRET_KEY", response.json()["detail"])

    @override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:3000"])
    @patch("pricing.views.requests.post")
    def test_demo_checkout_creates_stripe_session_for_active_plan(self, mock_post):
        _, plan = self._create_catalog_with_plan(base_price="79.00")
        stripe_response = Mock()
        stripe_response.raise_for_status.return_value = None
        stripe_response.json.return_value = {
            "id": "cs_test_demo_123",
            "url": "https://checkout.stripe.com/c/pay/cs_test_demo_123",
        }
        mock_post.return_value = stripe_response

        with patch.dict("os.environ", {"STRIPE_SECRET_KEY": "sk_test_demo_123"}, clear=False):
            response = self.client.post(
                reverse("pricing-demo-checkout"),
                data=json.dumps(
                    {
                        "plan_id": str(plan.id),
                        "buyer_type": "individual_officer",
                        "contact_name": "Jamie Loan Officer",
                        "billing_email": "jamie@example.com",
                        "organization_name": "North Branch",
                        "origin": "http://localhost:3000",
                        "success_path": "/",
                        "cancel_path": "/",
                    }
                ),
                content_type="application/json",
                HTTP_ORIGIN="http://localhost:3000",
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.json()["checkoutUrl"],
            "https://checkout.stripe.com/c/pay/cs_test_demo_123",
        )
        self.assertEqual(response.json()["plan"]["name"], plan.name)

        self.assertTrue(mock_post.called)
        request_kwargs = mock_post.call_args.kwargs
        self.assertEqual(
            request_kwargs["headers"]["Authorization"],
            "Bearer sk_test_demo_123",
        )
        self.assertEqual(
            request_kwargs["data"]["line_items[0][price_data][unit_amount]"],
            "7900",
        )
        self.assertEqual(request_kwargs["data"]["mode"], "subscription")
        self.assertEqual(
            request_kwargs["data"]["metadata[buyer_type]"],
            "individual_officer",
        )
        self.assertIn(
            "stripe_demo_status=success",
            request_kwargs["data"]["success_url"],
        )

    @override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:3000"])
    @patch("pricing.views.requests.post")
    def test_demo_checkout_embedded_mode_returns_client_secret_and_publishable_key(self, mock_post):
        _, plan = self._create_catalog_with_plan(base_price="79.00")
        stripe_response = Mock()
        stripe_response.raise_for_status.return_value = None
        stripe_response.json.return_value = {
            "id": "cs_test_demo_embedded_123",
            "client_secret": "cs_test_demo_embedded_123_secret_456",
        }
        mock_post.return_value = stripe_response

        with patch.dict(
            "os.environ",
            {
                "STRIPE_SECRET_KEY": "sk_test_demo_123",
                "STRIPE_PUBLISHABLE_KEY": "pk_test_demo_123",
            },
            clear=False,
        ):
            response = self.client.post(
                reverse("pricing-demo-checkout"),
                data=json.dumps(
                    {
                        "plan_id": str(plan.id),
                        "buyer_type": "company",
                        "ui_mode": "embedded",
                        "contact_name": "Demo Buyer",
                        "billing_email": "demo@example.com",
                        "organization_name": "Demo Mortgage",
                        "origin": "http://localhost:3000",
                    }
                ),
                content_type="application/json",
                HTTP_ORIGIN="http://localhost:3000",
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.json()["clientSecret"],
            "cs_test_demo_embedded_123_secret_456",
        )
        self.assertEqual(response.json()["publishableKey"], "pk_test_demo_123")
        self.assertEqual(response.json()["uiMode"], "embedded")

        request_kwargs = mock_post.call_args.kwargs
        self.assertEqual(request_kwargs["data"]["ui_mode"], "embedded")

    @override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:3000"])
    @patch("pricing.views.requests.post")
    def test_demo_checkout_annual_cycle_uses_year_interval_and_discounted_amount(self, mock_post):
        _, plan = self._create_catalog_with_plan(base_price="100.00")
        plan.yearly_discount_percent = Decimal("10.00")
        plan.save(update_fields=["yearly_discount_percent", "updated_at"])

        stripe_response = Mock()
        stripe_response.raise_for_status.return_value = None
        stripe_response.json.return_value = {
            "id": "cs_test_demo_annual_123",
            "url": "https://checkout.stripe.com/c/pay/cs_test_demo_annual_123",
        }
        mock_post.return_value = stripe_response

        with patch.dict("os.environ", {"STRIPE_SECRET_KEY": "sk_test_demo_annual"}, clear=False):
            response = self.client.post(
                reverse("pricing-demo-checkout"),
                data=json.dumps(
                    {
                        "plan_id": str(plan.id),
                        "billing_cycle": "annual",
                        "buyer_type": "company",
                        "contact_name": "Annual Buyer",
                        "billing_email": "annual@example.com",
                        "organization_name": "Annual Mortgage",
                        "origin": "http://localhost:3000",
                    }
                ),
                content_type="application/json",
                HTTP_ORIGIN="http://localhost:3000",
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["plan"]["billingCycle"], "yearly")
        self.assertEqual(response.json()["plan"]["basePrice"], "1080.00")
        self.assertEqual(response.json()["plan"]["monthlyEquivalentPrice"], "90.00")

        request_kwargs = mock_post.call_args.kwargs
        self.assertEqual(request_kwargs["data"]["mode"], "subscription")
        self.assertEqual(
            request_kwargs["data"]["line_items[0][price_data][recurring][interval]"],
            "year",
        )
        self.assertEqual(
            request_kwargs["data"]["line_items[0][price_data][unit_amount]"],
            "108000",
        )
        self.assertEqual(request_kwargs["data"]["metadata[billing_cycle]"], "yearly")
        self.assertEqual(request_kwargs["data"]["metadata[billed_price]"], "1080.00")
        self.assertEqual(request_kwargs["data"]["redirect_on_completion"], "never")
        self.assertNotIn("success_url", request_kwargs["data"])
        self.assertNotIn("cancel_url", request_kwargs["data"])

    @patch("pricing.views.requests.get")
    def test_confirm_demo_checkout_records_customer_subscription_invoice_and_audit_log(self, mock_get):
        _, plan = self._create_catalog_with_plan(base_price="79.00")
        stripe_response = Mock()
        stripe_response.raise_for_status.return_value = None
        stripe_response.json.return_value = self._build_confirm_session_payload(plan)
        mock_get.return_value = stripe_response

        with patch.dict("os.environ", {"STRIPE_SECRET_KEY": "sk_test_demo_123"}, clear=False):
            response = self.client.post(
                reverse("pricing-demo-checkout-confirm"),
                data=json.dumps({"session_id": "cs_test_demo_confirm_123"}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["savedToAdmin"])
        self.assertFalse(response.json()["alreadyRecorded"])
        self.assertEqual(Customer.objects.count(), 1)
        self.assertEqual(Subscription.objects.count(), 1)
        self.assertEqual(Invoice.objects.count(), 1)
        invoice = Invoice.objects.get()
        self.assertEqual(invoice.payment_source, "stripe_demo")
        self.assertEqual(invoice.status, "paid")
        self.assertEqual(invoice.stripe_checkout_session_id, "cs_test_demo_confirm_123")
        self.assertEqual(invoice.stripe_payment_intent_id, "pi_test_demo_123")
        self.assertEqual(invoice.stripe_customer_email, "jamie@example.com")

        subscription = Subscription.objects.get()
        self.assertEqual(subscription.payment_source, "stripe_demo")
        self.assertEqual(subscription.stripe_subscription_id, "sub_test_demo_123")

        customer = Customer.objects.get()
        self.assertEqual(customer.email, "jamie@example.com")
        self.assertEqual(customer.customer_type, "individual")

        self.assertEqual(AuditLog.objects.filter(action_type="customer_created").count(), 1)
        self.assertEqual(AuditLog.objects.filter(action_type="subscription_created").count(), 1)
        self.assertEqual(AuditLog.objects.filter(action_type="invoice_created").count(), 1)
        self.assertEqual(AuditLog.objects.filter(action_type="invoice_paid").count(), 1)

    @patch("pricing.views.requests.get")
    def test_confirm_demo_checkout_is_idempotent_for_same_session(self, mock_get):
        _, plan = self._create_catalog_with_plan(base_price="79.00")
        stripe_response = Mock()
        stripe_response.raise_for_status.return_value = None
        stripe_response.json.return_value = self._build_confirm_session_payload(plan)
        mock_get.return_value = stripe_response

        with patch.dict("os.environ", {"STRIPE_SECRET_KEY": "sk_test_demo_123"}, clear=False):
            first_response = self.client.post(
                reverse("pricing-demo-checkout-confirm"),
                data=json.dumps({"session_id": "cs_test_demo_confirm_123"}),
                content_type="application/json",
            )
            second_response = self.client.post(
                reverse("pricing-demo-checkout-confirm"),
                data=json.dumps({"session_id": "cs_test_demo_confirm_123"}),
                content_type="application/json",
            )

        self.assertEqual(first_response.status_code, 200)
        self.assertEqual(second_response.status_code, 200)
        self.assertFalse(first_response.json()["alreadyRecorded"])
        self.assertTrue(second_response.json()["alreadyRecorded"])
        self.assertEqual(Customer.objects.count(), 1)
        self.assertEqual(Subscription.objects.count(), 1)
        self.assertEqual(Invoice.objects.count(), 1)

    def test_apply_onboarding_plan_updates_company_account_and_subscription_context(self):
        _, plan = self._create_catalog_with_plan(base_price="79.00")
        client_account = ClientAccount.objects.create(
            client_id="acme123",
            name="Acme Mortgage",
            verification_status="pending",
            user_limit=1,
            is_active=True,
        )
        user = self._create_user_with_roles(
            email="ops@acme.example",
            roles=["client_admin", "loan_officer"],
            client_id=client_account.client_id,
            first_name="Taylor",
            last_name="Ops",
        )
        response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(plan.id),
                    "onboarding_type": "organization",
                    "company_name": "Acme Mortgage",
                    "contact_name": "Taylor Ops",
                    "billing_email": "ops@acme.example",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )

        self.assertEqual(response.status_code, 200)
        client_account.refresh_from_db()
        assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        subscription = Subscription.objects.get(pk=assignment.subscription_id)
        customer = Customer.objects.get(pk=assignment.customer_id)

        self.assertEqual(client_account.user_limit, plan.max_users)
        self.assertEqual(client_account.verification_status, "pending")
        self.assertIsNone(client_account.verified_at)
        self.assertEqual(assignment.plan_id, plan.id)
        self.assertEqual(subscription.plan_id, plan.id)
        self.assertEqual(subscription.payment_source, "manual")
        self.assertEqual(subscription.status, "trial")
        self.assertEqual(customer.customer_type, "business")

        response_json = response.json()
        self.assertEqual(response_json["user"]["subscription_context"]["plan_id"], str(plan.id))
        self.assertEqual(response_json["user"]["subscription_context"]["plan_name"], plan.name)
        self.assertEqual(response_json["user"]["organization"]["verification_status"], "pending")
        self.assertEqual(
            response_json["user"]["subscription_context"]["billing_status"],
            "pending_verification",
        )
        self.assertTrue(
            response_json["user"]["subscription_context"]["billing_starts_after_verification"]
        )
        self.assertIsNone(response_json["user"]["subscription_context"]["billing_start_date"])

    def test_apply_onboarding_plan_creates_personal_client_account_for_individual(self):
        _, plan = self._create_catalog_with_plan(base_price="39.00")
        user = self._create_user_with_roles(
            email="jamie@example.com",
            roles=["loan_officer"],
            first_name="Jamie",
            last_name="Lane",
        )
        profile = LoanOfficerProfile.objects.create(
            user=user,
            company_name="Lane Lending",
            verification_status="pending",
        )
        response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(plan.id),
                    "onboarding_type": "individual",
                    "company_name": "Lane Lending",
                    "contact_name": "Jamie Lane",
                    "billing_email": "jamie@example.com",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )

        self.assertEqual(response.status_code, 200)
        user.refresh_from_db()
        profile.refresh_from_db()
        self.assertTrue(user.client_id)

        client_account = ClientAccount.objects.get(client_id=user.client_id)
        assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        subscription = Subscription.objects.get(pk=assignment.subscription_id)
        customer = Customer.objects.get(pk=assignment.customer_id)

        self.assertEqual(client_account.name, "Lane Lending")
        self.assertEqual(client_account.user_limit, plan.max_users)
        self.assertEqual(client_account.verification_status, "approved")
        self.assertEqual(profile.verification_status, "pending")
        self.assertIsNone(profile.verified_at)
        self.assertEqual(assignment.onboarding_type, "individual")
        self.assertEqual(subscription.current_users, 1)
        self.assertEqual(subscription.status, "trial")
        self.assertEqual(customer.customer_type, "individual")

        response_json = response.json()
        self.assertEqual(response_json["user"]["client_id"], client_account.client_id)
        self.assertEqual(response_json["user"]["subscription_context"]["onboarding_type"], "individual")
        self.assertEqual(
            response_json["user"]["subscription_context"]["billing_status"],
            "pending_verification",
        )
        self.assertEqual(
            response_json["user"]["subscription_context"]["verification_source"],
            "profile",
        )

    def test_apply_onboarding_plan_with_annual_cycle_updates_snapshot_and_subscription_context(self):
        _, plan = self._create_catalog_with_plan(base_price="100.00")
        plan.yearly_discount_percent = Decimal("10.00")
        plan.save(update_fields=["yearly_discount_percent", "updated_at"])

        client_account = ClientAccount.objects.create(
            client_id="annual123",
            name="Annual Mortgage",
            verification_status="pending",
            user_limit=1,
            is_active=True,
        )
        user = self._create_user_with_roles(
            email="annual@acme.example",
            roles=["client_admin"],
            client_id=client_account.client_id,
            first_name="Avery",
            last_name="Annual",
        )

        response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(plan.id),
                    "billing_cycle": "annual",
                    "onboarding_type": "organization",
                    "company_name": "Annual Mortgage",
                    "contact_name": "Avery Annual",
                    "billing_email": "annual@acme.example",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )

        self.assertEqual(response.status_code, 200)
        assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        subscription = Subscription.objects.get(pk=assignment.subscription_id)
        response_json = response.json()

        self.assertEqual(subscription.custom_price, Decimal("1080.00"))
        self.assertEqual(assignment.config_snapshot["billingCycle"], "yearly")
        self.assertEqual(assignment.config_snapshot["basePrice"], "1080.00")
        self.assertEqual(assignment.config_snapshot["monthlyEquivalentPrice"], "90.00")
        self.assertEqual(response_json["user"]["subscription_context"]["billing_cycle"], "yearly")
        self.assertEqual(response_json["user"]["subscription_context"]["base_price"], "1080.00")
        self.assertEqual(
            response_json["user"]["subscription_context"]["monthly_equivalent_price"],
            "90.00",
        )

    def test_apply_onboarding_plan_upgrades_existing_subscription_assignment(self):
        catalog = PricingCatalog.objects.create(
            name="Default Pricing",
            is_default=True,
            is_active=True,
        )
        starter = PricingPlan.objects.create(
            catalog=catalog,
            name="Starter",
            description="Starter plan",
            plan_type="basic",
            billing_cycle="monthly",
            base_price="49.00",
            max_users=3,
            max_loan_applications=100,
            max_storage_gb=5,
        )
        premium = PricingPlan.objects.create(
            catalog=catalog,
            name="Premium",
            description="Premium plan",
            plan_type="premium",
            billing_cycle="monthly",
            base_price="149.00",
            max_users=15,
            max_loan_applications=1000,
            max_storage_gb=50,
            is_featured=True,
        )
        client_account = ClientAccount.objects.create(
            client_id="upgrade1",
            name="Upgrade Mortgage",
            verification_status="pending",
            user_limit=1,
            is_active=True,
        )
        user = self._create_user_with_roles(
            email="billing@upgrade.example",
            roles=["client_admin"],
            client_id=client_account.client_id,
            first_name="Alex",
            last_name="Billing",
        )

        first_response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(starter.id),
                    "onboarding_type": "organization",
                    "company_name": "Upgrade Mortgage",
                    "contact_name": "Alex Billing",
                    "billing_email": "billing@upgrade.example",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )
        self.assertEqual(first_response.status_code, 200)

        initial_assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        initial_subscription_id = initial_assignment.subscription_id

        second_response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(premium.id),
                    "onboarding_type": "organization",
                    "company_name": "Upgrade Mortgage",
                    "contact_name": "Alex Billing",
                    "billing_email": "billing@upgrade.example",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )

        self.assertEqual(second_response.status_code, 200)
        client_account.refresh_from_db()
        updated_assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        updated_subscription = Subscription.objects.get(pk=updated_assignment.subscription_id)

        self.assertEqual(ClientPlanAssignment.objects.count(), 1)
        self.assertEqual(Customer.objects.count(), 1)
        self.assertEqual(Subscription.objects.count(), 1)
        self.assertEqual(updated_assignment.plan_id, premium.id)
        self.assertEqual(updated_assignment.subscription_id, initial_subscription_id)
        self.assertEqual(updated_subscription.plan_id, premium.id)
        self.assertEqual(client_account.user_limit, premium.max_users)
        self.assertEqual(
            second_response.json()["user"]["subscription_context"]["plan_name"],
            premium.name,
        )

    def test_company_subscription_activates_when_account_is_verified(self):
        _, plan = self._create_catalog_with_plan(base_price="79.00")
        client_account = ClientAccount.objects.create(
            client_id="verify-org-1",
            name="Verify Mortgage",
            verification_status="pending",
            user_limit=1,
            is_active=True,
        )
        user = self._create_user_with_roles(
            email="verify@company.example",
            roles=["client_admin"],
            client_id=client_account.client_id,
            first_name="Taylor",
            last_name="Ops",
        )

        apply_response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(plan.id),
                    "onboarding_type": "organization",
                    "company_name": "Verify Mortgage",
                    "contact_name": "Taylor Ops",
                    "billing_email": "verify@company.example",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )
        self.assertEqual(apply_response.status_code, 200)

        assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        approved_at = timezone.make_aware(datetime(2026, 3, 20, 9, 0, 0))
        client_account.verification_status = "approved"
        client_account.verified_at = approved_at
        client_account.save()

        assignment.refresh_from_db()
        assignment.subscription.refresh_from_db()

        self.assertEqual(assignment.subscription.status, "active")
        self.assertEqual(assignment.subscription.start_date, approved_at)

    def test_individual_subscription_activates_when_profile_is_verified(self):
        _, plan = self._create_catalog_with_plan(base_price="39.00")
        user = self._create_user_with_roles(
            email="verify-lo@example.com",
            roles=["loan_officer"],
            first_name="Jamie",
            last_name="Lane",
        )
        profile = LoanOfficerProfile.objects.create(
            user=user,
            company_name="Lane Lending",
            verification_status="pending",
        )

        apply_response = self.client.post(
            reverse("pricing-onboarding-apply-plan"),
            data=json.dumps(
                {
                    "plan_id": str(plan.id),
                    "onboarding_type": "individual",
                    "company_name": "Lane Lending",
                    "contact_name": "Jamie Lane",
                    "billing_email": "verify-lo@example.com",
                }
            ),
            content_type="application/json",
            **self._auth_headers_for(user),
        )
        self.assertEqual(apply_response.status_code, 200)

        user.refresh_from_db()
        client_account = ClientAccount.objects.get(client_id=user.client_id)
        assignment = ClientPlanAssignment.objects.get(client_account=client_account)
        approved_at = timezone.make_aware(datetime(2026, 3, 21, 10, 30, 0))
        profile.verification_status = "approved"
        profile.verified_at = approved_at
        profile.save()

        assignment.refresh_from_db()
        assignment.subscription.refresh_from_db()

        self.assertEqual(assignment.subscription.status, "active")
        self.assertEqual(assignment.subscription.start_date, approved_at)

    def test_sync_usage_counts_members_storage_and_exposes_usage_payload(self):
        catalog, plan = self._create_catalog_with_plan(plan_name="Growth")
        plan.max_users = 10
        plan.max_storage_gb = 5
        plan.api_calls_per_month = 10000
        plan.api_access = True
        plan.save(update_fields=["max_users", "max_storage_gb", "api_calls_per_month", "api_access", "updated_at"])

        client_account = ClientAccount.objects.create(
            client_id="usage100",
            name="Usage Mortgage",
            user_limit=10,
            verification_status="approved",
        )
        customer = Customer.objects.create(
            name="Usage Mortgage",
            email="billing@usage.example",
            company_name="Usage Mortgage",
            customer_type="business",
        )
        subscription = Subscription.objects.create(
            customer=customer,
            plan=plan,
            status="active",
            current_loan_applications=27,
            start_date=timezone.now(),
            current_api_calls=125,
            usage_period_start=timezone.localdate().replace(day=1),
        )
        assignment = ClientPlanAssignment.objects.create(
            client_account=client_account,
            plan=plan,
            customer=customer,
            subscription=subscription,
            onboarding_type="organization",
            config_snapshot={},
        )

        admin_user = self._create_user_with_roles(
            email="admin@usage.example",
            roles=["client_admin"],
            client_id=client_account.client_id,
        )
        self._create_user_with_roles(
            email="officer@usage.example",
            roles=["loan_officer"],
            client_id=client_account.client_id,
        )
        UploadedFile.objects.create(
            host=admin_user,
            name="bank.pdf",
            file="https://example.com/bank.pdf",
            file_size_bytes=2 * 1024 * 1024 * 1024,
            status="completed",
        )

        sync_usage_for_client_id(client_account.client_id)

        assignment.refresh_from_db()
        assignment.subscription.refresh_from_db()

        self.assertEqual(assignment.subscription.current_users, 2)
        self.assertEqual(assignment.subscription.current_storage_bytes, 2 * 1024 * 1024 * 1024)

        usage_payload = build_usage_payload(assignment)
        self.assertEqual(usage_payload["metrics"]["licensedUsers"], 10)
        self.assertEqual(usage_payload["metrics"]["documentCreditsLimit"], 100)
        self.assertEqual(usage_payload["metrics"]["documentCreditsUsed"], 27)
        self.assertEqual(usage_payload["metrics"]["documentCreditsRemaining"], 73)
        self.assertEqual(usage_payload["usage"]["credits"]["used"], 27)
        self.assertEqual(usage_payload["usage"]["credits"]["limit"], 100)
        self.assertEqual(usage_payload["usage"]["members"]["used"], 2)
        self.assertEqual(usage_payload["usage"]["members"]["limit"], 10)
        self.assertEqual(usage_payload["usage"]["storage"]["limit"], 5)
        self.assertEqual(usage_payload["usage"]["storage"]["usedDisplay"], "2.00 GB")
        self.assertEqual(usage_payload["usage"]["api"]["used"], 125)
        self.assertEqual(usage_payload["usage"]["api"]["limit"], 10000)

    def test_usage_limits_and_credit_enforcement_use_assignment_snapshot_after_plan_changes(self):
        _, plan = self._create_catalog_with_plan(plan_name="Snapshot")
        plan.max_users = 3
        plan.max_loan_applications = 2
        plan.max_storage_gb = 4
        plan.api_calls_per_month = 2
        plan.api_access = True
        plan.save(
            update_fields=[
                "max_users",
                "max_loan_applications",
                "max_storage_gb",
                "api_calls_per_month",
                "api_access",
                "updated_at",
            ]
        )

        client_account = ClientAccount.objects.create(
            client_id="snapshot100",
            name="Snapshot Mortgage",
            user_limit=3,
            verification_status="approved",
        )
        customer = Customer.objects.create(
            name="Snapshot Mortgage",
            email="billing@snapshot.example",
            company_name="Snapshot Mortgage",
            customer_type="business",
        )
        subscription = Subscription.objects.create(
            customer=customer,
            plan=plan,
            status="active",
            current_loan_applications=1,
            current_api_calls=1,
            start_date=timezone.now(),
            usage_period_start=timezone.localdate().replace(day=1),
        )
        assignment = ClientPlanAssignment.objects.create(
            client_account=client_account,
            plan=plan,
            customer=customer,
            subscription=subscription,
            onboarding_type="organization",
            config_snapshot={
                "limits": {
                    "max_users": 3,
                    "max_loan_applications": 2,
                    "max_storage_gb": 4,
                    "api_calls_per_month": 2,
                }
            },
        )

        plan.max_users = 99
        plan.max_loan_applications = 99
        plan.max_storage_gb = 99
        plan.api_calls_per_month = 99
        plan.save(
            update_fields=[
                "max_users",
                "max_loan_applications",
                "max_storage_gb",
                "api_calls_per_month",
                "updated_at",
            ]
        )

        usage_payload = build_usage_payload(assignment)
        self.assertEqual(usage_payload["metrics"]["licensedUsers"], 3)
        self.assertEqual(usage_payload["metrics"]["documentCreditsLimit"], 2)
        self.assertEqual(usage_payload["usage"]["storage"]["limit"], 4)
        self.assertEqual(usage_payload["usage"]["api"]["limit"], 2)

        consume_document_credits_for_assignment(assignment, 1, action_label="Document processing")
        with self.assertRaises(PlanUsageLimitError) as credit_error:
            consume_document_credits_for_assignment(assignment, 1, action_label="Document processing")
        self.assertEqual(credit_error.exception.payload["document_credit_limit"], 2)

        consume_api_calls_for_assignment(assignment, 1, action_label="API usage")
        with self.assertRaises(PlanUsageLimitError) as api_error:
            consume_api_calls_for_assignment(assignment, 1, action_label="API usage")
        self.assertEqual(api_error.exception.payload["api_call_limit"], 2)

    def test_consume_api_calls_resets_monthly_and_enforces_limit(self):
        _, plan = self._create_catalog_with_plan(plan_name="Starter")
        plan.api_calls_per_month = 2
        plan.api_access = True
        plan.save(update_fields=["api_calls_per_month", "api_access", "updated_at"])

        client_account = ClientAccount.objects.create(
            client_id="api100",
            name="API Mortgage",
            user_limit=5,
            verification_status="approved",
        )
        customer = Customer.objects.create(
            name="API Mortgage",
            email="billing@api.example",
            company_name="API Mortgage",
            customer_type="business",
        )
        subscription = Subscription.objects.create(
            customer=customer,
            plan=plan,
            status="active",
            start_date=timezone.now(),
            current_api_calls=1,
            usage_period_start=timezone.localdate().replace(day=1),
        )
        assignment = ClientPlanAssignment.objects.create(
            client_account=client_account,
            plan=plan,
            customer=customer,
            subscription=subscription,
            onboarding_type="organization",
            config_snapshot={},
        )

        consume_api_calls_for_assignment(assignment, 1, action_label="Document processing")
        assignment.subscription.refresh_from_db()
        self.assertEqual(assignment.subscription.current_api_calls, 2)

        with self.assertRaises(PlanUsageLimitError):
            consume_api_calls_for_assignment(assignment, 1, action_label="Document processing")

        previous_month = (timezone.localdate().replace(day=1) - timedelta(days=1)).replace(day=1)
        assignment.subscription.current_api_calls = 2
        assignment.subscription.usage_period_start = previous_month
        assignment.subscription.save(update_fields=["current_api_calls", "usage_period_start", "updated_at"])

        consume_api_calls_for_assignment(assignment, 1, action_label="Document processing")
        assignment.subscription.refresh_from_db()
        self.assertEqual(assignment.subscription.current_api_calls, 1)

    def test_calculate_document_credit_cost_uses_pdf_page_bands_and_images(self):
        image_cost = calculate_document_credit_cost(
            file_format="image",
            file_name="paystub.png",
        )
        pdf_cost = calculate_document_credit_cost(
            file_format="file",
            file_name="statement.pdf",
            page_count=15,
        )

        self.assertEqual(image_cost["credits"], 1)
        self.assertEqual(image_cost["document_type"], "image")
        self.assertEqual(pdf_cost["credits"], 3)
        self.assertEqual(pdf_cost["page_count"], 15)
        self.assertEqual(pdf_cost["document_type"], "pdf")

    def test_consume_document_credits_resets_monthly_and_enforces_limit(self):
        _, plan = self._create_catalog_with_plan(plan_name="Starter")
        plan.max_loan_applications = 2
        plan.save(update_fields=["max_loan_applications", "updated_at"])

        client_account = ClientAccount.objects.create(
            client_id="credits100",
            name="Credits Mortgage",
            user_limit=5,
            verification_status="approved",
        )
        customer = Customer.objects.create(
            name="Credits Mortgage",
            email="billing@credits.example",
            company_name="Credits Mortgage",
            customer_type="business",
        )
        subscription = Subscription.objects.create(
            customer=customer,
            plan=plan,
            status="active",
            start_date=timezone.now(),
            current_loan_applications=1,
            usage_period_start=timezone.localdate().replace(day=1),
        )
        assignment = ClientPlanAssignment.objects.create(
            client_account=client_account,
            plan=plan,
            customer=customer,
            subscription=subscription,
            onboarding_type="organization",
            config_snapshot={},
        )

        consume_document_credits_for_assignment(assignment, 1, action_label="Document processing")
        assignment.subscription.refresh_from_db()
        self.assertEqual(assignment.subscription.current_loan_applications, 2)

        with self.assertRaises(PlanUsageLimitError):
            consume_document_credits_for_assignment(assignment, 1, action_label="Document processing")

        previous_month = (timezone.localdate().replace(day=1) - timedelta(days=1)).replace(day=1)
        assignment.subscription.current_loan_applications = 2
        assignment.subscription.usage_period_start = previous_month
        assignment.subscription.save(update_fields=["current_loan_applications", "usage_period_start", "updated_at"])

        consume_document_credits_for_assignment(assignment, 1, action_label="Document processing")
        assignment.subscription.refresh_from_db()
        self.assertEqual(assignment.subscription.current_loan_applications, 1)


class PricingAdminPermissionTests(TestCase):
    def test_staff_user_can_view_pricing_catalog_admin_without_dokrunch_role(self):
        request = RequestFactory().get("/admin/pricing/pricingcatalog/")
        request.user = CustomUser.objects.create_user(
            username="staging-staff",
            email="staging-staff@example.com",
            password="Testpass123!",
            is_staff=True,
        )

        admin_view = PricingCatalogAdmin(PricingCatalog, django_admin.site)

        self.assertTrue(admin_view.has_module_permission(request))
        self.assertTrue(admin_view.has_view_permission(request))
        self.assertFalse(admin_view.has_change_permission(request))

    def test_superuser_can_access_pricing_catalog_admin_without_dokrunch_role(self):
        request = RequestFactory().get("/admin/pricing/pricingcatalog/")
        request.user = CustomUser.objects.create_superuser(
            username="staging-admin",
            email="staging-admin@example.com",
            password="Testpass123!",
        )

        admin_view = PricingCatalogAdmin(PricingCatalog, django_admin.site)

        self.assertTrue(admin_view.has_module_permission(request))
        self.assertTrue(admin_view.has_view_permission(request))
        self.assertTrue(admin_view.has_change_permission(request))


class SeedDefaultPlansCommandTests(TestCase):
    def test_starter_default_plan_has_billable_price(self):
        starter_plan = next(
            plan for plan in SeedDefaultPlansCommand._default_plans() if plan["name"] == "Starter"
        )

        self.assertEqual(starter_plan["base_price"], "29.00")
        self.assertEqual(starter_plan["max_loan_applications"], 500)
