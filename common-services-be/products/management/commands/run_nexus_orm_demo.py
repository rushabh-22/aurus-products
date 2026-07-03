from django.core.management.base import BaseCommand

from products.modules.nexus.orm_demo import run_demo


class Command(BaseCommand):
    help = "Create and validate a Nexus supply-chain ORM demo scenario."

    def add_arguments(self, parser):
        parser.add_argument(
            "--include-perfect-match",
            action="store_true",
            help="Also create a second control case with no mismatches.",
        )
        parser.add_argument(
            "--workspace-slug",
            default="nexus-orm-demo",
            help="Workspace slug used for the demo data.",
        )
        parser.add_argument(
            "--workspace-name",
            default="Nexus ORM Demo Workspace",
            help="Workspace name used for the demo data.",
        )
        parser.add_argument(
            "--user-email",
            default="nexus.orm.demo@demo.local",
            help="Demo user email used for created_by and workspace ownership.",
        )

    def handle(self, *args, **options):
        run_demo(
            include_perfect_match=options["include_perfect_match"],
            workspace_slug=options["workspace_slug"],
            workspace_name=options["workspace_name"],
            user_email=options["user_email"],
            out=self.stdout.write,
        )
