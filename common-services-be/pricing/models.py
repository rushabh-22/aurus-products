from copy import deepcopy
from decimal import Decimal, InvalidOperation
import json
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models, transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.text import slugify


FEATURE_TYPES = [
    ("count", "Count"),
    ("text", "Text"),
    ("boolean", "Boolean"),
]

BOUND_FEATURE_DEFINITIONS = (
    {"key": "max_users", "label": "Users", "value_type": "count", "field": "max_users"},
    {
        "key": "max_loan_applications",
        "label": "Credits / Month",
        "value_type": "count",
        "field": "max_loan_applications",
    },
    {
        "key": "max_storage_gb",
        "label": "Storage (GB)",
        "value_type": "count",
        "field": "max_storage_gb",
    },
    {
        "key": "api_calls_per_month",
        "label": "API Calls / Month",
        "value_type": "count",
        "field": "api_calls_per_month",
    },
    {"key": "api_access", "label": "API Access", "value_type": "boolean", "field": "api_access"},
    {
        "key": "advanced_analytics",
        "label": "Advanced Analytics",
        "value_type": "boolean",
        "field": "advanced_analytics",
    },
    {
        "key": "priority_support",
        "label": "Priority Support",
        "value_type": "boolean",
        "field": "priority_support",
    },
    {"key": "white_label", "label": "White Label", "value_type": "boolean", "field": "white_label"},
    {
        "key": "custom_integrations",
        "label": "Custom Integrations",
        "value_type": "boolean",
        "field": "custom_integrations",
    },
)

BOUND_FEATURE_FIELD_BY_KEY = {
    definition["key"]: definition["field"] for definition in BOUND_FEATURE_DEFINITIONS
}
BOUND_FEATURE_BY_FIELD = {
    definition["field"]: definition for definition in BOUND_FEATURE_DEFINITIONS
}
LEGACY_FEATURE_BINDINGS = {
    "users": "max_users",
    "max_users": "max_users",
    "user_limit": "max_users",
    "max_loan_applications": "max_loan_applications",
    "loan_applications": "max_loan_applications",
    "documents_per_month": "max_loan_applications",
    "document_limit": "max_loan_applications",
    "max_storage_gb": "max_storage_gb",
    "storage_gb": "max_storage_gb",
    "storage": "max_storage_gb",
    "api_calls_per_month": "api_calls_per_month",
    "api_calls": "api_calls_per_month",
    "monthly_api_calls": "api_calls_per_month",
    "api_call_limit": "api_calls_per_month",
    "api_access": "api_access",
    "advanced_analytics": "advanced_analytics",
    "priority_support": "priority_support",
    "white_label": "white_label",
    "custom_integrations": "custom_integrations",
}


def _normalize_feature_key(value):
    text = slugify(str(value or "")).replace("-", "_")
    return text[:80]


def _label_from_key(value):
    return str(value or "").replace("_", " ").strip().title()


def _parse_decimal(value, field_label):
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValidationError(f"{field_label} must be a valid decimal value.") from exc


def _parse_boolean(value, field_label):
    if isinstance(value, bool):
        return value
    if value in (None, ""):
        return False
    if isinstance(value, (int, float)):
        return bool(value)
    lowered = str(value).strip().lower()
    truthy = {"1", "true", "yes", "y", "on", "included"}
    falsy = {"0", "false", "no", "n", "off", "not included"}
    if lowered in truthy:
        return True
    if lowered in falsy:
        return False
    raise ValidationError(f"{field_label} must be true/false.")


def _normalize_feature_value(value_type, raw_value, field_label):
    if value_type == "count":
        if raw_value in (None, ""):
            return 0
        try:
            value = int(raw_value)
        except (TypeError, ValueError) as exc:
            raise ValidationError(f"{field_label} must be a whole number.") from exc
        if value < 0:
            raise ValidationError(f"{field_label} cannot be negative.")
        return value

    if value_type == "boolean":
        return _parse_boolean(raw_value, field_label)

    return str(raw_value or "").strip()


def normalize_plan_feature_entries(raw_features):
    if raw_features in (None, ""):
        return []

    if isinstance(raw_features, str):
        entries = []
        for row in raw_features.splitlines():
            text = row.strip()
            if not text or ":" not in text:
                continue
            key, value = text.split(":", 1)
            entries.append({"key": key.strip(), "value": value.strip()})
    elif isinstance(raw_features, list):
        entries = raw_features
    else:
        return []

    normalized_entries = []
    seen_keys = set()
    for entry in entries:
        if isinstance(entry, str):
            if ":" not in entry:
                continue
            key, value = entry.split(":", 1)
            entry = {"key": key.strip(), "value": value.strip()}

        if not isinstance(entry, dict):
            continue

        raw_key = entry.get("key") or entry.get("label")
        key = _normalize_feature_key(raw_key)
        if not key or key in seen_keys:
            continue

        label = str(entry.get("label") or _label_from_key(raw_key)).strip()
        value_type = entry.get("type")
        raw_value = entry.get("value")

        if value_type not in dict(FEATURE_TYPES):
            if isinstance(raw_value, bool):
                value_type = "boolean"
            elif isinstance(raw_value, int) and not isinstance(raw_value, bool):
                value_type = "count"
            elif isinstance(raw_value, str):
                lowered = raw_value.strip().lower()
                if lowered in {"true", "false", "yes", "no", "1", "0"}:
                    value_type = "boolean"
                else:
                    try:
                        parsed_int = int(raw_value)
                        raw_value = parsed_int
                        value_type = "count"
                    except (TypeError, ValueError):
                        value_type = "text"
            else:
                value_type = "text"

        normalized_entries.append(
            {
                "key": key,
                "label": label,
                "type": value_type,
                "value": _normalize_feature_value(value_type, raw_value, label or key),
            }
        )
        seen_keys.add(key)

    return normalized_entries


