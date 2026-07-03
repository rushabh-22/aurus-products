import json
import os
from decimal import Decimal

from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError
from django.contrib.auth import get_user_model

from pricing.models import PricingCatalog, PricingPlan


class Command(BaseCommand):
    help = "Create default pricing plans for local/dev and initial deployments."

    def add_arguments(self, parser):
        parser.add_argument(
            "--count",
            type=int,
            help="Number of default plans to create when plan JSON is not provided."
        )
        parser.add_argument(
            "--json",
            help="JSON string to override default plans payload."
        )
        parser.add_argument(
            "--force",
            action="store_true",
            help="Update existing plan fields when a matching name is found."
        )

    @staticmethod
    def _as_bool(value: str, fallback: bool) -> bool:
        if value is None:
            return fallback
        return value.strip().lower() in {"1", "true", "yes", "on"}

    @staticmethod
    def _to_decimal(value):
        try:
            return Decimal(str(value))
        except Exception as exc:
            raise ImproperlyConfigured(f"Invalid price value: {value}") from exc

    @staticmethod
    def _normalize_boolean(value):
        return bool(value)

    @staticmethod
    def _default_plans():
        return [
            {
                "name": "Starter",
                "description": "Starter plan for individuals getting started.",
                "plan_type": "basic",
                "billing_cycle": "monthly",
                "base_price": "29.00",
                "setup_fee": "0.00",
                "monthly_discount_percent": "0.00",
                "yearly_discount_percent": "0.00",
                "max_loan_applications": 500,
                "max_users": 5,
                "max_storage_gb": 2,
                "api_calls_per_month": 5000,
                "api_access": True,
                "advanced_analytics": False,
                "priority_support": False,
                "white_label": False,
                "custom_integrations": False,
                "plan_features": [
                    {"key": "max_users", "type": "count", "value": 5},
                    {"key": "max_loan_applications", "label": "Credits / Month", "type": "count", "value": 500},
                    {"key": "max_storage_gb", "type": "count", "value": 2},
                    {"key": "api_calls_per_month", "type": "count", "value": 5000},
                    {"key": "support", "type": "text", "value": "Email support"},
                ],
                "is_active": True,
                "is_featured": False,
            },
            {
                "name": "Growth",
                "description": "Growth plan for small teams and businesses.",
                "plan_type": "standard",
                "billing_cycle": "monthly",
                "base_price": "49.00",
                "setup_fee": "0.00",
                "monthly_discount_percent": "0.00",
                "yearly_discount_percent": "0.00",
                "max_loan_applications": 1500,
                "max_users": 10,
                "max_storage_gb": 5,
                "api_calls_per_month": 10000,
                "api_access": True,
                "advanced_analytics": True,
                "priority_support": False,
                "white_label": False,
                "custom_integrations": False,
                "plan_features": [
                    {"key": "max_users", "type": "count", "value": 10},
                    {"key": "max_loan_applications", "label": "Credits / Month", "type": "count", "value": 1500},
                    {"key": "max_storage_gb", "type": "count", "value": 5},
                    {"key": "api_calls_per_month", "type": "count", "value": 10000},
                    {"key": "support", "type": "text", "value": "Standard support"},
                ],
                "is_active": True,
                "is_featured": True,
            },
            {
                "name": "Enterprise",
                "description": "Enterprise plan with full feature access.",
                "plan_type": "enterprise",
                "billing_cycle": "monthly",
                "base_price": "199.00",
                "setup_fee": "0.00",
                "monthly_discount_percent": "0.00",
                "yearly_discount_percent": "0.00",
                "max_loan_applications": 3500,
                "max_users": 20,
                "max_storage_gb": 10,
                "api_calls_per_month": 12000,
                "api_access": True,
                "advanced_analytics": True,
                "priority_support": True,
                "white_label": True,
                "custom_integrations": True,
                "plan_features": [
                    {"key": "max_users", "type": "count", "value": 20},
                    {"key": "max_loan_applications", "label": "Credits / Month", "type": "count", "value": 3500},
                    {"key": "max_storage_gb", "type": "count", "value": 10},
                    {"key": "api_calls_per_month", "type": "count", "value": 12000},
                    {"key": "support", "type": "text", "value": "Dedicated account manager"},
                ],
                "is_active": True,
                "is_featured": False,
            },
        ]

    def _load_payload(self, options):
        raw_json = options.get("json") or os.getenv("DEFAULT_PRICING_PLAN_JSON", "").strip()

        if raw_json:
            try:
                payload = json.loads(raw_json)
            except json.JSONDecodeError as exc:
                raise CommandError("DEFAULT_PRICING_PLAN_JSON must be valid JSON.") from exc

            if not isinstance(payload, list):
                raise CommandError("DEFAULT_PRICING_PLAN_JSON must be an array of plan objects.")
            return payload

        count = options.get("count")
        if count is None:
            count = int(os.getenv("DEFAULT_PRICING_PLAN_COUNT", "3"))

        payload = self._default_plans()
        if count <= 0:
            return []
        return payload[:count]

    @staticmethod
    def _validate_payload(payload):
        required = {"name", "plan_type", "billing_cycle", "base_price"}
        for index, plan in enumerate(payload, start=1):
            if not isinstance(plan, dict):
                raise CommandError(f"Plan payload item #{index} must be an object.")
            missing = required - plan.keys()
            if missing:
                raise CommandError(f"Plan payload item #{index} is missing: {', '.join(sorted(missing))}")
            if plan["name"] in ["" , None]:
                raise CommandError(f"Plan payload item #{index} has invalid name.")
            if not isinstance(plan["name"], str):
                raise CommandError(f"Plan payload item #{index} name must be a string.")

    def _build_defaults(self, plan_data):
        return {
            "description": plan_data.get("description", ""),
            "plan_type": plan_data["plan_type"],
            "billing_cycle": plan_data.get("billing_cycle", "monthly"),
            "base_price": self._to_decimal(plan_data["base_price"]),
            "setup_fee": self._to_decimal(plan_data.get("setup_fee", "0.00")),
            "monthly_discount_percent": self._to_decimal(plan_data.get("monthly_discount_percent", "0.00")),
            "yearly_discount_percent": self._to_decimal(plan_data.get("yearly_discount_percent", "0.00")),
            "max_loan_applications": int(plan_data.get("max_loan_applications", 0)),
            "max_users": int(plan_data.get("max_users", 0)),
            "max_storage_gb": int(plan_data.get("max_storage_gb", 0)),
            "api_calls_per_month": int(plan_data.get("api_calls_per_month", 0)),
            "api_access": self._normalize_boolean(plan_data.get("api_access", False)),
            "advanced_analytics": self._normalize_boolean(plan_data.get("advanced_analytics", False)),
            "priority_support": self._normalize_boolean(plan_data.get("priority_support", False)),
            "white_label": self._normalize_boolean(plan_data.get("white_label", False)),
            "custom_integrations": self._normalize_boolean(plan_data.get("custom_integrations", False)),
            "plan_features": plan_data.get("plan_features", []),
            "is_active": self._normalize_boolean(plan_data.get("is_active", True)),
            "is_featured": self._normalize_boolean(plan_data.get("is_featured", False)),
        }

    @staticmethod
    def _get_seed_creator():
        User = get_user_model()
        return User.objects.filter(roles__name='dokrunch_admin').order_by('-is_superuser', 'id').first()

    def handle(self, *args, **options):
        should_seed = self._as_bool(os.getenv("SEED_DEFAULT_PRICING_PLANS"), True)
        if not should_seed:
            self.stdout.write(self.style.WARNING("Skipping default pricing plan seed (SEED_DEFAULT_PRICING_PLANS=false)."))
            return

        payload = self._load_payload(options)
        self._validate_payload(payload)

        if not payload:
            self.stdout.write(self.style.WARNING("No pricing plans to seed."))
            return

        force = bool(options.get("force"))
        seed_creator = self._get_seed_creator()
        if seed_creator is None:
            self.stdout.write(
                self.style.WARNING("No dokrunch_admin user found; created_by will be null for seeded plans.")
            )

        default_catalog = PricingCatalog.objects.filter(is_default=True).first()
        if default_catalog is None:
            default_catalog = PricingCatalog.objects.create(
                name="Default Pricing",
                description="System default pricing catalog.",
                is_default=True,
                is_active=True,
                created_by=seed_creator,
            )
            self.stdout.write(self.style.SUCCESS("Created default pricing catalog."))

        created_count = 0
        skipped_count = 0
        updated_count = 0

        for index, plan_data in enumerate(payload, start=1):
            defaults = self._build_defaults(plan_data)
            name = plan_data["name"]
            defaults["catalog"] = default_catalog
            defaults["display_order"] = index

            plan = PricingPlan.objects.filter(name=name, catalog=default_catalog).first()
            if plan is None:
                plan = PricingPlan.objects.filter(name=name, catalog__isnull=True).first()
            if plan is None:
                PricingPlan.objects.create(name=name, created_by=seed_creator, **defaults)
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f"Created default plan: {name}"))
                continue

            if not force:
                skipped_count += 1
                self.stdout.write(self.style.WARNING(f"Plan already exists: {name}"))
                continue

            changed = False
            for field, value in defaults.items():
                if getattr(plan, field) != value:
                    setattr(plan, field, value)
                    changed = True
            if plan.created_by_id is None and seed_creator is not None:
                plan.created_by = seed_creator
                changed = True
            if changed:
                update_fields = list(defaults.keys())
                if seed_creator is not None:
                    update_fields.append("created_by")
                plan.save(update_fields=update_fields)
                updated_count += 1
                self.stdout.write(self.style.SUCCESS(f"Updated default plan: {name}"))
            else:
                skipped_count += 1
                self.stdout.write(self.style.WARNING(f"Plan already up-to-date: {name}"))

        self.stdout.write(
            self.style.SUCCESS(
                f"Pricing plan seed completed: created={created_count}, updated={updated_count}, skipped={skipped_count}"
            )
        )
