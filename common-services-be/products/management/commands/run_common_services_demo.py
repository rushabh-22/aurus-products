import json
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.test import override_settings
from rest_framework.test import APIClient


def _normalize_demo_key(value):
    cleaned = "".join(char.lower() if char.isalnum() else "-" for char in str(value or "").strip())
    cleaned = "-".join(part for part in cleaned.split("-") if part)
    return cleaned[:40]


class CommonServicesDemoRunner:
    def __init__(self, *, stdout, style, demo_key, output_path):
        self.stdout = stdout
        self.style = style
        self.demo_key = demo_key
        self.output_path = Path(output_path)
        self.clients = {"anonymous": APIClient()}
        self.report = {
            "demo_key": demo_key,
            "status": "running",
            "services": [
                "auth",
                "companies",
                "workspaces",
                "billing",
                "products",
                "notifications",
                "documents",
            ],
            "actors": {},
            "artifacts": {},
            "steps": [],
        }

    def write_report(self):
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
        self.output_path.write_text(json.dumps(self.report, indent=2), encoding="utf-8")

    def run(self):
        self._seed_baseline()
        self._bootstrap_admin()
        self._login_admin()
        self._register_company()
        self._login_owner()
        self._capture_owner_workspace_views()
        self._approve_company()
        self._capture_company_and_billing_flow()
        self._capture_auth_and_product_discovery_flow()
        self._capture_workspace_invite_flow()
        self._capture_notification_flow()
        self._capture_product_record_flow()
        self._capture_document_flow()
        self.report["status"] = "completed"

    def _seed_baseline(self):
        call_command("seed_platform_baseline", verbosity=0)
        self.stdout.write(self.style.SUCCESS("Seeded platform baseline data"))

    def _bootstrap_admin(self):
        User = get_user_model()
        email = f"platform.admin+{self.demo_key}@demo.local"
        password = "Admin12345!"
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "username": email,
                "first_name": "Platform",
                "last_name": "Admin",
                "is_staff": True,
            },
        )
        if not created:
            user.username = email
            user.first_name = "Platform"
            user.last_name = "Admin"
            user.is_staff = True
        user.set_password(password)
        user.save()

        self.report["actors"]["admin"] = {
            "email": email,
            "password": password,
        }

    def _login_admin(self):
        payload = self._request(
            service="auth",
            step="login_admin",
            actor="anonymous",
            method="POST",
            path="/api/auth/login/",
            data={
                "identifier": self.report["actors"]["admin"]["email"],
                "password": self.report["actors"]["admin"]["password"],
            },
            expected_status=200,
        )
        self._set_bearer_token("admin", payload["access"])

    def _register_company(self):
        owner_email = f"workspace.owner+{self.demo_key}@demo.local"
        owner_password = "Owner12345!"
        invitee_email = f"workspace.member+{self.demo_key}@demo.local"
        invitee_password = "Member12345!"
        workspace_slug = f"common-services-{self.demo_key}"
        workspace_name = f"Common Services Demo {self.demo_key}"

        self.report["actors"]["owner"] = {
            "email": owner_email,
            "password": owner_password,
        }
        self.report["actors"]["invitee"] = {
            "email": invitee_email,
            "password": invitee_password,
        }

        payload = self._request(
            service="companies",
            step="register_company",
            actor="anonymous",
            method="POST",
            path="/api/companies/registrations/",
            data={
                "email": owner_email,
                "password": owner_password,
                "first_name": "Olivia",
                "last_name": "Owner",
                "workspace_name": workspace_name,
                "workspace_slug": workspace_slug,
                "display_name": workspace_name,
                "legal_name": f"{workspace_name} LLC",
                "tax_id": f"TAX-{self.demo_key.upper()}",
                "registration_country": "US",
                "registration_state": "CA",
                "hq_address": "100 Demo Street, San Francisco, CA",
                "company_type": "demo-enterprise",
                "agreement_accepted": True,
                "training_acknowledged": True,
                "purpose_acknowledged": True,
            },
            expected_status=201,
        )
        self.report["artifacts"]["workspace_id"] = payload["workspace"]["id"]

    def _login_owner(self):
        payload = self._request(
            service="auth",
            step="login_owner",
            actor="anonymous",
            method="POST",
            path="/api/auth/login/",
            data={
                "identifier": self.report["actors"]["owner"]["email"],
                "password": self.report["actors"]["owner"]["password"],
                "workspace_id": self.report["artifacts"]["workspace_id"],
            },
            expected_status=200,
        )
        self._set_bearer_token("owner", payload["access"])

        self._request(
            service="auth",
            step="owner_session_initial",
            actor="owner",
            method="GET",
            path=f"/api/auth/session/?workspace_id={self.report['artifacts']['workspace_id']}",
            expected_status=200,
        )

    def _capture_owner_workspace_views(self):
        workspace_id = self.report["artifacts"]["workspace_id"]
        self._request(
            service="workspaces",
            step="list_workspaces",
            actor="owner",
            method="GET",
            path="/api/workspaces/",
            expected_status=200,
        )
        self._request(
            service="workspaces",
            step="workspace_detail",
            actor="owner",
            method="GET",
            path=f"/api/workspaces/{workspace_id}/",
            expected_status=200,
        )

    def _approve_company(self):
        workspace_id = self.report["artifacts"]["workspace_id"]
        self._request(
            service="companies",
            step="approve_company",
            actor="admin",
            method="POST",
            path=f"/api/companies/{workspace_id}/approval/",
            data={
                "status": "approved",
                "due_diligence_status": "approved",
            },
            expected_status=200,
        )

    def _capture_company_and_billing_flow(self):
        workspace_id = self.report["artifacts"]["workspace_id"]
        company_payload = self._request(
            service="companies",
            step="company_detail_after_approval",
            actor="owner",
            method="GET",
            path=f"/api/companies/{workspace_id}/",
            expected_status=200,
        )
        self.report["artifacts"]["company_status"] = company_payload["status"]

        plans = self._request(
            service="billing",
            step="list_active_plans",
            actor="owner",
            method="GET",
            path="/api/billing/plans/active/",
            expected_status=200,
        )
        selected_plan = next((plan for plan in plans if plan.get("slug") == "growth"), None)
        if selected_plan is None and plans:
            selected_plan = plans[0]
        if selected_plan is None:
            raise CommandError("No active pricing plan is available for the demo.")

        self.report["artifacts"]["plan_id"] = selected_plan["id"]
        self.report["artifacts"]["plan_slug"] = selected_plan["slug"]

        self._request(
            service="billing",
            step="apply_onboarding_plan",
            actor="owner",
            method="POST",
            path="/api/billing/onboarding/apply-plan/",
            data={
                "workspace_id": workspace_id,
                "plan_id": selected_plan["id"],
                "onboarding_type": "organization",
                "company_name": company_payload["display_name"],
                "contact_name": "Olivia Owner",
                "billing_email": self.report["actors"]["owner"]["email"],
            },
            expected_status=200,
        )

        self._request(
            service="billing",
            step="workspace_subscription_detail",
            actor="owner",
            method="GET",
            path=f"/api/billing/workspaces/{workspace_id}/subscription/",
            expected_status=200,
        )

    def _capture_auth_and_product_discovery_flow(self):
        workspace_id = self.report["artifacts"]["workspace_id"]
        discovery_payload = self._request(
            service="products",
            step="discover_products",
            actor="owner",
            method="GET",
            path=f"/api/products/discover/?workspace_id={workspace_id}",
            expected_status=200,
        )
        self.report["artifacts"]["enabled_product_slugs"] = [
            item["product"]["slug"] for item in discovery_payload.get("products", [])
        ]

        self._request(
            service="auth",
            step="switch_context_loan_live",
            actor="owner",
            method="POST",
            path="/api/auth/context/switch/",
            data={
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "access_mode": "live",
                "save_as_default": True,
            },
            expected_status=200,
        )

        menus_payload = self._request(
            service="auth",
            step="get_loan_menus",
            actor="owner",
            method="GET",
            path=f"/api/auth/menus/?workspace_id={workspace_id}&product_slug=loan&access_mode=live",
            expected_status=200,
        )
        preferred_menu = next(
            (item for item in menus_payload["menu_items"] if item.get("code") == "loan-team"),
            None,
        )
        if preferred_menu is None and menus_payload["menu_items"]:
            preferred_menu = menus_payload["menu_items"][0]
        if preferred_menu is None:
            raise CommandError("Loan menu items were not returned for the demo owner.")

        self._request(
            service="auth",
            step="update_default_context_to_nexus_demo",
            actor="owner",
            method="PUT",
            path="/api/auth/preferences/default-context/",
            data={
                "workspace_id": workspace_id,
                "product_slug": "nexus",
                "access_mode": "demo",
            },
            expected_status=200,
        )

        self._request(
            service="auth",
            step="owner_session_after_default_context_update",
            actor="owner",
            method="GET",
            path=f"/api/auth/session/?workspace_id={workspace_id}",
            expected_status=200,
        )

        self._request(
            service="auth",
            step="switch_context_restore_loan_live",
            actor="owner",
            method="POST",
            path="/api/auth/context/switch/",
            data={
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "access_mode": "live",
                "save_as_default": True,
            },
            expected_status=200,
        )

        self._request(
            service="auth",
            step="update_loan_landing_preference",
            actor="owner",
            method="PUT",
            path="/api/auth/preferences/product-landing/",
            data={
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "access_mode": "live",
                "preferred_landing_menu_id": preferred_menu["id"],
            },
            expected_status=200,
        )

        self._request(
            service="auth",
            step="get_preferences",
            actor="owner",
            method="GET",
            path=f"/api/auth/preferences/?workspace_id={workspace_id}",
            expected_status=200,
        )

    def _capture_workspace_invite_flow(self):
        workspace_id = self.report["artifacts"]["workspace_id"]

        self._request(
            service="workspaces",
            step="workspace_member_catalog",
            actor="owner",
            method="GET",
            path=f"/api/workspaces/{workspace_id}/members/catalog/",
            expected_status=200,
        )

        invite_payload = self._request(
            service="workspaces",
            step="create_workspace_invite",
            actor="owner",
            method="POST",
            path=f"/api/workspaces/{workspace_id}/members/",
            data={
                "email": self.report["actors"]["invitee"]["email"],
                "first_name": "Mia",
                "last_name": "Member",
                "membership_type": "member",
                "assignments": [
                    {
                        "product_slug": "loan",
                        "roles": ["loan_applicant"],
                    }
                ],
                "send_invite": True,
            },
            expected_status=201,
        )
        invite_token = invite_payload["invite"]["invite_token"]
        self.report["artifacts"]["invite_token"] = invite_token

        self._request(
            service="workspaces",
            step="workspace_members_after_invite",
            actor="owner",
            method="GET",
            path=f"/api/workspaces/{workspace_id}/members/",
            expected_status=200,
        )

        self._request(
            service="workspaces",
            step="resolve_workspace_invite",
            actor="anonymous",
            method="GET",
            path=f"/api/workspaces/invites/resolve/?ref={invite_token}",
            expected_status=200,
        )

        self._request(
            service="workspaces",
            step="workspace_invite_detail",
            actor="anonymous",
            method="GET",
            path=f"/api/workspaces/invites/{invite_token}/",
            expected_status=200,
        )

        self._request(
            service="workspaces",
            step="accept_workspace_invite",
            actor="anonymous",
            method="POST",
            path=f"/api/workspaces/invites/{invite_token}/accept/",
            data={
                "email": self.report["actors"]["invitee"]["email"],
                "first_name": "Mia",
                "last_name": "Member",
                "password": self.report["actors"]["invitee"]["password"],
            },
            expected_status=200,
        )

        invitee_login = self._request(
            service="auth",
            step="login_invited_member",
            actor="anonymous",
            method="POST",
            path="/api/auth/login/",
            data={
                "identifier": self.report["actors"]["invitee"]["email"],
                "password": self.report["actors"]["invitee"]["password"],
                "workspace_id": workspace_id,
            },
            expected_status=200,
        )
        self._set_bearer_token("invitee", invitee_login["access"])

        self._request(
            service="workspaces",
            step="invitee_list_workspaces",
            actor="invitee",
            method="GET",
            path="/api/workspaces/",
            expected_status=200,
        )

        self._request(
            service="auth",
            step="invitee_session",
            actor="invitee",
            method="GET",
            path=f"/api/auth/session/?workspace_id={workspace_id}",
            expected_status=200,
        )

    def _capture_notification_flow(self):
        workspace_id = self.report["artifacts"]["workspace_id"]
        notification = self._request(
            service="notifications",
            step="emit_notification_event",
            actor="owner",
            method="POST",
            path="/api/notifications/events/emit/",
            data={
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "recipient_email": self.report["actors"]["invitee"]["email"],
                "event_code": "postman_demo_notification",
                "context": {"message": "Welcome to the common services demo."},
            },
            expected_status=201,
        )
        self.report["artifacts"]["notification_id"] = notification["id"]

        notifications = self._request(
            service="notifications",
            step="list_invitee_notifications",
            actor="invitee",
            method="GET",
            path=f"/api/notifications/?workspace_id={workspace_id}&product_slug=loan",
            expected_status=200,
        )
        notification_ids = [item["id"] for item in notifications]
        if not notification_ids:
            raise CommandError("The invited member did not receive the demo notification.")

        self._request(
            service="notifications",
            step="mark_notifications_read",
            actor="invitee",
            method="POST",
            path="/api/notifications/read/",
            data={"ids": notification_ids},
            expected_status=200,
        )

    def _capture_product_record_flow(self):
        workspace_id = self.report["artifacts"]["workspace_id"]

        loan_payload = self._request(
            service="products",
            step="create_loan_application",
            actor="owner",
            method="POST",
            path="/api/products/loan/",
            data={
                "workspace_id": workspace_id,
                "loan_id": f"LN-{self.demo_key.upper()}",
                "amount": "125000.00",
                "status": "new",
                "title": f"Common Services Loan {self.demo_key}",
            },
            expected_status=201,
        )
        self.report["artifacts"]["loan_application_id"] = loan_payload["id"]
        self.report["artifacts"]["loan_product_record_id"] = loan_payload["product_record_id"]

        self._request(
            service="products",
            step="loan_application_detail_before_documents",
            actor="owner",
            method="GET",
            path=f"/api/products/loan/{loan_payload['id']}/",
            expected_status=200,
        )

        nexus_payload = self._request(
            service="products",
            step="create_nexus_workflow",
            actor="owner",
            method="POST",
            path="/api/products/nexus/",
            data={
                "workspace_id": workspace_id,
                "title": f"Nexus Workflow {self.demo_key}",
                "status": "new",
                "data": {"source": "run_common_services_demo"},
            },
            expected_status=201,
        )
        self.report["artifacts"]["nexus_workflow_id"] = nexus_payload["id"]

        self._request(
            service="products",
            step="nexus_workflow_detail",
            actor="owner",
            method="GET",
            path=f"/api/products/nexus/{nexus_payload['id']}/",
            expected_status=200,
        )

    def _capture_document_flow(self):
        workspace_id = self.report["artifacts"]["workspace_id"]
        loan_record_id = self.report["artifacts"]["loan_product_record_id"]

        self._request(
            service="documents",
            step="document_type_catalog",
            actor="owner",
            method="GET",
            path="/api/documents/document-types/",
            expected_status=200,
        )

        self._request(
            service="documents",
            step="analysis_model_catalog",
            actor="owner",
            method="GET",
            path="/api/documents/models/",
            expected_status=200,
        )

        self._request(
            service="documents",
            step="document_source_summary",
            actor="owner",
            method="GET",
            path=f"/api/documents/sources/summary/?workspace_id={workspace_id}&product_slug=loan",
            expected_status=200,
        )

        upload_payload = self._request(
            service="documents",
            step="upload_document",
            actor="owner",
            method="POST",
            path="/api/documents/uploads/",
            data={
                "workspace_id": workspace_id,
                "product_slug": "loan",
                "record_id": loan_record_id,
                "name": "bank-statement-demo.pdf",
                "file_url": "https://example.com/bank-statement-demo.pdf",
                "file_size_bytes": 2048,
                "file_format": "pdf",
                "skip_remote_processing": True,
            },
            expected_status=201,
        )
        self.report["artifacts"]["uploaded_document_id"] = upload_payload["id"]
        self.report["artifacts"]["document_task_id"] = upload_payload["task"]["id"]

        self._request(
            service="documents",
            step="document_task_detail_before_completion",
            actor="owner",
            method="GET",
            path=f"/api/documents/tasks/{upload_payload['task']['id']}/",
            expected_status=200,
        )

        self._request(
            service="documents",
            step="complete_document_task",
            actor="owner",
            method="POST",
            path=f"/api/documents/tasks/{upload_payload['task']['id']}/complete/",
            data={
                "status": "completed",
                "doc_type": "Bank Statement",
                "extracted_data": {
                    "balance": "12000",
                    "monthly_income": "8500",
                    "source": "run_common_services_demo",
                },
            },
            expected_status=200,
        )

        self._request(
            service="documents",
            step="list_uploaded_documents",
            actor="owner",
            method="GET",
            path=(
                f"/api/documents/uploads/?workspace_id={workspace_id}"
                f"&product_slug=loan&record_id={loan_record_id}"
            ),
            expected_status=200,
        )

        self._request(
            service="products",
            step="loan_application_detail_after_documents",
            actor="owner",
            method="GET",
            path=f"/api/products/loan/{self.report['artifacts']['loan_application_id']}/",
            expected_status=200,
        )

    def _set_bearer_token(self, actor, access_token):
        client = self.clients.setdefault(actor, APIClient())
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")

    def _request(self, *, service, step, actor, method, path, data=None, expected_status=200):
        client = self.clients.setdefault(actor, APIClient())
        request_fn = getattr(client, method.lower())
        if method.upper() == "GET":
            response = request_fn(path, data=data or None, format="json")
        else:
            response = request_fn(path, data=data or {}, format="json")

        body = self._decode_response(response)
        self.report["steps"].append(
            {
                "service": service,
                "step": step,
                "actor": actor,
                "method": method.upper(),
                "path": path,
                "request_body": data,
                "status_code": response.status_code,
                "response_body": body,
            }
        )

        self.stdout.write(f"{service}:{step} -> {response.status_code}")
        if not self._status_matches(response.status_code, expected_status):
            raise CommandError(
                f"{service}:{step} expected {expected_status} but received {response.status_code}. "
                f"Response: {json.dumps(body, ensure_ascii=True)}"
            )
        return body

    @staticmethod
    def _status_matches(actual_status, expected_status):
        if isinstance(expected_status, (tuple, list, set)):
            return actual_status in expected_status
        return actual_status == expected_status

    @staticmethod
    def _decode_response(response):
        try:
            return response.json()
        except Exception:
            return response.content.decode("utf-8", errors="replace")


