from django.conf import settings
from django.contrib import admin
from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from accounts.models import ClientAccount, CustomUser, LoanOfficerProfile, Menu, Notification as LegacyNotification, Role, RoleMenu
from billing.models import (
    BillingSettings,
    BillingWebhookEvent,
    Customer,
    Invoice,
    PaymentSession,
    PricingPlan,
    PricingPlanProduct,
    Subscription,
    WorkspacePlanAssignment,
)
from companies.models import CompanyProfile
from documents.models import DocumentCategory, DocumentType, ProcessingTask, UploadedDocument
from notifications.models import Notification, NotificationEvent, NotificationTemplate
from products.models import (
    Product,
    ProductRecord,
    UserProductPreference,
    UserProductRoleAssignment,
    UserWorkspacePreference,
    WorkspaceProduct,
)
from products.modules.loan.models import LoanApplication
from products.modules.nexus.models import NexusWorkflow
from workspaces.models import Workspace, WorkspaceMembership
from workspaces.models import WorkspaceInvite


class BrowserSurfaceTests(TestCase):
    def test_api_auth_login_route_exists(self):
        response = self.client.get("/api-auth/login/")
        self.assertEqual(response.status_code, 200)

    def test_whitenoise_static_configuration_is_enabled(self):
        self.assertIn("whitenoise.middleware.WhiteNoiseMiddleware", settings.MIDDLEWARE)
        self.assertEqual(
            settings.STORAGES["staticfiles"]["BACKEND"],
            "whitenoise.storage.CompressedManifestStaticFilesStorage",
        )

    def test_admin_registry_contains_platform_models_only(self):
        registry = admin.site._registry

        included_models = {
            CustomUser,
            Role,
            Menu,
            RoleMenu,
            CompanyProfile,
            Workspace,
            WorkspaceMembership,
            Product,
            WorkspaceProduct,
            UserProductRoleAssignment,
            UserWorkspacePreference,
            UserProductPreference,
            ProductRecord,
            NotificationEvent,
            NotificationTemplate,
            Notification,
            DocumentCategory,
            DocumentType,
            ProcessingTask,
            UploadedDocument,
            PricingPlan,
            PricingPlanProduct,
            Customer,
            Subscription,
            WorkspacePlanAssignment,
            Invoice,
            PaymentSession,
            BillingWebhookEvent,
            BillingSettings,
            LoanApplication,
            NexusWorkflow,
            WorkspaceInvite,
        }
        excluded_models = {
            Group,
            OutstandingToken,
            BlacklistedToken,
            LoanOfficerProfile,
            LegacyNotification,
            ClientAccount,
        }

        for model in included_models:
            self.assertIn(model, registry)

        for model in excluded_models:
            self.assertNotIn(model, registry)