class PricingCatalog(models.Model):
    """Groups plan tiers into a schedulable pricing catalog."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, unique=True)
    description = models.TextField(blank=True)
    manage_plan_header_title = models.CharField(
        max_length=160,
        default="Manage your subscription",
        help_text="Frontend title shown when this catalog is active.",
    )
    manage_plan_header_subtitle = models.TextField(
        blank=True,
        default="Choose the plan that fits your team and usage.",
        help_text="Frontend subtitle shown when this catalog is active.",
    )
    is_default = models.BooleanField(
        default=False,
        help_text="Fallback catalog used whenever no scheduled catalog is active.",
    )
    is_active = models.BooleanField(default=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    priority = models.PositiveIntegerField(
        default=0,
        help_text="Higher priority wins if multiple scheduled catalogs overlap.",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_pricing_catalogs",
    )

    class Meta:
        ordering = ["-is_default", "-priority", "name"]
        verbose_name = "Pricing Catalog"
        verbose_name_plural = "Pricing Catalogs"

    def __str__(self):
        return self.name

    def clean(self):
        super().clean()
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValidationError({"end_date": "End date must be on or after start date."})

        if self.is_default:
            duplicate = PricingCatalog.objects.filter(is_default=True).exclude(pk=self.pk)
            if duplicate.exists():
                raise ValidationError({"is_default": "Only one default catalog is allowed."})

    @staticmethod
    def empty_matrix_config():
        return {
            "tiers": [
                {
                    "id": "",
                    "client_id": "tier_1",
                    "name": "",
                    "description": "",
                    "plan_type": "basic",
                    "billing_cycle": "monthly",
                    "base_price": "0.00",
                    "setup_fee": "0.00",
                    "monthly_discount_percent": "0.00",
                    "yearly_discount_percent": "0.00",
                    "is_active": True,
                    "is_featured": False,
                    "display_order": 1,
                }
            ],
            "features": [],
        }

    @staticmethod
    def clone_matrix_config(matrix_config):
        cloned = deepcopy(matrix_config or {})
        tiers = cloned.get("tiers", [])
        features = cloned.get("features", [])
        if not tiers:
            return PricingCatalog.empty_matrix_config()

        tier_id_map = {}
        normalized_tiers = []
        for position, tier in enumerate(tiers, start=1):
            existing_tier_id = str(tier.get("id") or "").strip()
            existing_client_id = str(tier.get("client_id") or existing_tier_id or f"tier_{position}").strip()
            new_client_id = f"tier_{position}"
            tier_id_map[existing_client_id] = new_client_id
            if existing_tier_id:
                tier_id_map[existing_tier_id] = new_client_id

            normalized_tier = deepcopy(tier)
            normalized_tier["id"] = ""
            normalized_tier["client_id"] = new_client_id
            normalized_tier["display_order"] = position
            normalized_tiers.append(normalized_tier)

        normalized_features = []
        for position, feature in enumerate(features, start=1):
            normalized_feature = deepcopy(feature)
            normalized_feature["id"] = ""
            normalized_feature["client_id"] = f"feature_{position}"
            normalized_feature["display_order"] = position

            feature_values = normalized_feature.get("values", {})
            if not isinstance(feature_values, dict):
                feature_values = {}

            value_type = normalized_feature.get("value_type", "text")
            default_value = False if value_type == "boolean" else 0 if value_type == "count" else ""
            normalized_values = {}

            for old_key, cell in feature_values.items():
                mapped_key = tier_id_map.get(str(old_key), str(old_key))
                if isinstance(cell, dict):
                    normalized_values[mapped_key] = {
                        "value": cell.get("value", default_value),
                        "is_visible": bool(cell.get("is_visible", True)),
                    }
                else:
                    normalized_values[mapped_key] = {
                        "value": cell,
                        "is_visible": True,
                    }

            for tier in normalized_tiers:
                normalized_values.setdefault(
                    tier["client_id"],
                    {"value": default_value, "is_visible": True},
                )

            normalized_feature["values"] = normalized_values
            normalized_features.append(normalized_feature)

        return {"tiers": normalized_tiers, "features": normalized_features}

    @classmethod
    def build_seed_matrix_config(cls, source_catalog=None):
        if source_catalog is None:
            source_catalog = cls.objects.filter(is_default=True).order_by("-updated_at").first()

        if source_catalog is None:
            return cls.empty_matrix_config()

        return cls.clone_matrix_config(source_catalog.export_matrix_config())

    def is_live(self, at=None):
        if not self.is_active:
            return False

        if at is None:
            current_date = timezone.now().date()
        elif hasattr(at, "date"):
            current_date = at.date()
        else:
            current_date = at

        if self.start_date and current_date < self.start_date:
            return False
        if self.end_date and current_date > self.end_date:
            return False
        return True

    @classmethod
    def get_active_catalog(cls, at=None):
        if at is None:
            current_date = timezone.now().date()
        elif hasattr(at, "date"):
            current_date = at.date()
        else:
            current_date = at

        scheduled_catalog = (
            cls.objects.filter(is_active=True, is_default=False)
            .filter(Q(start_date__isnull=True) | Q(start_date__lte=current_date))
            .filter(Q(end_date__isnull=True) | Q(end_date__gte=current_date))
            .order_by("-priority", "start_date", "name")
            .first()
        )
        if scheduled_catalog is not None:
            return scheduled_catalog

        default_catalog = cls.objects.filter(is_active=True, is_default=True).order_by("-updated_at").first()
        if default_catalog is not None:
            return default_catalog

        return cls.objects.filter(is_active=True).order_by("-priority", "name").first()

    @staticmethod
    def validate_matrix_config(matrix_config):
        if not isinstance(matrix_config, dict):
            raise ValidationError("Matrix configuration must be an object.")

        tiers = matrix_config.get("tiers", [])
        features = matrix_config.get("features", [])
        if not isinstance(tiers, list):
            raise ValidationError("Matrix tiers must be a list.")
        if not isinstance(features, list):
            raise ValidationError("Matrix features must be a list.")
        if not tiers:
            raise ValidationError("Add at least one pricing tier.")

        seen_tier_names = set()
        tier_client_ids = []
        for index, tier in enumerate(tiers, start=1):
            if not isinstance(tier, dict):
                raise ValidationError(f"Tier #{index} must be an object.")

            name = str(tier.get("name", "")).strip()
            if not name:
                raise ValidationError(f"Tier #{index} name is required.")

            normalized_name = name.lower()
            if normalized_name in seen_tier_names:
                raise ValidationError(f'Duplicate tier name: "{name}".')
            seen_tier_names.add(normalized_name)

            client_id = str(tier.get("client_id") or tier.get("id") or f"tier_{index}").strip()
            if not client_id:
                raise ValidationError(f"Tier #{index} client identifier is required.")
            tier_client_ids.append(client_id)

            plan_type = tier.get("plan_type", "basic")
            if plan_type not in dict(PricingPlan.PLAN_TYPES):
                raise ValidationError(f'Tier "{name}" has invalid plan type.')

            billing_cycle = tier.get("billing_cycle", "monthly")
            if billing_cycle not in dict(PricingPlan.BILLING_CYCLES):
                raise ValidationError(f'Tier "{name}" has invalid billing cycle.')

            base_price = _parse_decimal(tier.get("base_price", "0.00"), f'{name} base price')
            if base_price < Decimal("0.00"):
                raise ValidationError(f'{name} base price cannot be negative.')

            setup_fee = _parse_decimal(tier.get("setup_fee", "0.00"), f'{name} setup fee')
            if setup_fee < Decimal("0.00"):
                raise ValidationError(f'{name} setup fee cannot be negative.')

            for discount_field in ("monthly_discount_percent", "yearly_discount_percent"):
                discount = _parse_decimal(
                    tier.get(discount_field, "0.00"),
                    f'{name} {discount_field.replace("_", " ")}',
                )
                if discount < Decimal("0.00") or discount > Decimal("100.00"):
                    raise ValidationError(f'{name} {discount_field.replace("_", " ")} must be between 0 and 100.')

        seen_feature_keys = set()
        for index, feature in enumerate(features, start=1):
            if not isinstance(feature, dict):
                raise ValidationError(f"Feature row #{index} must be an object.")

            key = _normalize_feature_key(feature.get("key") or feature.get("label"))
            if not key:
                raise ValidationError(f"Feature row #{index} key is required.")
            if key in seen_feature_keys:
                raise ValidationError(f'Duplicate feature key: "{key}".')
            seen_feature_keys.add(key)

            value_type = feature.get("value_type", "text")
            if value_type not in dict(FEATURE_TYPES):
                raise ValidationError(f'Feature "{key}" has an invalid value type.')

            values = feature.get("values", {})
            if values is None:
                values = {}
            if not isinstance(values, dict):
                raise ValidationError(f'Feature "{key}" values must be an object.')

            for tier_client_id in tier_client_ids:
                cell = values.get(tier_client_id, {})
                if not isinstance(cell, dict):
                    cell = {"value": cell}
                _normalize_feature_value(value_type, cell.get("value"), key)

        return matrix_config

    def export_matrix_config(self):
        plans = list(self.plans.order_by("display_order", "base_price", "name"))
        if not plans:
            return self.empty_matrix_config()

        tiers = []
        for position, plan in enumerate(plans, start=1):
            tiers.append(
                {
                    "id": str(plan.id),
                    "client_id": str(plan.id),
                    "name": plan.name,
                    "description": plan.description,
                    "plan_type": plan.plan_type,
                    "billing_cycle": plan.billing_cycle,
                    "base_price": str(plan.base_price),
                    "setup_fee": str(plan.setup_fee),
                    "monthly_discount_percent": str(plan.monthly_discount_percent),
                    "yearly_discount_percent": str(plan.yearly_discount_percent),
                    "is_active": plan.is_active,
                    "is_featured": plan.is_featured,
                    "display_order": plan.display_order or position,
                }
            )

        features = []
        persisted_features = list(self.features.order_by("display_order", "label", "key"))
        persisted_values = {
            (str(value.feature_id), str(value.plan_id)): value
            for value in PricingPlanFeature.objects.filter(plan__catalog=self)
            .select_related("feature", "plan")
            .order_by("feature__display_order", "plan__display_order")
        }

        feature_rows_by_key = {}
        for position, feature in enumerate(persisted_features, start=1):
            row = {
                "id": str(feature.id),
                "client_id": str(feature.id),
                "key": feature.key,
                "label": feature.label,
                "value_type": feature.value_type,
                "show_on_pricing_table": feature.show_on_pricing_table,
                "display_order": feature.display_order or position,
                "values": {},
            }
            for plan in plans:
                cell = persisted_values.get((str(feature.id), str(plan.id)))
                row["values"][str(plan.id)] = {
                    "value": cell.value if cell is not None else (
                        False if feature.value_type == "boolean" else 0 if feature.value_type == "count" else ""
                    ),
                    "is_visible": True if cell is None else cell.is_visible,
                }
            feature_rows_by_key[feature.key] = row

        next_display_order = max((row["display_order"] for row in feature_rows_by_key.values()), default=0)
        for definition in BOUND_FEATURE_DEFINITIONS:
            key = definition["key"]
            if key not in feature_rows_by_key:
                next_display_order += 1
                feature_rows_by_key[key] = {
                    "id": "",
                    "client_id": f"feature_{key}",
                    "key": key,
                    "label": definition["label"],
                    "value_type": definition["value_type"],
                    "show_on_pricing_table": True,
                    "display_order": next_display_order,
                    "values": {},
                }

            for plan in plans:
                values = feature_rows_by_key[key]["values"]
                if str(plan.id) in values:
                    continue
                values[str(plan.id)] = {
                    "value": getattr(plan, definition["field"]),
                    "is_visible": True,
                }

        legacy_next_order = max((row["display_order"] for row in feature_rows_by_key.values()), default=0)
        for plan in plans:
            for legacy_feature in normalize_plan_feature_entries(plan.plan_features):
                key = legacy_feature["key"]
                if key not in feature_rows_by_key:
                    legacy_next_order += 1
                    feature_rows_by_key[key] = {
                        "id": "",
                        "client_id": f"feature_{key}",
                        "key": key,
                        "label": legacy_feature["label"],
                        "value_type": legacy_feature["type"],
                        "show_on_pricing_table": True,
                        "display_order": legacy_next_order,
                        "values": {},
                    }
                feature_rows_by_key[key]["values"][str(plan.id)] = {
                    "value": legacy_feature["value"],
                    "is_visible": True,
                }

        features.extend(
            sorted(feature_rows_by_key.values(), key=lambda item: (item["display_order"], item["label"], item["key"]))
        )
        return {"tiers": tiers, "features": features}

    def sync_matrix_config(self, matrix_config, created_by=None):
        validated_config = self.validate_matrix_config(matrix_config)
        tiers = validated_config.get("tiers", [])
        features = validated_config.get("features", [])

        with transaction.atomic():
            existing_plans = {str(plan.id): plan for plan in self.plans.all()}
            plan_by_client_id = {}

            for position, tier_data in enumerate(tiers, start=1):
                plan_id = str(tier_data.get("id") or "").strip()
                plan = existing_plans.pop(plan_id, None) if plan_id else None
                if plan is None:
                    plan = PricingPlan(catalog=self, created_by=created_by)

                plan.catalog = self
                plan.display_order = position
                plan.name = str(tier_data.get("name", "")).strip()
                plan.description = str(tier_data.get("description", "")).strip()
                plan.plan_type = tier_data.get("plan_type", "basic")
                plan.billing_cycle = tier_data.get("billing_cycle", "monthly")
                plan.base_price = _parse_decimal(tier_data.get("base_price", "0.00"), f"{plan.name} base price")
                plan.setup_fee = _parse_decimal(tier_data.get("setup_fee", "0.00"), f"{plan.name} setup fee")
                plan.monthly_discount_percent = _parse_decimal(
                    tier_data.get("monthly_discount_percent", "0.00"),
                    f"{plan.name} monthly discount",
                )
                plan.yearly_discount_percent = _parse_decimal(
                    tier_data.get("yearly_discount_percent", "0.00"),
                    f"{plan.name} yearly discount",
                )
                plan.is_active = bool(tier_data.get("is_active", True))
                plan.is_featured = bool(tier_data.get("is_featured", False))
                if not plan.created_by_id and created_by is not None:
                    plan.created_by = created_by
                # Matrix sync can create plans without an explicit operator; `created_by`
                # is optional at the model level, so exclude it from clean-time form validation.
                plan.full_clean(exclude=["plan_features", "created_by"])
                plan.save()

                client_id = str(tier_data.get("client_id") or plan.id)
                plan_by_client_id[client_id] = plan

            for stale_plan in existing_plans.values():
                if stale_plan.subscriptions.exists():
                    stale_plan.is_active = False
                    stale_plan.save(update_fields=["is_active", "updated_at"])
                    continue
                stale_plan.delete()

            existing_features = {str(feature.id): feature for feature in self.features.all()}
            feature_by_client_id = {}

            for position, feature_data in enumerate(features, start=1):
                feature_id = str(feature_data.get("id") or "").strip()
                feature = existing_features.pop(feature_id, None) if feature_id else None
                if feature is None:
                    feature = PricingFeature(catalog=self)

                key = _normalize_feature_key(feature_data.get("key") or feature_data.get("label"))
                feature.catalog = self
                feature.key = key
                feature.label = str(feature_data.get("label") or _label_from_key(key)).strip()
                feature.value_type = feature_data.get("value_type", "text")
                feature.show_on_pricing_table = bool(feature_data.get("show_on_pricing_table", True))
                feature.display_order = position
                feature.full_clean()
                feature.save()

                client_id = str(feature_data.get("client_id") or feature.id)
                feature_by_client_id[client_id] = feature

            for stale_feature in existing_features.values():
                stale_feature.delete()

            existing_feature_values = {
                (str(feature_value.plan_id), str(feature_value.feature_id)): feature_value
                for feature_value in PricingPlanFeature.objects.filter(plan__catalog=self)
            }
            legacy_updates_by_plan = {str(plan.id): {} for plan in plan_by_client_id.values()}

            for feature_data in features:
                feature_client_id = str(feature_data.get("client_id") or feature_data.get("id") or "").strip()
                feature = feature_by_client_id[feature_client_id]
                values = feature_data.get("values", {})
                if not isinstance(values, dict):
                    values = {}

                bound_field = BOUND_FEATURE_FIELD_BY_KEY.get(feature.key) or LEGACY_FEATURE_BINDINGS.get(feature.key)
                for tier_data in tiers:
                    tier_client_id = str(tier_data.get("client_id") or tier_data.get("id") or "").strip()
                    plan = plan_by_client_id[tier_client_id]
                    cell = values.get(tier_client_id, {})
                    if not isinstance(cell, dict):
                        cell = {"value": cell}

                    normalized_value = _normalize_feature_value(
                        feature.value_type,
                        cell.get("value"),
                        feature.label or feature.key,
                    )
                    feature_value = existing_feature_values.pop((str(plan.id), str(feature.id)), None)
                    if feature_value is None:
                        feature_value = PricingPlanFeature(plan=plan, feature=feature)

                    feature_value.value = normalized_value
                    feature_value.is_visible = bool(cell.get("is_visible", True))
                    feature_value.full_clean()
                    feature_value.save()

                    if bound_field:
                        legacy_updates_by_plan[str(plan.id)][bound_field] = normalized_value

            for stale_feature_value in existing_feature_values.values():
                stale_feature_value.delete()

            for plan in plan_by_client_id.values():
                for definition in BOUND_FEATURE_DEFINITIONS:
                    if definition["field"] not in legacy_updates_by_plan[str(plan.id)]:
                        legacy_updates_by_plan[str(plan.id)][definition["field"]] = getattr(plan, definition["field"])

                for field_name, value in legacy_updates_by_plan[str(plan.id)].items():
                    setattr(plan, field_name, value)

                plan.plan_features = []
                plan.plan_features = plan.get_configured_plan_features(include_hidden=False)
                plan.full_clean(exclude=["created_by"])
                plan.save()


class PricingPlan(models.Model):
    """Customer-facing plan tier inside a pricing catalog."""

    PLAN_TYPES = [
        ("basic", "Basic"),
        ("standard", "Standard"),
        ("premium", "Premium"),
        ("enterprise", "Enterprise"),
        ("custom", "Custom"),
    ]

    BILLING_CYCLES = [
        ("monthly", "Monthly"),
        ("quarterly", "Quarterly"),
        ("yearly", "Yearly"),
        ("lifetime", "Lifetime"),
    ]

    FEATURE_TYPES = FEATURE_TYPES

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    catalog = models.ForeignKey(
        PricingCatalog,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="plans",
    )
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    plan_type = models.CharField(max_length=20, choices=PLAN_TYPES)
    billing_cycle = models.CharField(max_length=20, choices=BILLING_CYCLES, default="monthly")
    display_order = models.PositiveIntegerField(default=0)

    # Pricing
    base_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    setup_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    monthly_discount_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
        help_text="Discount percentage for monthly billed plans.",
    )
    yearly_discount_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
        help_text="Discount percentage for yearly billed plans.",
    )

    # Legacy plan limits kept in sync from the pricing matrix for downstream consumers.
    max_loan_applications = models.PositiveIntegerField(default=100)
    max_users = models.PositiveIntegerField(default=5)
    max_storage_gb = models.PositiveIntegerField(default=10)
    api_calls_per_month = models.PositiveIntegerField(default=5000)
    api_access = models.BooleanField(default=False)
    advanced_analytics = models.BooleanField(default=False)
    priority_support = models.BooleanField(default=False)
    white_label = models.BooleanField(default=False)
    custom_integrations = models.BooleanField(default=False)
    plan_features = models.JSONField(
        default=list,
        blank=True,
        help_text="Computed feature entries exposed to the frontend and public pricing pages.",
    )

    # Status
    is_active = models.BooleanField(default=True)
    is_featured = models.BooleanField(default=False)

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_plans",
    )

    class Meta:
        ordering = ["display_order", "base_price", "name"]
        verbose_name = "Pricing Plan"
        verbose_name_plural = "Pricing Plans"
        constraints = [
            models.UniqueConstraint(
                fields=["catalog", "name"],
                name="pricing_plan_unique_name_per_catalog",
            )
        ]

    def __str__(self):
        if self.catalog_id:
            return f"{self.name} ({self.catalog.name})"
        return f"{self.name} ({self.get_plan_type_display()})"

    @property
    def monthly_price(self):
        """Calculate monthly equivalent price."""
        if self.billing_cycle == "monthly":
            return self.base_price
        if self.billing_cycle == "quarterly":
            return self.base_price / 3
        if self.billing_cycle == "yearly":
            return self.base_price / 12
        return self.base_price / 120

    @staticmethod
    def parse_plan_features_text(raw_text: str):
        return normalize_plan_feature_entries(raw_text)

    @staticmethod
    def as_plan_features_text(features):
        lines = []
        for feature in normalize_plan_feature_entries(features):
            lines.append(f'{feature["label"]}: {feature["value"]}')
        return "\n".join(lines)

    def build_fallback_feature_rows(self):
        rows = []
        for definition in BOUND_FEATURE_DEFINITIONS:
            rows.append(
                {
                    "key": definition["key"],
                    "label": definition["label"],
                    "type": definition["value_type"],
                    "value": getattr(self, definition["field"]),
                }
            )

        existing_keys = {row["key"] for row in rows}
        for feature in normalize_plan_feature_entries(self.plan_features):
            if feature["key"] in existing_keys:
                continue
            rows.append(feature)
            existing_keys.add(feature["key"])

        return rows

    def get_configured_plan_features(self, include_hidden=False):
        configured_values = list(
            self.feature_values.select_related("feature").order_by("feature__display_order", "feature__label", "feature__key")
        )
        if configured_values:
            rows = []
            for feature_value in configured_values:
                if not include_hidden:
                    if not feature_value.is_visible:
                        continue
                    if not feature_value.feature.show_on_pricing_table:
                        continue

                rows.append(
                    {
                        "key": feature_value.feature.key,
                        "label": feature_value.feature.label,
                        "type": feature_value.feature.value_type,
                        "value": feature_value.value,
                    }
                )
            return rows

        return self.build_fallback_feature_rows()

    def clean(self):
        super().clean()
        if not isinstance(self.plan_features, list):
            raise ValidationError({"plan_features": "plan_features must be a list of feature objects."})

        seen_keys = set()
        for feature in normalize_plan_feature_entries(self.plan_features):
            if feature["key"] in seen_keys:
                raise ValidationError({"plan_features": f'Duplicate feature key: {feature["key"]}'})
            seen_keys.add(feature["key"])


class PricingFeature(models.Model):
    """Feature row definition inside a catalog pricing matrix."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    catalog = models.ForeignKey(PricingCatalog, on_delete=models.CASCADE, related_name="features")
    key = models.SlugField(max_length=80)
    label = models.CharField(max_length=120)
    value_type = models.CharField(max_length=20, choices=FEATURE_TYPES, default="text")
    display_order = models.PositiveIntegerField(default=0)
    show_on_pricing_table = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["display_order", "label", "key"]
        verbose_name = "Pricing Feature"
        verbose_name_plural = "Pricing Features"
        constraints = [
            models.UniqueConstraint(
                fields=["catalog", "key"],
                name="pricing_feature_unique_key_per_catalog",
            )
        ]

    def __str__(self):
        return f"{self.label} ({self.catalog.name})"

    def clean(self):
        super().clean()
        self.key = _normalize_feature_key(self.key)
        if not self.key:
            raise ValidationError({"key": "Feature key is required."})
        if self.value_type not in dict(FEATURE_TYPES):
            raise ValidationError({"value_type": "Invalid feature type."})


