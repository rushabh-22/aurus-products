import json
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.management import call_command
from django.test import TestCase, override_settings


@override_settings(
    FASTAPI_SERVICE_URL="",
    ALLOWED_HOSTS=["localhost", "127.0.0.1", "backend"],
)
class CommonServicesDemoCommandTests(TestCase):
    def test_demo_command_writes_complete_report(self):
        with TemporaryDirectory() as tmpdir:
            output_path = Path(tmpdir) / "common-services-demo.json"
            stdout = StringIO()

            call_command(
                "run_common_services_demo",
                demo_key="testdemo",
                output=str(output_path),
                stdout=stdout,
            )

            self.assertTrue(output_path.exists())
            payload = json.loads(output_path.read_text(encoding="utf-8"))

            self.assertEqual(payload["status"], "completed")
            self.assertEqual(payload["demo_key"], "testdemo")
            self.assertIn("workspace_id", payload["artifacts"])
            self.assertIn("loan_application_id", payload["artifacts"])
            self.assertIn("nexus_workflow_id", payload["artifacts"])
            self.assertIn("document_task_id", payload["artifacts"])
            self.assertGreater(len(payload["steps"]), 20)

            step_names = {step["step"] for step in payload["steps"]}
            self.assertIn("register_company", step_names)
            self.assertIn("apply_onboarding_plan", step_names)
            self.assertIn("accept_workspace_invite", step_names)
            self.assertIn("complete_document_task", step_names)
