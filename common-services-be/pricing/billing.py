from calendar import monthrange
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.utils import timezone

from accounts.models import LoanOfficerProfile

MONTHS_PER_YEAR = 12
PREFERRED_PRICE_ENDINGS = (0, 5, 9)


def _to_decimal(value, default=None):
    if value in (None, ""):
        return default

    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return default


def _to_money_decimal(value, default=Decimal("0.00")):
    parsed = _to_decimal(value, default)
    if parsed is None:
        return None
    return parsed.quantize(Decimal("0.01"))


def _parse_discount_percent(value, default=Decimal("0.00")):
    parsed = _to_decimal(value, default)
    if parsed is None:
        return default
    return max(Decimal("0.00"), min(Decimal("100.00"), parsed))


def normalize_billing_cycle(value, default=""):
    normalized = str(value or "").strip().lower()
    aliases = {
        "annual": "yearly",
        "year": "yearly",
        "month": "monthly",
    }
    normalized = aliases.get(normalized, normalized)
    if normalized in {"monthly", "quarterly", "yearly", "lifetime"}:
        return normalized
    return default


def _apply_discount_with_preferred_endings(value, percent):
    base_value = _to_money_decimal(value, Decimal("0.00"))
    discount_percent = _parse_discount_percent(percent, Decimal("0.00"))
    discounted_value = base_value * (Decimal("1.00") - (discount_percent / Decimal("100.00")))
    rounded_value = int(discounted_value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    tens_base = (rounded_value // 10) * 10

    candidates = []
    for ending in (*PREFERRED_PRICE_ENDINGS, 10):
        candidate = tens_base + ending
        if candidate >= 0 and candidate not in candidates:
            candidates.append(candidate)

    if not candidates:
        return Decimal(str(max(rounded_value, 0))).quantize(Decimal("0.01"))

    best_candidate = min(candidates, key=lambda candidate: abs(candidate - rounded_value))
    return Decimal(str(best_candidate)).quantize(Decimal("0.01"))


def _get_manage_plan_discount_percent(pricing_settings, billing_cycle):
    if pricing_settings is None:
        return Decimal("0.00")

    normalized_cycle = normalize_billing_cycle(billing_cycle, default="monthly")
    if normalized_cycle == "yearly":
        return _parse_discount_percent(
            getattr(pricing_settings, "manage_plan_yearly_discount_percent", Decimal("0.00")),
            Decimal("0.00"),
        )

    return _parse_discount_percent(
        getattr(pricing_settings, "manage_plan_monthly_discount_percent", Decimal("0.00")),
        Decimal("0.00"),
    )


def get_plan_cycle_discount_percent(plan, billing_cycle, *, pricing_settings=None):
    normalized_cycle = normalize_billing_cycle(billing_cycle, default="monthly")
    if normalized_cycle == "yearly":
        plan_discount = _parse_discount_percent(
            getattr(plan, "yearly_discount_percent", Decimal("0.00")),
            Decimal("0.00"),
        )
    else:
        plan_discount = _parse_discount_percent(
            getattr(plan, "monthly_discount_percent", Decimal("0.00")),
            Decimal("0.00"),
        )

    if plan_discount > Decimal("0.00"):
        return plan_discount

    return _get_manage_plan_discount_percent(pricing_settings, normalized_cycle)


def calculate_plan_price_for_billing_cycle(plan, billing_cycle=None, *, pricing_settings=None):
    plan_cycle = normalize_billing_cycle(getattr(plan, "billing_cycle", ""), default="monthly")
    selected_cycle = normalize_billing_cycle(billing_cycle, default=plan_cycle)
    base_price = _to_money_decimal(getattr(plan, "base_price", Decimal("0.00")), Decimal("0.00"))

    if selected_cycle == "yearly":
        if plan_cycle == "yearly":
            return base_price

        monthly_reference = base_price if plan_cycle == "monthly" else _to_money_decimal(
            getattr(plan, "monthly_price", base_price),
            base_price,
        )
        yearly_discount = get_plan_cycle_discount_percent(
            plan,
            "yearly",
            pricing_settings=pricing_settings,
        )
        return _apply_discount_with_preferred_endings(
            monthly_reference * Decimal(str(MONTHS_PER_YEAR)),
            yearly_discount,
        )

    if selected_cycle == "monthly":
        if plan_cycle == "monthly":
            return base_price

        return _to_money_decimal(getattr(plan, "monthly_price", base_price), base_price)

    if selected_cycle == "quarterly":
        if plan_cycle == "quarterly":
            return base_price

        monthly_reference = base_price if plan_cycle == "monthly" else _to_money_decimal(
            getattr(plan, "monthly_price", base_price),
            base_price,
        )
        return (monthly_reference * Decimal("3")).quantize(Decimal("0.01"))

    return base_price


def calculate_monthly_equivalent(value, billing_cycle):
    amount = _to_money_decimal(value, Decimal("0.00"))
    normalized_cycle = normalize_billing_cycle(billing_cycle, default="monthly")

    if normalized_cycle == "yearly":
        return (amount / Decimal(str(MONTHS_PER_YEAR))).quantize(Decimal("0.01"))
    if normalized_cycle == "quarterly":
        return (amount / Decimal("3")).quantize(Decimal("0.01"))
    return amount


def get_assignment_snapshot(assignment):
    snapshot = getattr(assignment, "config_snapshot", None)
    return snapshot if isinstance(snapshot, dict) else {}


def get_assignment_billing_cycle(assignment):
    snapshot = get_assignment_snapshot(assignment)
    snapshot_cycle = normalize_billing_cycle(
        snapshot.get("billingCycle") or snapshot.get("billing_cycle"),
        default="",
    )
    if snapshot_cycle:
        return snapshot_cycle

    return normalize_billing_cycle(getattr(assignment.plan, "billing_cycle", ""), default="monthly")


def get_assignment_base_price(assignment):
    snapshot = get_assignment_snapshot(assignment)
    snapshot_price = _to_money_decimal(
        snapshot.get("basePrice") or snapshot.get("base_price"),
        default=None,
    )
    if snapshot_price is not None:
        return snapshot_price

    subscription = getattr(assignment, "subscription", None)
    subscription_price = _to_money_decimal(getattr(subscription, "custom_price", None), default=None)
    if subscription_price is not None:
        return subscription_price

    return _to_money_decimal(getattr(assignment.plan, "base_price", Decimal("0.00")), Decimal("0.00"))


def get_assignment_monthly_equivalent(assignment):
    snapshot = get_assignment_snapshot(assignment)
    snapshot_monthly = _to_money_decimal(
        snapshot.get("monthlyEquivalentPrice") or snapshot.get("monthly_equivalent_price"),
        default=None,
    )
    if snapshot_monthly is not None:
        return snapshot_monthly

    return calculate_monthly_equivalent(
        get_assignment_base_price(assignment),
        get_assignment_billing_cycle(assignment),
    )


def _add_months(value, months):
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, monthrange(year, month)[1])
    return value.replace(year=year, month=month, day=day)


def _get_billing_increment_months(billing_cycle):
    normalized_cycle = normalize_billing_cycle(billing_cycle, default="")
    if normalized_cycle == "monthly":
        return 1
    if normalized_cycle == "quarterly":
        return 3
    if normalized_cycle == "yearly":
        return 12
    return None


def _resolve_individual_profile(client_account):
    if client_account is None or not client_account.client_id:
        return None

    return (
        LoanOfficerProfile.objects.select_related("user")
        .filter(user__client_id=client_account.client_id)
        .order_by("-verified_at", "-id")
        .first()
    )


def get_assignment_verification_state(assignment):
    client_account = getattr(assignment, "client_account", None)
    onboarding_type = getattr(assignment, "onboarding_type", "organization")

    verification_status = getattr(client_account, "verification_status", "pending")
    verified_at = getattr(client_account, "verified_at", None)
    source = "organization"

    if onboarding_type == "individual":
        profile = _resolve_individual_profile(client_account)
        if profile is not None:
            verification_status = profile.verification_status or verification_status
            verified_at = profile.verified_at or verified_at
            source = "profile"
        else:
            source = "workspace"

    return {
        "verification_status": verification_status or "pending",
        "verified_at": verified_at,
        "source": source,
        "billing_status": (
            "active" if (verification_status or "pending") == "approved" else "pending_verification"
        ),
    }


def get_next_billing_date(start_date, billing_cycle, *, now=None):
    if start_date is None:
        return None

    increment_months = _get_billing_increment_months(billing_cycle)
    if increment_months is None:
        return None

    reference_now = now or timezone.now()
    next_date = _add_months(start_date, increment_months)
    while next_date <= reference_now:
        next_date = _add_months(next_date, increment_months)
    return next_date


def get_assignment_billing_details(assignment):
    subscription = getattr(assignment, "subscription", None)
    verification = get_assignment_verification_state(assignment)
    billing_start_date = None
    next_billing_date = None
    billing_cycle = get_assignment_billing_cycle(assignment)

    if verification["billing_status"] == "active":
        billing_start_date = (
            verification["verified_at"]
            or getattr(subscription, "start_date", None)
            or getattr(assignment, "applied_at", None)
        )
        next_billing_date = get_next_billing_date(
            billing_start_date,
            billing_cycle,
        )

    return {
        **verification,
        "billing_cycle": billing_cycle,
        "billing_start_date": billing_start_date,
        "next_billing_date": next_billing_date,
        "billing_starts_after_verification": verification["billing_status"] != "active",
    }


def sync_assignment_subscription_billing(assignment):
    subscription = getattr(assignment, "subscription", None)
    if subscription is None:
        return None

    billing_details = get_assignment_billing_details(assignment)
    update_fields = []

    if billing_details["billing_status"] == "active":
        desired_start_date = (
            billing_details["billing_start_date"]
            or subscription.start_date
            or timezone.now()
        )
        if subscription.status != "active":
            subscription.status = "active"
            update_fields.append("status")
        if subscription.start_date != desired_start_date:
            subscription.start_date = desired_start_date
            update_fields.append("start_date")
    else:
        if subscription.status != "trial":
            subscription.status = "trial"
            update_fields.append("status")

    if update_fields:
        subscription.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

    return billing_details
