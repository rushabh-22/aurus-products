from calendar import monthrange
from decimal import Decimal, ROUND_HALF_UP
import math

import fitz
import httpx
from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone

from accounts.models import ClientAccount, CustomUser
from core.models import UploadedFile

from .models import ClientPlanAssignment


BYTES_PER_GB = 1024 ** 3
BYTES_PER_MB = 1024 ** 2
BYTES_PER_KB = 1024
PDF_PAGES_PER_CREDIT = 5
SEAT_ROLE_NAMES = ("client_admin", "loan_officer")


class PlanUsageLimitError(Exception):
    def __init__(self, code, detail, *, payload=None):
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.payload = payload or {}

    def as_response_payload(self):
        return {
            "error": self.code,
            "detail": self.detail,
            **self.payload,
        }


class DocumentCreditCalculationError(Exception):
    pass


def bytes_to_gb(value):
    numeric_value = max(int(value or 0), 0)
    if not numeric_value:
        return Decimal("0.00")
    return (Decimal(numeric_value) / Decimal(BYTES_PER_GB)).quantize(
        Decimal("0.01"),
        rounding=ROUND_HALF_UP,
    )


def format_storage_size(value):
    numeric_value = max(int(value or 0), 0)
    if numeric_value < BYTES_PER_KB:
        return f"{numeric_value} B"
    if numeric_value < BYTES_PER_MB:
        size = (Decimal(numeric_value) / Decimal(BYTES_PER_KB)).quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP,
        )
        return f"{size} KB"
    if numeric_value < BYTES_PER_GB:
        size = (Decimal(numeric_value) / Decimal(BYTES_PER_MB)).quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP,
        )
        return f"{size} MB"
    return f"{bytes_to_gb(numeric_value)} GB"


def _current_month_start():
    return timezone.localdate().replace(day=1)


def _current_month_end(value):
    return value.replace(day=monthrange(value.year, value.month)[1])