class PricingPlanFeature(models.Model):
    """Cell value inside a pricing matrix."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    plan = models.ForeignKey(PricingPlan, on_delete=models.CASCADE, related_name="feature_values")
    feature = models.ForeignKey(PricingFeature, on_delete=models.CASCADE, related_name="plan_values")
    value = models.JSONField(default=str)
    is_visible = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["feature__display_order", "plan__display_order"]
        verbose_name = "Pricing Plan Feature"
        verbose_name_plural = "Pricing Plan Features"
        constraints = [
            models.UniqueConstraint(
                fields=["plan", "feature"],
                name="pricing_plan_feature_unique_plan_feature",
            )
        ]

    def __str__(self):
        return f"{self.plan.name} / {self.feature.label}"

    def clean(self):
        super().clean()
        if self.feature_id and self.plan_id and self.feature.catalog_id != self.plan.catalog_id:
            raise ValidationError("Plan feature rows must belong to the same catalog as the plan.")

        if self.feature_id:
            self.value = _normalize_feature_value(
                self.feature.value_type,
                self.value,
                self.feature.label or self.feature.key,
            )


class Customer(models.Model):
    """Customer/Client information for pricing."""

    CUSTOMER_TYPES = [
        ("individual", "Individual"),
        ("business", "Business"),
        ("enterprise", "Enterprise"),
    ]

    STATUS_CHOICES = [
        ("active", "Active"),
        ("inactive", "Inactive"),
        ("suspended", "Suspended"),
        ("cancelled", "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=20, blank=True)
    company_name = models.CharField(max_length=200, blank=True)
    customer_type = models.CharField(max_length=20, choices=CUSTOMER_TYPES, default="individual")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="active")

    # Address
    address_line1 = models.CharField(max_length=255, blank=True)
    address_line2 = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    postal_code = models.CharField(max_length=20, blank=True)
    country = models.CharField(max_length=100, blank=True)

    # Billing
    billing_email = models.EmailField(blank=True)
    tax_id = models.CharField(max_length=50, blank=True)

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_customers",
    )

    class Meta:
        ordering = ["name"]
        verbose_name = "Customer"
        verbose_name_plural = "Customers"

    def __str__(self):
        return f"{self.name} ({self.email})"


class Subscription(models.Model):
    """Customer subscriptions to pricing plans."""

    STATUS_CHOICES = [
        ("active", "Active"),
        ("inactive", "Inactive"),
        ("cancelled", "Cancelled"),
        ("expired", "Expired"),
        ("trial", "Trial"),
    ]
    PAYMENT_SOURCE_CHOICES = [
        ("manual", "Manual"),
        ("stripe_demo", "Stripe Demo"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="subscriptions")
    plan = models.ForeignKey(PricingPlan, on_delete=models.CASCADE, related_name="subscriptions")

    # Subscription details
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="trial")
    start_date = models.DateTimeField()
    end_date = models.DateTimeField(null=True, blank=True)
    trial_end_date = models.DateTimeField(null=True, blank=True)

    # Pricing
    custom_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    discount_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
    )
    payment_source = models.CharField(
        max_length=20,
        choices=PAYMENT_SOURCE_CHOICES,
        default="manual",
    )
    stripe_subscription_id = models.CharField(max_length=255, blank=True, default="")

    # Usage tracking
    current_loan_applications = models.PositiveIntegerField(default=0)
    current_users = models.PositiveIntegerField(default=0)
    current_storage_gb = models.PositiveIntegerField(default=0)
    current_storage_bytes = models.BigIntegerField(default=0)
    current_api_calls = models.PositiveIntegerField(default=0)
    usage_period_start = models.DateField(default=timezone.now)

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_subscriptions",
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Subscription"
        verbose_name_plural = "Subscriptions"

    def __str__(self):
        return f"{self.customer.name} - {self.plan.name}"

    @property
    def effective_price(self):
        price = self.custom_price or self.plan.base_price
        if self.discount_percentage > 0:
            discount_amount = price * (self.discount_percentage / 100)
            return price - discount_amount
        return price


class ClientPlanAssignment(models.Model):
    """Tracks the plan currently applied to an account/client workspace."""

    ONBOARDING_TYPE_CHOICES = [
        ("organization", "Organization"),
        ("individual", "Individual"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    client_account = models.OneToOneField(
        "accounts.ClientAccount",
        on_delete=models.CASCADE,
        related_name="plan_assignment",
    )
    plan = models.ForeignKey(
        PricingPlan,
        on_delete=models.PROTECT,
        related_name="client_assignments",
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="client_plan_assignments",
    )
    subscription = models.OneToOneField(
        Subscription,
        on_delete=models.CASCADE,
        related_name="client_plan_assignment",
    )
    onboarding_type = models.CharField(
        max_length=20,
        choices=ONBOARDING_TYPE_CHOICES,
        default="organization",
    )
    config_snapshot = models.JSONField(
        default=dict,
        blank=True,
        help_text="Resolved plan config at the moment it was applied to the account.",
    )
    applied_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="applied_client_plans",
    )
    applied_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        verbose_name = "Client Plan Assignment"
        verbose_name_plural = "Client Plan Assignments"

    def __str__(self):
        return f"{self.client_account.name} -> {self.plan.name}"


class Invoice(models.Model):
    """Invoices for subscriptions."""

    STATUS_CHOICES = [
        ("draft", "Draft"),
        ("sent", "Sent"),
        ("paid", "Paid"),
        ("overdue", "Overdue"),
        ("cancelled", "Cancelled"),
    ]
    PAYMENT_SOURCE_CHOICES = [
        ("manual", "Manual"),
        ("stripe_demo", "Stripe Demo"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subscription = models.ForeignKey(Subscription, on_delete=models.CASCADE, related_name="invoices")
    invoice_number = models.CharField(max_length=50, unique=True)

    # Invoice details
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="draft")
    issue_date = models.DateTimeField()
    due_date = models.DateTimeField()
    paid_date = models.DateTimeField(null=True, blank=True)

    # Amounts
    subtotal = models.DecimalField(max_digits=10, decimal_places=2)
    tax_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    discount_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    total_amount = models.DecimalField(max_digits=10, decimal_places=2)
    payment_source = models.CharField(
        max_length=20,
        choices=PAYMENT_SOURCE_CHOICES,
        default="manual",
    )
    stripe_checkout_session_id = models.CharField(
        max_length=255,
        null=True,
        blank=True,
        unique=True,
    )
    stripe_payment_intent_id = models.CharField(max_length=255, blank=True, default="")
    stripe_payment_status = models.CharField(max_length=40, blank=True, default="")
    stripe_customer_email = models.EmailField(blank=True, default="")

    # Notes
    notes = models.TextField(blank=True)

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_invoices",
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Invoice"
        verbose_name_plural = "Invoices"

    def __str__(self):
        return f"Invoice {self.invoice_number} - {self.subscription.customer.name}"


class PricingSettings(models.Model):
    """Global pricing settings and configuration."""

    CURRENCY_CHOICES = [
        ("USD", "US Dollar"),
        ("EUR", "Euro"),
        ("GBP", "British Pound"),
        ("CAD", "Canadian Dollar"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # General settings
    default_currency = models.CharField(max_length=3, choices=CURRENCY_CHOICES, default="USD")
    tax_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
    )

    # Trial settings
    trial_days = models.PositiveIntegerField(default=14)
    trial_plan = models.ForeignKey(
        PricingPlan,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="trial_settings",
    )

    # Billing settings
    invoice_prefix = models.CharField(max_length=10, default="INV")
    invoice_notes = models.TextField(blank=True)
    payment_terms_days = models.PositiveIntegerField(default=30)
    manage_plan_header_title = models.CharField(max_length=160, default="Manage your subscription")
    manage_plan_header_subtitle = models.TextField(
        blank=True,
        default="Choose the plan that fits your team and usage.",
    )
    manage_plan_monthly_discount_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
    )
    manage_plan_yearly_discount_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00")), MaxValueValidator(Decimal("100.00"))],
    )
    manage_plan_monthly_discount_label = models.CharField(max_length=120, blank=True, default="")
    manage_plan_yearly_discount_label = models.CharField(max_length=120, blank=True, default="")

    # Feature settings
    allow_custom_pricing = models.BooleanField(default=True)
    require_approval_for_custom = models.BooleanField(default=True)
    auto_renewal = models.BooleanField(default=True)

    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="updated_pricing_settings",
    )

    class Meta:
        verbose_name = "Pricing Settings"
        verbose_name_plural = "Pricing Settings"

    def __str__(self):
        return "Pricing Settings"

    def save(self, *args, **kwargs):
        if not self.pk and PricingSettings.objects.exists():
            raise ValueError("Only one PricingSettings instance is allowed")
        super().save(*args, **kwargs)


class AuditLog(models.Model):
    """Audit logs for pricing-related actions."""

    ACTION_TYPES = [
        ("plan_created", "Plan Created"),
        ("plan_updated", "Plan Updated"),
        ("plan_deleted", "Plan Deleted"),
        ("subscription_created", "Subscription Created"),
        ("subscription_updated", "Subscription Updated"),
        ("subscription_cancelled", "Subscription Cancelled"),
        ("invoice_created", "Invoice Created"),
        ("invoice_paid", "Invoice Paid"),
        ("customer_created", "Customer Created"),
        ("customer_updated", "Customer Updated"),
        ("settings_updated", "Settings Updated"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Action details
    action_type = models.CharField(max_length=30, choices=ACTION_TYPES)
    description = models.TextField()

    # Related objects
    plan = models.ForeignKey(
        PricingPlan,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    subscription = models.ForeignKey(
        Subscription,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )

    # Changes (JSON field to store before/after values)
    changes = models.JSONField(null=True, blank=True)

    # Metadata
    timestamp = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="pricing_audit_logs",
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)

    class Meta:
        ordering = ["-timestamp"]
        verbose_name = "Audit Log"
        verbose_name_plural = "Audit Logs"

    def __str__(self):
        return f"{self.get_action_type_display()} - {self.timestamp.strftime('%Y-%m-%d %H:%M')}"
