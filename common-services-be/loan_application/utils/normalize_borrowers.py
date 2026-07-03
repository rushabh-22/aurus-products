import json
import re
from loan_application import model_helpers
from loan_application.utils.address_parser import parse_borrower_address


def _normalize_key(name: str = "", role: str = ""):
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (name or "").lower())
    tokens = cleaned.split()
    unique = sorted(set(tokens))
    norm_name = " ".join(unique)
    return f"{role}:{norm_name}".strip().lower()


def _default_page_data(page_id: str):
    mapping = {
        "borrower-info": model_helpers.get_default_borrower_info_data,
        "assets-liabilities": model_helpers.get_default_assets_liabilities_data,
        "real-estate": model_helpers.get_default_real_estate_data,
        "loan-property": model_helpers.get_default_loan_property_data,
        "declarations": model_helpers.get_default_declarations_data,
        "acknowledgments": model_helpers.get_default_acknowledgments_data,
        "military-service": model_helpers.get_default_military_service_data,
        "demographics": model_helpers.get_default_demographics_data,
        "review-submit": model_helpers.get_default_review_submit_data,
    }
    if page_id == "income":
        return {"incomes": []}
    fn = mapping.get(page_id)
    return fn() if fn else {}


_PAGE_IDS = [
    "borrower-info",
    "income",
    "assets-liabilities",
    "real-estate",
    "loan-property",
    "declarations",
    "acknowledgments",
    "military-service",
    "demographics",
    "review-submit",
]


def _merge_page(existing: dict, default_template: dict):
    # Fill missing fields with defaults but preserve existing values (including falsy)
    merged = dict(default_template or {})
    merged.update(existing or {})
    return merged


def _coerce_borrower_info(value):
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _borrowers_match(left, right):
    if not isinstance(left, dict) or not isinstance(right, dict):
        return False

    left_id = left.get("id")
    right_id = right.get("id")
    if left_id and right_id and str(left_id) == str(right_id):
        return True

    left_name = (left.get("name") or "").strip()
    right_name = (right.get("name") or "").strip()
    if not left_name or not right_name:
        return False

    if _normalize_key(left_name, "") != _normalize_key(right_name, ""):
        return False

    left_role = normalize_identity_role(left.get("role"))
    right_role = normalize_identity_role(right.get("role"))

    if not left_role or left_role == "unknown":
        return True
    if not right_role or right_role == "unknown":
        return True

    return left_role == right_role


def merge_all_borrowers(existing_all_borrowers, incoming_all_borrowers):
    if not isinstance(existing_all_borrowers, list):
        existing_all_borrowers = []
    if not isinstance(incoming_all_borrowers, list):
        incoming_all_borrowers = []

    merged = [dict(borrower) for borrower in existing_all_borrowers if isinstance(borrower, dict)]

    for incoming in incoming_all_borrowers:
        if not isinstance(incoming, dict):
            continue

        match_index = next(
            (index for index, existing in enumerate(merged) if _borrowers_match(existing, incoming)),
            None
        )

        incoming_info = _coerce_borrower_info(incoming.get("borrower_info") or incoming.get("borrowerInfo"))

        if match_index is None:
            next_borrower = dict(incoming)
            if incoming_info:
                next_borrower["borrower_info"] = incoming_info
                if isinstance(incoming_info.get("borrower-info"), dict):
                    next_borrower["borrowerInfo"] = incoming_info.get("borrower-info")
            merged.append(next_borrower)
            continue

        existing = dict(merged[match_index])
        existing_info = _coerce_borrower_info(existing.get("borrower_info") or existing.get("borrowerInfo"))
        merged_info = dict(existing_info)

        for key, value in incoming_info.items():
            if isinstance(value, dict) and isinstance(merged_info.get(key), dict):
                merged_info[key] = {**merged_info.get(key, {}), **value}
            else:
                merged_info[key] = value

        existing.update({k: v for k, v in incoming.items() if k not in {"borrower_info", "borrowerInfo"}})
        if incoming.get("id") is not None:
            existing["id"] = incoming.get("id")
        if incoming_info:
            existing["borrower_info"] = merged_info
            if isinstance(merged_info.get("borrower-info"), dict):
                existing["borrowerInfo"] = merged_info.get("borrower-info")

        merged[match_index] = existing

    return merged