def _normalize_storage_legacy_gb(storage_bytes):
    return max(int(storage_bytes // BYTES_PER_GB), 0)


def resolve_client_id_for_user(user):
    if not user:
        return None
    client_id = getattr(user, "client_id", None)
    if client_id:
        return client_id
    referred_by = getattr(user, "referred_by", None)
    if referred_by and getattr(referred_by, "client_id", None):
        return referred_by.client_id
    return None


def resolve_client_id_for_loan(loan_application):
    if loan_application is None:
        return None

    borrower = getattr(loan_application, "user", None)
    borrower_client_id = resolve_client_id_for_user(borrower)
    if borrower_client_id:
        return borrower_client_id

    created_by = getattr(loan_application, "created_by", None)
    if created_by and getattr(created_by, "client_id", None):
        return created_by.client_id

    return None


def resolve_client_id_for_file(uploaded_file):
    if uploaded_file is None:
        return None

    host = getattr(uploaded_file, "host", None)
    host_client_id = resolve_client_id_for_user(host)
    if host_client_id:
        return host_client_id

    return resolve_client_id_for_loan(getattr(uploaded_file, "loan_application", None))


def get_assignment_for_client_id(client_id):
    if not client_id:
        return None

    client_account = ClientAccount.objects.filter(client_id=client_id).only("id").first()
    if client_account is None:
        return None

    return (
        ClientPlanAssignment.objects.select_related("client_account", "plan", "subscription", "customer")
        .filter(client_account=client_account)
        .first()
    )


def get_assignment_for_user(user):
    return get_assignment_for_client_id(resolve_client_id_for_user(user))


def get_assignment_for_loan(loan_application):
    return get_assignment_for_client_id(resolve_client_id_for_loan(loan_application))


def get_assignment_for_file(uploaded_file):
    return get_assignment_for_client_id(resolve_client_id_for_file(uploaded_file))


def _get_storage_queryset_for_client_id(client_id):
    return UploadedFile.objects.filter(
        Q(host__client_id=client_id)
        | Q(loan_application__user__client_id=client_id)
        | Q(loan_application__user__referred_by__client_id=client_id)
        | Q(loan_application__created_by__client_id=client_id)
    )


def get_total_storage_bytes_for_client_id(client_id):
    if not client_id:
        return 0

    return (
        _get_storage_queryset_for_client_id(client_id).aggregate(total=Sum("file_size_bytes")).get("total")
        or 0
    )


def get_total_member_count_for_client_id(client_id):
    if not client_id:
        return 0

    return (
        CustomUser.objects.filter(client_id=client_id, roles__name__in=SEAT_ROLE_NAMES)
        .distinct()
        .count()
    )


def ensure_subscription_usage_period(subscription, *, persist=False):
    if subscription is None:
        return subscription

    today = timezone.localdate()
    period_start = subscription.usage_period_start or today
    update_fields = []

    if period_start.year != today.year or period_start.month != today.month:
        subscription.usage_period_start = _current_month_start()
        subscription.current_api_calls = 0
        subscription.current_loan_applications = 0
        update_fields.extend(["usage_period_start", "current_api_calls", "current_loan_applications"])

    if persist and update_fields:
        subscription.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

    return subscription


def sync_assignment_usage(assignment, *, persist=True):
    if assignment is None or assignment.subscription_id is None:
        return None

    subscription = assignment.subscription
    ensure_subscription_usage_period(subscription)

    client_id = assignment.client_account.client_id
    member_count = get_total_member_count_for_client_id(client_id)
    storage_bytes = get_total_storage_bytes_for_client_id(client_id)

    update_fields = []
    if subscription.current_users != member_count:
        subscription.current_users = member_count
        update_fields.append("current_users")

    if subscription.current_storage_bytes != storage_bytes:
        subscription.current_storage_bytes = storage_bytes
        update_fields.append("current_storage_bytes")

    normalized_storage_gb = _normalize_storage_legacy_gb(storage_bytes)
    if subscription.current_storage_gb != normalized_storage_gb:
        subscription.current_storage_gb = normalized_storage_gb
        update_fields.append("current_storage_gb")

    if persist and update_fields:
        subscription.save(update_fields=list(dict.fromkeys(update_fields + ["updated_at"])))

    return subscription


def sync_usage_for_client_id(client_id, *, persist=True):
    assignment = get_assignment_for_client_id(client_id)
    if assignment is None:
        return None
    return sync_assignment_usage(assignment, persist=persist)


def sync_usage_for_user(user, *, persist=True):
    return sync_usage_for_client_id(resolve_client_id_for_user(user), persist=persist)


def _int_from(value, default=0):
    if value in (None, ""):
        return default
    try:
        return int(Decimal(str(value)))
    except Exception:
        return default


def _assignment_limits(assignment):
    plan = assignment.plan
    snapshot = assignment.config_snapshot if isinstance(assignment.config_snapshot, dict) else {}
    snapshot_limits = snapshot.get("limits") if isinstance(snapshot.get("limits"), dict) else {}

    def limit_value(field_name, fallback, *aliases):
        for key in (field_name, *aliases):
            value = snapshot_limits.get(key)
            if value not in (None, ""):
                return _int_from(value, fallback)
        for key in (field_name, *aliases):
            value = snapshot.get(key)
            if value not in (None, ""):
                return _int_from(value, fallback)
        return _int_from(fallback, 0)

    return {
        "max_users": limit_value("max_users", plan.max_users),
        "max_loan_applications": limit_value(
            "max_loan_applications",
            plan.max_loan_applications,
            "document_credits_per_month",
        ),
        "max_storage_gb": limit_value("max_storage_gb", plan.max_storage_gb),
        "api_calls_per_month": limit_value("api_calls_per_month", plan.api_calls_per_month),
    }


def _storage_limit_payload(plan, current_bytes, *, limit_gb=None):
    resolved_limit_gb = plan.max_storage_gb if limit_gb is None else limit_gb
    return {
        "limit_gb": resolved_limit_gb,
        "used_gb": str(bytes_to_gb(current_bytes)),
        "remaining_gb": str(max(Decimal(resolved_limit_gb) - bytes_to_gb(current_bytes), Decimal("0.00"))),
        "upgrade_required": True,
    }


def _api_limit_payload(subscription, plan, *, api_call_limit=None):
    resolved_api_call_limit = plan.api_calls_per_month if api_call_limit is None else api_call_limit
    usage_period_start = subscription.usage_period_start or _current_month_start()
    return {
        "api_call_limit": resolved_api_call_limit,
        "api_calls_used": subscription.current_api_calls,
        "usage_period_start": usage_period_start.isoformat(),
        "usage_period_end": _current_month_end(usage_period_start).isoformat(),
        "upgrade_required": True,
    }


def _document_credit_limit_payload(subscription, plan, *, document_credit_limit=None):
    usage_period_start = subscription.usage_period_start or _current_month_start()
    used = subscription.current_loan_applications
    limit = plan.max_loan_applications if document_credit_limit is None else document_credit_limit
    return {
        "document_credit_limit": limit,
        "document_credits_used": used,
        "document_credits_remaining": max(limit - used, 0),
        "usage_period_start": usage_period_start.isoformat(),
        "usage_period_end": _current_month_end(usage_period_start).isoformat(),
        "upgrade_required": True,
    }


def _normalize_page_count(value):
    try:
        return max(int(value or 0), 0)
    except (TypeError, ValueError):
        return 0


def _is_image_upload(file_format="", file_name=""):
    normalized_format = str(file_format or "").strip().lower()
    normalized_name = str(file_name or "").strip().lower()
    return normalized_format == "image" or normalized_format.startswith("image/") or normalized_name.endswith(
        (".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".webp", ".svg", ".heic", ".heif", ".avif")
    )


def _is_pdf_upload(file_format="", file_name=""):
    normalized_format = str(file_format or "").strip().lower()
    normalized_name = str(file_name or "").strip().lower()
    return normalized_format in {"file", "pdf", "application/pdf"} or normalized_name.endswith(".pdf")


def _fetch_pdf_page_count(file_url):
    if not file_url:
        raise DocumentCreditCalculationError("A PDF file URL is required to calculate document credits.")

    try:
        with httpx.Client(timeout=20.0, follow_redirects=True) as client:
            response = client.get(file_url)
            response.raise_for_status()
        with fitz.open(stream=response.content, filetype="pdf") as pdf_document:
            return max(int(pdf_document.page_count or 0), 1)
    except Exception as exc:
        raise DocumentCreditCalculationError(
            "Unable to determine the PDF page count for credit calculation."
        ) from exc


def calculate_document_credit_cost(*, file_url="", file_format="", file_name="", page_count=None):
    if _is_image_upload(file_format=file_format, file_name=file_name):
        return {
            "credits": 1,
            "document_type": "image",
            "page_count": None,
        }

    if _is_pdf_upload(file_format=file_format, file_name=file_name):
        resolved_page_count = _normalize_page_count(page_count)
        if resolved_page_count <= 0:
            resolved_page_count = _fetch_pdf_page_count(file_url)
        return {
            "credits": max(1, int(math.ceil(resolved_page_count / PDF_PAGES_PER_CREDIT))),
            "document_type": "pdf",
            "page_count": resolved_page_count,
        }

    return {
        "credits": 1,
        "document_type": "document",
        "page_count": _normalize_page_count(page_count) or None,
    }


def enforce_storage_limit_for_loan(loan_application, file_size_bytes):
    assignment = get_assignment_for_loan(loan_application)
    if assignment is None:
        return None

    file_size_bytes = max(int(file_size_bytes or 0), 0)
    if file_size_bytes <= 0:
        return assignment

    plan = assignment.plan
    storage_limit_gb = _assignment_limits(assignment)["max_storage_gb"]
    if storage_limit_gb <= 0:
        raise PlanUsageLimitError(
            "storage_limit_exceeded",
            "This plan does not include document storage.",
            payload=_storage_limit_payload(
                plan,
                assignment.subscription.current_storage_bytes,
                limit_gb=storage_limit_gb,
            ),
        )

    subscription = sync_assignment_usage(assignment, persist=False)
    current_bytes = subscription.current_storage_bytes
    storage_limit_bytes = int(storage_limit_gb) * BYTES_PER_GB
    if current_bytes + file_size_bytes > storage_limit_bytes:
        raise PlanUsageLimitError(
            "storage_limit_exceeded",
            f"Document storage limit reached for this plan. {bytes_to_gb(current_bytes)} GB of {storage_limit_gb} GB is already used.",
            payload=_storage_limit_payload(plan, current_bytes, limit_gb=storage_limit_gb),
        )

    return assignment


def enforce_document_credit_limit_for_user(user, count=1, *, action_label="Document processing"):
    assignment = get_assignment_for_user(user)
    return enforce_document_credit_limit_for_assignment(assignment, count=count, action_label=action_label)


def enforce_document_credit_limit_for_assignment(assignment, count=1, *, action_label="Document processing"):
    if assignment is None:
        return None

    count = max(int(count or 0), 0)
    if count <= 0:
        return assignment

    plan = assignment.plan
    document_credit_limit = _assignment_limits(assignment)["max_loan_applications"]
    subscription = sync_assignment_usage(assignment, persist=False)
    ensure_subscription_usage_period(subscription, persist=False)

    if document_credit_limit <= 0:
        raise PlanUsageLimitError(
            "document_credit_limit_exceeded",
            "This plan does not include document processing credits.",
            payload=_document_credit_limit_payload(
                subscription,
                plan,
                document_credit_limit=document_credit_limit,
            ),
        )

    if subscription.current_loan_applications + count > document_credit_limit:
        raise PlanUsageLimitError(
            "document_credit_limit_exceeded",
            f"{action_label} would exceed the monthly document credit limit for this plan.",
            payload=_document_credit_limit_payload(
                subscription,
                plan,
                document_credit_limit=document_credit_limit,
            ),
        )

    return assignment


def record_uploaded_file_storage(uploaded_file):
    assignment = get_assignment_for_file(uploaded_file)
    if assignment is None:
        return None

    subscription = assignment.subscription
    storage_bytes = max(int(getattr(uploaded_file, "file_size_bytes", 0) or 0), 0)
    with transaction.atomic():
        locked_subscription = type(subscription).objects.select_for_update().get(pk=subscription.pk)
        ensure_subscription_usage_period(locked_subscription, persist=True)
        locked_subscription.current_storage_bytes = max(locked_subscription.current_storage_bytes + storage_bytes, 0)
        locked_subscription.current_storage_gb = _normalize_storage_legacy_gb(locked_subscription.current_storage_bytes)
        locked_subscription.save(update_fields=["current_storage_bytes", "current_storage_gb", "updated_at"])
    return assignment


def release_uploaded_file_storage(uploaded_file):
    assignment = get_assignment_for_file(uploaded_file)
    if assignment is None:
        return None

    return sync_assignment_usage(assignment, persist=True)


def consume_api_calls_for_user(user, count=1, *, action_label="API calls"):
    assignment = get_assignment_for_user(user)
    return consume_api_calls_for_assignment(assignment, count=count, action_label=action_label)


def consume_document_credits_for_user(user, count=1, *, action_label="Document processing"):
    assignment = get_assignment_for_user(user)
    return consume_document_credits_for_assignment(assignment, count=count, action_label=action_label)


def consume_document_credits_for_assignment(assignment, count=1, *, action_label="Document processing"):
    if assignment is None:
        return None

    count = max(int(count or 0), 0)
    if count <= 0:
        return assignment

    subscription = assignment.subscription
    plan = assignment.plan
    document_credit_limit = _assignment_limits(assignment)["max_loan_applications"]

    with transaction.atomic():
        locked_subscription = type(subscription).objects.select_for_update().get(pk=subscription.pk)
        ensure_subscription_usage_period(locked_subscription, persist=True)

        if document_credit_limit <= 0:
            raise PlanUsageLimitError(
                "document_credit_limit_exceeded",
                "This plan does not include document processing credits.",
                payload=_document_credit_limit_payload(
                    locked_subscription,
                    plan,
                    document_credit_limit=document_credit_limit,
                ),
            )

        if locked_subscription.current_loan_applications + count > document_credit_limit:
            raise PlanUsageLimitError(
                "document_credit_limit_exceeded",
                f"{action_label} limit reached for this plan.",
                payload=_document_credit_limit_payload(
                    locked_subscription,
                    plan,
                    document_credit_limit=document_credit_limit,
                ),
            )

        locked_subscription.current_loan_applications += count
        locked_subscription.save(update_fields=["current_loan_applications", "updated_at"])

    return assignment


def consume_api_calls_for_assignment(assignment, count=1, *, action_label="API calls"):
    if assignment is None:
        return None

    count = max(int(count or 0), 0)
    if count <= 0:
        return assignment

    subscription = assignment.subscription
    plan = assignment.plan
    api_limit = _assignment_limits(assignment)["api_calls_per_month"]

    with transaction.atomic():
        locked_subscription = type(subscription).objects.select_for_update().get(pk=subscription.pk)
        ensure_subscription_usage_period(locked_subscription, persist=True)

        if api_limit <= 0:
            raise PlanUsageLimitError(
                "api_limit_exceeded",
                "This plan does not include API usage.",
                payload=_api_limit_payload(locked_subscription, plan, api_call_limit=api_limit),
            )

        if locked_subscription.current_api_calls + count > api_limit:
            raise PlanUsageLimitError(
                "api_limit_exceeded",
                f"{action_label} limit reached for this plan.",
                payload=_api_limit_payload(locked_subscription, plan, api_call_limit=api_limit),
            )

        locked_subscription.current_api_calls += count
        locked_subscription.save(update_fields=["current_api_calls", "updated_at"])

    return assignment


def _usage_tone(used, limit, *, base="green"):
    safe_limit = max(int(limit or 0), 0)
    if safe_limit <= 0:
        return "red"
    if used > safe_limit:
        return "red"
    ratio = float(used) / float(safe_limit)
    if ratio >= 1:
        return "yellow"
    if ratio >= 0.85:
        return "blue"
    return base


def _usage_status(usage_items):
    if any(item["used"] > item["limit"] for item in usage_items if item["limit"]):
        return "Over Limit"
    if any(item["used"] >= item["limit"] for item in usage_items if item["limit"]):
        return "At Limit"
    if any(item["limit"] and (float(item["used"]) / float(item["limit"])) >= 0.85 for item in usage_items):
        return "Near Limit"
    return "Healthy"


def build_usage_payload(assignment):
    if assignment is None:
        return {
            "metrics": {
                "usageStatus": "No Plan",
                "usageOverage": 0,
            },
            "usage": {},
        }

    subscription = sync_assignment_usage(assignment, persist=True)
    ensure_subscription_usage_period(subscription, persist=True)
    limits = _assignment_limits(assignment)

    members_used = subscription.current_users
    members_limit = limits["max_users"]
    document_credits_used = subscription.current_loan_applications
    document_credits_limit = limits["max_loan_applications"]
    storage_used_gb = float(bytes_to_gb(subscription.current_storage_bytes))
    storage_limit_gb = limits["max_storage_gb"]
    api_used = subscription.current_api_calls
    api_limit = limits["api_calls_per_month"]
    usage_period_start = subscription.usage_period_start or _current_month_start()
    usage_period_end = _current_month_end(usage_period_start)

    usage_items = [
        {"used": document_credits_used, "limit": document_credits_limit},
        {"used": members_used, "limit": members_limit},
        {"used": storage_used_gb, "limit": storage_limit_gb},
        {"used": api_used, "limit": api_limit},
    ]

    return {
        "metrics": {
            "licensedUsers": members_limit,
            "documentCreditsLimit": document_credits_limit,
            "documentCreditsUsed": document_credits_used,
            "documentCreditsRemaining": max(document_credits_limit - document_credits_used, 0),
            "usageStatus": _usage_status(usage_items),
            "usageOverage": 0,
        },
        "usage": {
            "credits": {
                "label": "Document Credits This Month",
                "used": document_credits_used,
                "limit": document_credits_limit,
                "usedDisplay": str(document_credits_used),
                "limitDisplay": str(document_credits_limit),
                "extraText": f"{max(document_credits_limit - document_credits_used, 0)} credits remaining. Resets {usage_period_end.isoformat()}",
                "tone": _usage_tone(document_credits_used, document_credits_limit, base="green"),
            },
            "members": {
                "label": "Members",
                "used": members_used,
                "limit": members_limit,
                "extraText": f"{max(members_limit - members_used, 0)} seats remaining",
                "tone": _usage_tone(members_used, members_limit, base="green"),
            },
            "storage": {
                "label": "Storage Used",
                "used": storage_used_gb,
                "limit": storage_limit_gb,
                "usedDisplay": format_storage_size(subscription.current_storage_bytes),
                "limitDisplay": f"{storage_limit_gb} GB",
                "extraText": f"{format_storage_size(max((storage_limit_gb * BYTES_PER_GB) - subscription.current_storage_bytes, 0))} remaining",
                "tone": _usage_tone(storage_used_gb, storage_limit_gb, base="blue"),
            },
            "api": {
                "label": "API Calls This Month",
                "used": api_used,
                "limit": api_limit,
                "usedDisplay": str(api_used),
                "limitDisplay": str(api_limit),
                "extraText": f"Resets {usage_period_end.isoformat()}",
                "tone": _usage_tone(api_used, api_limit, base="green"),
            },
        },
        "usage_context": {
            "usage_period_start": usage_period_start.isoformat(),
            "usage_period_end": usage_period_end.isoformat(),
            "current_document_credits": document_credits_used,
            "current_loan_applications": document_credits_used,
            "current_storage_bytes": subscription.current_storage_bytes,
            "current_storage_gb": str(bytes_to_gb(subscription.current_storage_bytes)),
            "current_api_calls": api_used,
            "current_members": members_used,
            "limits": {
                "document_credits_per_month": document_credits_limit,
                "max_users": members_limit,
                "max_storage_gb": storage_limit_gb,
                "max_loan_applications": document_credits_limit,
                "api_calls_per_month": api_limit,
            },
        },
    }