class Command(BaseCommand):
    help = "Run a code and API demo of the platform common services and write a JSON walkthrough report."

    def add_arguments(self, parser):
        parser.add_argument(
            "--demo-key",
            default="",
            help="Optional stable suffix for demo users and workspace names.",
        )
        parser.add_argument(
            "--output",
            default="",
            help="Optional JSON output path for the generated demo report.",
        )

    def handle(self, *args, **options):
        demo_key = _normalize_demo_key(options.get("demo_key")) or uuid4().hex[:8]
        output_path = options.get("output") or (
            Path(settings.BASE_DIR) / "logs" / f"common-services-demo-{demo_key}.json"
        )
        runner = CommonServicesDemoRunner(
            stdout=self.stdout,
            style=self.style,
            demo_key=demo_key,
            output_path=output_path,
        )

        allowed_hosts = list(getattr(settings, "ALLOWED_HOSTS", []))
        if "testserver" not in allowed_hosts:
            allowed_hosts.append("testserver")

        try:
            with override_settings(
                FASTAPI_SERVICE_URL="",
                ALLOWED_HOSTS=allowed_hosts,
            ):
                runner.run()
        except Exception:
            runner.report["status"] = "failed"
            runner.write_report()
            raise

        runner.write_report()
        self.stdout.write(self.style.SUCCESS(f"Common services demo completed for key '{demo_key}'"))
        self.stdout.write(f"Report written to: {Path(output_path)}")