def normalize_all_borrowers(all_borrowers, form_data=None):
    """
    Ensure all_borrowers is a deduped list and each borrower has all 10 page keys
    with default data where missing.
    """
    if not isinstance(all_borrowers, list):
        return []

    form_data = form_data or {}
    deduped = {}

    for idx, borrower in enumerate(all_borrowers):
        role = borrower.get("role") or ""
        name = (borrower.get("name") or "").strip()
        key = _normalize_key(name, role)
        existing = deduped.get(key, {})

        # Prefer shorter/first non-empty name
        chosen_name = name or existing.get("name") or ""
        if existing.get("name") and name and len(name) < len(existing["name"]):
            chosen_name = name

        merged = {
            "id": borrower.get("id") or existing.get("id") or f"{role}-{idx}",
            "name": chosen_name,
            "role": role or existing.get("role") or "",
            "borrower_info": {},
        }

        existing_info = _coerce_borrower_info(existing.get("borrower_info") or existing.get("borrowerInfo"))
        incoming_info = _coerce_borrower_info(borrower.get("borrower_info") or borrower.get("borrowerInfo"))
        merged_info = {}
        for page_id in _PAGE_IDS:
            default_template = _default_page_data(page_id)
            page_data = incoming_info.get(page_id)
            if page_data is None:
                page_data = existing_info.get(page_id)
            if not isinstance(page_data, dict):
                page_data = {}
            # For primary borrower, allow fallback to form_data page if still empty
            if (not page_data) and merged["role"] in ("primary_borrower", "borrower", "primary"):
                page_data = form_data.get(page_id, {})
            merged_info[page_id] = _merge_page(page_data or {}, default_template)

        merged["borrower_info"] = merged_info
        deduped[key] = merged

    return list(deduped.values())


def _is_empty_value(value):
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    if isinstance(value, (list, dict)):
        return len(value) == 0
    return False


def _is_valid_state(value):
    if not isinstance(value, str):
        return False
    trimmed = value.strip()
    return len(trimmed) == 2 and trimmed.isalpha()


def _is_valid_zip(value):
    if not isinstance(value, str):
        return False
    return re.match(r"^\d{5}(?:-\d{4})?$", value.strip()) is not None


def _looks_like_city(value):
    if not isinstance(value, str):
        return False
    trimmed = value.strip()
    if not trimmed:
        return False
    if any(ch.isdigit() for ch in trimmed) or "," in trimmed:
        return False
    lowered = trimmed.lower()
    if any(token in lowered for token in ("unit", "apt", "suite", "#")):
        return False
    return True


def _looks_like_street(value):
    if not isinstance(value, str):
        return False
    trimmed = value.strip()
    if not trimmed:
        return False
    if trimmed.isdigit():
        return False
    return any(ch.isalpha() for ch in trimmed)


def _should_override_address_field(field, current, incoming):
    if _is_empty_value(incoming):
        return False
    if _is_empty_value(current):
        return True

    if field == "state":
        return _is_valid_state(incoming) and not _is_valid_state(current)
    if field == "zip":
        return _is_valid_zip(incoming) and not _is_valid_zip(current)
    if field == "city":
        return _looks_like_city(incoming) and not _looks_like_city(current)
    if field == "address":
        return _looks_like_street(incoming) and not _looks_like_street(current)
    if field == "unit":
        return True if _is_empty_value(current) else False
    if field == "country":
        return True if _is_empty_value(current) else False
    return False


def normalize_identity_role(role):
    role = (role or "").strip().lower()
    role = role.replace("-", "_")
    if role in {"borrower", "primary"}:
        return "primary_borrower"
    return role


def is_valid_identity_role(role):
    normalized_role = normalize_identity_role(role)
    return normalized_role == "primary_borrower" or normalized_role.startswith("co_borrower")


