from typing import Dict, Any, List
from ..utils.name_compare import shorten_name
from loan_application.utils.address_parser import parse_borrower_address
from .anomaly_detect import detect_anomalies
import logging
import re
from datetime import datetime

logger = logging.getLogger("loan_mortgage")


# -----------------------------
# Utility Functions
# -----------------------------

def _money_to_float(v):
    if not v or not isinstance(v, str):
        return 0.0
    try:
        return float(v.replace("$", "").replace(",", "").strip())
    except:
        return 0.0


def _validate_money(value: str) -> bool:
    """
    Validate currency strings like "$1,892.55".
    Accepts: $1,892.55 or 1892.55
    """
    if not value or not isinstance(value, str):
        return False

    return bool(re.match(r'^\$?\d{1,3}(?:,\d{3})*(?:\.\d{2})?$', value.strip()))


def _validate_date(value: str) -> bool:
    """
    Validate mm/dd/yyyy or similar formats.
    """
    if not value or not isinstance(value, str):
        return False

    try:
        datetime.strptime(value.replace("-", "/"), "%m/%d/%Y")
        return True
    except:
        return False


# -----------------------------
# Identity Extractor
# -----------------------------

def mortgage_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extract borrower name from mortgage statement.
    """
    name = data.get("borrower_name")
    if not name:
        return ""
    return name.strip().title()


# -----------------------------
# Main Extractor
# -----------------------------

def loan_mortgage_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract & validate a loan/mortgage statement.
    Returns normalized data and frontend-friendly validation error list.
    """

    values = {}
    validation_errors: List[Dict[str, str]] = []

    # -----------------------------
    # Helper: push error in required format
    # -----------------------------
    def add_error(msg: str):
        validation_errors.append({
            "data": msg,
            "type": "loan_validation"
        })

    # -----------------------------
    # 1. REQUIRED FIELD CHECKS
    # -----------------------------
    required_fields = [
        "borrower_name",
        "borrower_address",
        "lender_name",
        "lender_address",
        "account_number",
        "statement_date",
        "payment_due_date",
        "amount_due",
        "property_address"
    ]

    for field in required_fields:
        if not data.get(field):
            add_error(f"Missing required field: {field}")

    # -----------------------------
    # 2. MONEY FORMAT VALIDATION
    # -----------------------------
    money_fields = [
        "amount_due", "principal_due", "interest_due", "escrow_due",
        "total_amount_due", "coupon_amount_due",
        "amount_due_after_late_fee", "coupon_amount_due_after_late_fee",
        "transaction_payment", "total_fees_charged",
        "principal_paid_ytd", "interest_paid_ytd", "escrow_paid_ytd",
        "total_paid_ytd"
    ]

    for field in money_fields:
        val = data.get(field)
        if val and not _validate_money(val):
            add_error(f"Invalid money format for field '{field}': {val}")

    # -----------------------------
    # 3. DATE VALIDATION
    # -----------------------------
    date_fields = ["statement_date", "payment_due_date", "transaction_date"]

    for field in date_fields:
        val = data.get(field)
        if val and not _validate_date(val):
            add_error(f"Invalid date format for field '{field}': {val}")

    # -----------------------------
    # 4. ADDRESS NORMALIZATION
    # -----------------------------
    borrower_addr = data.get("borrower_address")
    property_addr = data.get("property_address")

    if borrower_addr:
        parsed = parse_borrower_address(borrower_addr)
        if parsed:
            values["borrower_address_components"] = parsed
        values["borrower_address"] = borrower_addr

    if property_addr:
        parsed2 = parse_borrower_address(property_addr)
        if parsed2:
            values["property_address_components"] = parsed2
        values["property_address"] = property_addr

    # -----------------------------
    # 5. BASIC NORMALIZED MAPPING
    # -----------------------------
    values["borrower_name"] = data.get("borrower_name", "").strip().title()
    values["lender_name"] = data.get("lender_name")
    values["lender_phone"] = data.get("lender_phone")
    values["lender_website"] = data.get("lender_website")
    values["account_number"] = data.get("account_number")
    values["statement_date"] = data.get("statement_date")
    values["payment_due_date"] = data.get("payment_due_date")
    values["interest_rate"] = data.get("interest_rate")
    values["maturity_date"] = data.get("maturity_date")

    values["amount_due"] = _money_to_float(data.get("amount_due"))
    values["principal_due"] = _money_to_float(data.get("principal_due"))
    values["interest_due"] = _money_to_float(data.get("interest_due"))
    values["escrow_due"] = _money_to_float(data.get("escrow_due"))
    values["total_amount_due"] = _money_to_float(data.get("total_amount_due"))

    # -----------------------------
    # 6. SMART CALCULATED VALIDATIONS
    # -----------------------------
    amt_due = values["amount_due"]
    principal = values["principal_due"]
    interest = values["interest_due"]
    escrow = values["escrow_due"]
    total_due = values["total_amount_due"]

    coupon_due = _money_to_float(data.get("coupon_amount_due"))
    late_fee_total = _money_to_float(data.get("amount_due_after_late_fee"))
    coupon_late_total = _money_to_float(data.get("coupon_amount_due_after_late_fee"))

    # ---- RULE 1: amount_due ≈ principal + interest + escrow ----
    expected_sum = round(principal + interest + escrow, 2)
    if amt_due and expected_sum > 0 and abs(expected_sum - amt_due) > 1:
        add_error(
            f"Amount mismatch: amount_due ${amt_due} ≠ principal+interest+escrow ${expected_sum}"
        )

    # ---- RULE 2: total_amount_due must match amount_due ----
    if total_due and abs(total_due - amt_due) > 1:
        add_error(
            f"Mismatch: total_amount_due ${total_due} does not match amount_due ${amt_due}"
        )

    # ---- RULE 3: coupon amount must match amount_due ----
    if coupon_due and abs(coupon_due - amt_due) > 1:
        add_error(
            f"Coupon amount mismatch: coupon_amount_due ${coupon_due} should equal amount_due ${amt_due}"
        )

    # ---- RULE 4: late fee math ----
    if late_fee_total and amt_due:
        expected_late = round(amt_due + (late_fee_total - amt_due), 2)
        if coupon_late_total and abs(expected_late - coupon_late_total) > 1:
            add_error(
                f"Late fee mismatch: expected ${expected_late}, found ${coupon_late_total}"
            )

    # ---- RULE 5: YTD validation ----
    p_ytd = _money_to_float(data.get("principal_paid_ytd"))
    i_ytd = _money_to_float(data.get("interest_paid_ytd"))
    e_ytd = _money_to_float(data.get("escrow_paid_ytd"))
    total_ytd = _money_to_float(data.get("total_paid_ytd"))

    sum_ytd = round(p_ytd + i_ytd + e_ytd, 2)

    if total_ytd and sum_ytd > 0 and abs(total_ytd - sum_ytd) > 2:
        add_error(
            f"YTD mismatch: total_paid_ytd ${total_ytd} != principal+interest+escrow (${sum_ytd})"
        )

    # -----------------------------
    # 7. ANOMALY DETECTION (DoKrunch)
    # -----------------------------
    large_deposits, stale = detect_anomalies(data)

    if large_deposits:
        add_error("DoKrunch detected anomalies in mortgage transactions")
    if stale:
        add_error("DoKrunch detected a stale mortgage statement")

    # -----------------------------
    # 8. FINAL OUTPUT
    # -----------------------------
    if validation_errors:
        values["validation_errors"] = validation_errors

    return values