BORROWER_INFO_FIELD_ALIASES = {
    # Names
    "FullName": "fullName",
    "full_name": "fullName",
    "borrower_name": "fullName",
    "BorrowerName": "fullName",
    "AccountHolderName": "fullName",
    "EmployeeName": "fullName",
    "CustomerName": "fullName",
    # Dates/IDs
    "DateOfBirth": "dob",
    "DOB": "dob",
    "BirthDate": "dob",
    "Birthdate": "dob",
    "SocialSecurityNumber": "ssn",
    "SSN": "ssn",
    "EmployeeSSN": "ssn",
    # Address fields
    "Address": "address",
    "BorrowerAddress": "address",
    "borrower_address": "address",
    "AccountHolderAddress": "address",
    "CustomerAddress": "address",
    "BillingAddress": "address",
    "ServiceAddress": "address",
    "StreetAddress": "address",
    "Street": "address",
    "City": "city",
    "State": "state",
    "Zip": "zip",
    "ZipCode": "zip",
    "PostalCode": "zip",
    "Country": "country",
    "CountryRegion": "country",
    "Unit": "unit",
    "Apartment": "unit",
    "Apt": "unit",
    # Contact
    "Phone": "homePhone",
    "PhoneNumber": "homePhone",
    "HomePhone": "homePhone",
    "CellPhone": "cellPhone",
    "MobilePhone": "cellPhone",
    "Email": "email",
}


def normalize_extracted_borrower_fields(ext_data, identity=None):
    """
    Normalize extracted fields to borrower-info keys without overwriting
    already-populated canonical values.
    """
    if not isinstance(ext_data, dict):
        return {}

    normalized = dict(ext_data)

    def _set_if_empty(key, value):
        if _is_empty_value(value):
            return
        if _is_empty_value(normalized.get(key)):
            normalized[key] = value

    def _normalize_parsed_address(raw):
        if not raw:
            return None
        if isinstance(raw, str):
            try:
                raw = json.loads(raw)
            except Exception:
                return None
        if not isinstance(raw, dict):
            return None
        return {
            "street": str(raw.get("address") or raw.get("street") or "").strip(),
            "unit": str(raw.get("unit") or "").strip(),
            "city": str(raw.get("city") or "").strip(),
            "state": str(raw.get("state") or "").strip(),
            "zip": str(raw.get("zip") or raw.get("postal_code") or "").strip(),
            "country": str(raw.get("country") or "").strip(),
        }

    def _raw_address_text():
        candidates = [
            ext_data.get("borrower_address"),
            ext_data.get("BorrowerAddress"),
            ext_data.get("Address"),
            ext_data.get("address"),
            normalized.get("address"),
        ]
        for candidate in candidates:
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip()
        return ""

    def _is_suspicious_component(value, field):
        if not isinstance(value, str):
            return True
        trimmed = value.strip()
        if not trimmed:
            return True
        if field == "state":
            return len(trimmed) != 2 or not trimmed.isalpha()
        if field == "zip":
            return re.match(r"^\d{5}(?:-\d{4})?$", trimmed) is None
        lowered = trimmed.lower()
        if "," in trimmed or any(ch.isdigit() for ch in trimmed):
            return True
        if field in {"address", "city"} and any(token in lowered for token in ("unit", "apt", "suite", "#")):
            return True
        return False

    def _should_override(field, current, raw_address):
        if _is_empty_value(current):
            return True
        if field == "address" and raw_address:
            if isinstance(current, str) and current.strip().lower() == raw_address.lower():
                return True
        return _is_suspicious_component(current, field)

    for alias, target in BORROWER_INFO_FIELD_ALIASES.items():
        _set_if_empty(target, ext_data.get(alias))

    if _is_empty_value(normalized.get("fullName")):
        first = ext_data.get("FirstName") or ext_data.get("first_name") or ext_data.get("firstName")
        last = ext_data.get("LastName") or ext_data.get("last_name") or ext_data.get("lastName")
        full_name = " ".join(part for part in [first, last] if part).strip()
        _set_if_empty("fullName", full_name)

    if identity:
        identity_name = (getattr(identity, "name", "") or "").strip()
        _set_if_empty("fullName", identity_name)

    parsed_addresses = ext_data.get("parsed_addresses")
    if isinstance(parsed_addresses, str):
        try:
            parsed_addresses = json.loads(parsed_addresses)
        except Exception:
            parsed_addresses = None

    parsed_components = None
    if isinstance(parsed_addresses, dict):
        for label in ("employee_address", "address", "account_holder_address", "borrower_address"):
            parsed_components = _normalize_parsed_address(parsed_addresses.get(label))
            if parsed_components:
                break

    if not parsed_components:
        parsed_components = _normalize_parsed_address(ext_data.get("borrower_address_components"))

    if not parsed_components and isinstance(normalized.get("address"), dict):
        parsed_components = _normalize_parsed_address(normalized.get("address"))

    raw_address_text = _raw_address_text()
    needs_parse = bool(raw_address_text) and (
        not parsed_components
        or _is_suspicious_component(normalized.get("city"), "city")
        or _is_suspicious_component(normalized.get("state"), "state")
        or _is_suspicious_component(normalized.get("zip"), "zip")
    )
    if needs_parse:
        parsed = parse_borrower_address(raw_address_text)
        parsed_components = _normalize_parsed_address(parsed)

    if isinstance(parsed_components, dict):
        normalized["borrower_address_components"] = parsed_components

        def _set_addr_field(key, value):
            if _is_empty_value(value):
                return
            current = normalized.get(key)
            if not _should_override(key, current, raw_address_text):
                return
            normalized[key] = value

        _set_addr_field("address", parsed_components.get("street"))
        _set_addr_field("unit", parsed_components.get("unit"))
        _set_addr_field("city", parsed_components.get("city"))
        _set_addr_field("state", parsed_components.get("state"))
        _set_addr_field("zip", parsed_components.get("zip") or parsed_components.get("postal_code"))
        _set_addr_field("country", parsed_components.get("country"))

    return normalized


def _borrower_matches_identity(borrower, identity):
    if not borrower or not identity:
        return False

    borrower_id = borrower.get("id")
    identity_id = getattr(identity, "id", None)
    if borrower_id and identity_id and str(borrower_id) == str(identity_id):
        return True

    borrower_name = (borrower.get("name") or "").strip()
    identity_name = (getattr(identity, "name", "") or "").strip()
    if not borrower_name or not identity_name:
        return False

    borrower_role = normalize_identity_role(borrower.get("role"))
    identity_role = normalize_identity_role(getattr(identity, "role", ""))

    if _normalize_key(borrower_name, "") != _normalize_key(identity_name, ""):
        return False

    if not borrower_role or borrower_role == "unknown":
        return True
    if not identity_role or identity_role == "unknown":
        return True
    return borrower_role == identity_role


def filter_all_borrowers_by_identities(all_borrowers, identities):
    if not isinstance(all_borrowers, list):
        return []
    identities = [identity for identity in (identities or []) if is_valid_identity_role(getattr(identity, "role", None))]
    if not identities:
        return []
    filtered = []
    for borrower in all_borrowers:
        matched_identity = None
        for identity in identities:
            if _borrower_matches_identity(borrower, identity):
                matched_identity = identity
                break
        if not matched_identity:
            continue
        updated_borrower = dict(borrower)
        updated_borrower["name"] = (matched_identity.name or updated_borrower.get("name") or "").strip()
        updated_borrower["role"] = matched_identity.role
        if getattr(matched_identity, "id", None):
            updated_borrower["id"] = matched_identity.id
        filtered.append(updated_borrower)
    return filtered


def _borrower_info_updates_from_ext(ext_data, identity=None):
    if not isinstance(ext_data, dict):
        return {}

    ext_data = normalize_extracted_borrower_fields(ext_data, identity=identity)
    default_info = model_helpers.get_default_borrower_info_data()
    borrower_info_keys = set(default_info.keys())

    updates = {}
    for key, value in ext_data.items():
        if key in {"identity", "identity_id", "validation_error", "validation_errors"}:
            continue
        if value is None or value == "":
            continue
        if key not in borrower_info_keys:
            continue
        if key in updates:
            continue
        updates[key] = value
    return updates


def _employment_updates_from_ext(ext_data):
    if not isinstance(ext_data, dict):
        return None

    details = ext_data.get("employment_details") or []
    if not isinstance(details, list):
        return None

    address_fields = [
        "employer_name",
        "employer_address",
        "employer_unit",
        "employer_city",
        "employer_state",
        "employer_zip",
        "employer_country",
        "employer_phone",
    ]

    for detail in details:
        if not isinstance(detail, dict):
            continue
        if any(detail.get(field) for field in address_fields):
            return {
                field: detail.get(field, "")
                for field in address_fields
                if detail.get(field)
            }

    return None


def _merge_income_page(existing_income, income_record):
    if not isinstance(existing_income, dict):
        existing_income = {}

    incomes = existing_income.get("incomes", [])
    if not isinstance(incomes, list):
        incomes = []

    match_identity = income_record.get("identity")
    match_role = income_record.get("identity_role")

    def _matches(record):
        if match_identity and record.get("identity") == match_identity:
            return True
        if match_role and record.get("identity_role") == match_role:
            return True
        return False

    merged_incomes = []
    updated = False

    for record in incomes:
        if not updated and _matches(record):
            merged = dict(record)
            merged.update(income_record)
            merged_incomes.append(merged)
            updated = True
        else:
            merged_incomes.append(record)

    if not updated:
        merged_incomes.append(income_record)

    return {
        **existing_income,
        "incomes": merged_incomes,
    }


def _merge_borrower_info_page(existing, updates):
    merged = dict(existing or {})
    address_fields = {"address", "unit", "city", "state", "zip", "country"}
    for key, value in (updates or {}).items():
        current_value = merged.get(key)
        if isinstance(current_value, list):
            if isinstance(value, list):
                merged[key] = current_value + [v for v in value if v not in current_value]
            elif value not in current_value:
                merged[key] = current_value + [value]
            continue
        if key in address_fields and _should_override_address_field(key, current_value, value):
            merged[key] = value
            continue
        if _is_empty_value(current_value):
            merged[key] = value
            continue
        if isinstance(current_value, bool) and isinstance(value, bool) and current_value != value:
            merged[key] = value
    return merged


def update_all_borrowers_from_extracted(all_borrowers, ext_data, identity, form_data=None):
    """
    Merge extracted borrower-info fields into all_borrowers for the matched identity.
    """
    if not isinstance(all_borrowers, list):
        all_borrowers = []

    if not identity or not is_valid_identity_role(getattr(identity, "role", None)):
        return normalize_all_borrowers(all_borrowers, form_data)

    updates = _borrower_info_updates_from_ext(ext_data, identity=identity)
    if not updates:
        return normalize_all_borrowers(all_borrowers, form_data)

    target = None
    for borrower in all_borrowers:
        if _borrower_matches_identity(borrower, identity):
            target = borrower
            break

    if not target:
        target = {
            "id": getattr(identity, "id", None),
            "name": getattr(identity, "name", "") or "",
            "role": getattr(identity, "role", "") or "",
            "borrower_info": {},
        }
        all_borrowers = list(all_borrowers) + [target]

    info = target.get("borrower_info") or target.get("borrowerInfo") or {}
    if not isinstance(info, dict):
        info = {}

    if "borrower-info" in info:
        page_info = info.get("borrower-info") or {}
        if not isinstance(page_info, dict):
            page_info = {}
        merged_page = _merge_borrower_info_page(page_info, updates)
        info = {**info, "borrower-info": merged_page}
    else:
        merged_page = _merge_borrower_info_page(info, updates)
        info = {"borrower-info": merged_page}

    employment_updates = _employment_updates_from_ext(ext_data)
    if employment_updates:
        income_record = {
            "identity": getattr(identity, "id", None),
            "identity_role": getattr(identity, "role", "") or ext_data.get("identity"),
            "income_type": "employment",
            "employment_details": [employment_updates],
        }
        info = {**info, "income": _merge_income_page(info.get("income"), income_record)}

    target["borrower_info"] = info
    target["borrowerInfo"] = info.get("borrower-info", {})

    return normalize_all_borrowers(all_borrowers, form_data)
