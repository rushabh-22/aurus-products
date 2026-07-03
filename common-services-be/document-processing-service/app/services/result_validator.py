import re
from datetime import datetime


def normalize_result_for_schema(result, schema, raw_result_data=None):
    if not schema or not isinstance(schema, dict):
        return result or {}

    raw_fields = _extract_raw_document_fields(raw_result_data)
    return _normalize_object(
        result if isinstance(result, dict) else {},
        schema,
        raw_fields,
    )


def validate_results(result, schema):
    validation_errors = []

    def validate_value_type(value, expected_type, field_path):
        if value is None:
            return True, value

        if expected_type == "string":
            if not isinstance(value, str):
                validation_errors.append(
                    {
                        "type": "format",
                        "data": f"Field '{field_path}' should be a string, got {type(value).__name__}",
                    }
                )
                return False, str(value) if value is not None else None
            return True, value

        if expected_type == "date":
            if not isinstance(value, str):
                validation_errors.append(
                    {
                        "type": "format",
                        "data": f"Field '{field_path}' should be a date string, got {type(value).__name__}",
                    }
                )
                return False, None
            standardized = _standardize_date(value)
            if standardized:
                return True, standardized
            return False, value

        if expected_type in {"float", "number", "money"}:
            if isinstance(value, str) and value.strip() == "":
                return True, None
            try:
                if isinstance(value, (float, int)):
                    return True, float(value)
                if expected_type == "money" and isinstance(value, str):
                    cleaned_value = re.sub(r"[^\d.,\-+]", "", value.strip())
                    if "," in cleaned_value and "." in cleaned_value:
                        if cleaned_value.rfind(",") > cleaned_value.rfind("."):
                            cleaned_value = cleaned_value.replace(".", "").replace(",", ".")
                        else:
                            cleaned_value = cleaned_value.replace(",", "")
                    elif "," in cleaned_value:
                        comma_parts = cleaned_value.split(",")
                        if len(comma_parts) == 2 and len(comma_parts[1]) <= 2:
                            cleaned_value = cleaned_value.replace(",", ".")
                        else:
                            cleaned_value = cleaned_value.replace(",", "")
                    return True, float(cleaned_value)
                return True, float(value)
            except (TypeError, ValueError):
                validation_errors.append(
                    {
                        "type": "format",
                        "data": f"Field '{field_path}' should be a number, got: {value}",
                    }
                )
                return False, None

        if expected_type == "integer":
            try:
                if isinstance(value, int):
                    return True, value
                if isinstance(value, float):
                    return True, int(value)
                return True, int(value)
            except (TypeError, ValueError):
                validation_errors.append(
                    {
                        "type": "format",
                        "data": f"Field '{field_path}' should be an integer, got: {value}",
                    }
                )
                return False, 0

        if expected_type == "boolean":
            if isinstance(value, bool):
                return True, value
            if isinstance(value, str):
                lowered = value.lower()
                if lowered in {"true", "yes", "1", "t", "y"}:
                    return True, True
                if lowered in {"false", "no", "0", "f", "n", ""}:
                    return True, False
            validation_errors.append(
                {
                    "type": "format",
                    "data": f"Field '{field_path}' should be a boolean, got: {value}",
                }
            )
            return False, False

        if expected_type == "object":
            if not isinstance(value, dict):
                validation_errors.append(
                    {
                        "type": "format",
                        "data": f"Field '{field_path}' should be an object, got {type(value).__name__}",
                    }
                )
                return False, {}
            return True, value

        if expected_type == "list":
            if not isinstance(value, list):
                validation_errors.append(
                    {
                        "type": "format",
                        "data": f"Field '{field_path}' should be a list, got {type(value).__name__}",
                    }
                )
                return False, []
            return True, value

        return True, value

    def validate_list(items, item_schema, field_path):
        if not items:
            return []

        validated_items = []
        for index, item in enumerate(items):
            item_path = f"{field_path}[{index}]"
            if item_schema.get("type") == "object":
                validated_items.append(validate_object(item, item_schema, item_path))
                continue
            _is_valid, validated_value = validate_value_type(item, item_schema.get("type", "string"), item_path)
            validated_items.append(validated_value)
        return validated_items

    def validate_object(obj, obj_schema, path=""):
        original_obj = obj if isinstance(obj, dict) else {}
        validated_obj = original_obj.copy()
        schema_fields = {field["name"]: field for field in obj_schema.get("fields", [])}

        for field_name, field_info in schema_fields.items():
            field_type = field_info.get("type")
            is_required = field_info.get("required", False)
            display_name = field_info.get("display", field_name)
            full_field_path = f"{path}.{display_name}" if path else display_name

            if field_name not in validated_obj:
                validated_obj[field_name] = [] if field_type == "list" else None
                if is_required:
                    validation_errors.append(
                        {
                            "type": "missing_data",
                            "data": f"Required field '{full_field_path}' is missing from the result",
                        }
                    )

        keys_to_remove = []
        for key in list(validated_obj.keys()):
            if key not in schema_fields:
                keys_to_remove.append(key)
        for key in keys_to_remove:
            validated_obj.pop(key)

        for field_name, field_info in schema_fields.items():
            field_type = field_info.get("type")
            is_required = field_info.get("required", False)
            value = validated_obj.get(field_name)
            display_name = field_info.get("display", field_name)
            full_field_path = f"{path}.{display_name}" if path else display_name

            if is_required and field_name in original_obj and (value is None or value == "" or (field_type == "list" and not value)):
                validation_errors.append(
                    {
                        "type": "missing_data",
                        "data": f"Required field '{full_field_path}' is empty",
                    }
                )

            if value is None:
                continue

            if field_type == "object" and "fields" in field_info:
                validated_obj[field_name] = validate_object(value, field_info, full_field_path)
            elif field_type == "list":
                if "item_schema" in field_info:
                    validated_obj[field_name] = validate_list(value, field_info["item_schema"], full_field_path)
                else:
                    _is_valid, validated_value = validate_value_type(value, "list", full_field_path)
                    validated_obj[field_name] = validated_value
            else:
                _is_valid, validated_value = validate_value_type(value, field_type, full_field_path)
                validated_obj[field_name] = validated_value

        return validated_obj

    validated_result = validate_object(result or {}, schema or {})
    return validated_result, validation_errors


def _extract_raw_document_fields(raw_result_data):
    if not isinstance(raw_result_data, dict):
        return {}

    analyze_result = raw_result_data.get("analyzeResult")
    if isinstance(analyze_result, dict):
        documents = analyze_result.get("documents") or []
        if documents and isinstance(documents[0], dict):
            fields = documents[0].get("fields")
            if isinstance(fields, dict):
                return fields

    documents = raw_result_data.get("documents") or []
    if documents and isinstance(documents[0], dict):
        fields = documents[0].get("fields")
        if isinstance(fields, dict):
            return fields

    return {}


def _normalize_object(value, schema, raw_fields):
    fields = schema.get("fields", []) if isinstance(schema, dict) else []
    source = value if isinstance(value, dict) else {}
    raw_source = raw_fields if isinstance(raw_fields, dict) else {}
    normalized = {}

    for field in fields:
        field_name = field.get("name")
        if not field_name:
            continue
        normalized[field_name] = _normalize_field_value(
            source.get(field_name),
            field,
            raw_source.get(field_name),
            source,
        )

    return normalized


def _normalize_field_value(value, field, raw_field, sibling_values):
    field_type = field.get("type", "string")

    if field_type == "object":
        object_value = value
        if (
            field.get("unwrap_singleton_array")
            and isinstance(object_value, list)
            and len(object_value) == 1
            and isinstance(object_value[0], dict)
        ):
            object_value = object_value[0]

        raw_object = {}
        if isinstance(raw_field, dict):
            if raw_field.get("type") == "object" and isinstance(raw_field.get("valueObject"), dict):
                raw_object = raw_field.get("valueObject") or {}
            elif field.get("unwrap_singleton_array") and raw_field.get("type") == "array":
                raw_items = raw_field.get("valueArray") or []
                if (
                    len(raw_items) == 1
                    and isinstance(raw_items[0], dict)
                    and raw_items[0].get("type") == "object"
                    and isinstance(raw_items[0].get("valueObject"), dict)
                ):
                    raw_object = raw_items[0].get("valueObject") or {}

        return _normalize_object(object_value, field, raw_object)

    if field_type == "list":
        item_schema = field.get("item_schema") or {}
        items = value if isinstance(value, list) else []
        raw_items = raw_field.get("valueArray") if isinstance(raw_field, dict) and raw_field.get("type") == "array" else []

        if item_schema.get("type") == "object":
            normalized_items = []
            total_items = max(len(items), len(raw_items))
            for index in range(total_items):
                item_value = items[index] if index < len(items) and isinstance(items[index], dict) else {}
                raw_item = raw_items[index] if index < len(raw_items) and isinstance(raw_items[index], dict) else {}
                raw_object = raw_item.get("valueObject") if raw_item.get("type") == "object" else {}
                normalized_item = _normalize_object(
                    item_value,
                    item_schema,
                    raw_object if isinstance(raw_object, dict) else {},
                )
                if _has_value(normalized_item):
                    normalized_items.append(normalized_item)
            return normalized_items

        normalized_items = []
        total_items = max(len(items), len(raw_items))
        for index in range(total_items):
            item_value = items[index] if index < len(items) else None
            raw_item = raw_items[index] if index < len(raw_items) else None
            normalized_items.append(_normalize_scalar_value(item_value, item_schema, raw_item, {}))
        return normalized_items

    return _normalize_scalar_value(value, field, raw_field, sibling_values)


def _normalize_scalar_value(value, field, raw_field, sibling_values):
    normalized = value
    fallback_field = str(field.get("fallback_field") or "").strip()

    if isinstance(normalized, dict) and "value" in normalized:
        normalized = normalized.get("value")

    if not _has_value(normalized):
        if fallback_field and isinstance(sibling_values, dict):
            normalized = sibling_values.get(fallback_field)

    if not _has_value(normalized):
        normalized = _extract_raw_scalar(raw_field)

    if normalized is None:
        return None

    if isinstance(normalized, bool):
        return normalized

    if isinstance(normalized, (int, float)):
        return normalized

    if isinstance(normalized, list):
        if len(normalized) == 1:
            return _normalize_scalar_value(normalized[0], field, raw_field, sibling_values)
        return normalized

    if isinstance(normalized, dict):
        return normalized

    text = str(normalized).strip()
    text = _strip_prefixes(text, field.get("strip_prefixes") or [])
    text = _apply_extract_pattern(text, field.get("extract_pattern"))
    text = text.strip()
    if text:
        return text

    if fallback_field and isinstance(sibling_values, dict):
        fallback_value = sibling_values.get(fallback_field)
        if _has_value(fallback_value):
            fallback_field_config = dict(field)
            fallback_field_config.pop("fallback_field", None)
            return _normalize_scalar_value(fallback_value, fallback_field_config, None, sibling_values)

    return None


def _extract_raw_scalar(raw_field):
    if not isinstance(raw_field, dict):
        return raw_field

    for key in ("valueString", "content", "valuePhoneNumber", "valueDate"):
        value = raw_field.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()

    for key in ("valueNumber", "valueInteger"):
        value = raw_field.get(key)
        if value is not None:
            return value

    for key, value in raw_field.items():
        if not key.startswith("value"):
            continue
        if isinstance(value, (str, int, float, bool)) and value not in {"", None}:
            return value

    return None


def _strip_prefixes(value, prefixes):
    text = str(value or "")
    for prefix in prefixes:
        if not prefix:
            continue
        pattern = r"^\s*" + re.escape(str(prefix)) + r"[\s:.-]*"
        text = re.sub(pattern, "", text, flags=re.IGNORECASE).strip()
    return text


def _apply_extract_pattern(value, pattern):
    if not pattern:
        return value

    match = re.search(pattern, str(value or ""))
    if not match:
        return value

    if match.groups():
        for group in match.groups():
            if group:
                return group
    return match.group(0)


def _has_value(value):
    if value is None:
        return False
    if isinstance(value, str):
        return value.strip() != ""
    if isinstance(value, (list, tuple, set)):
        return any(_has_value(item) for item in value)
    if isinstance(value, dict):
        return any(_has_value(item) for item in value.values())
    return True


def _standardize_date(date_str):
    if not isinstance(date_str, str):
        return None

    date_formats = [
        "%m/%d/%Y",
        "%m-%d-%Y",
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
        "%b %d %Y",
        "%B %d %Y",
        "%Y%m%d",
        "%m/%d",
    ]

    for fmt in date_formats:
        try:
            parsed_date = datetime.strptime(date_str, fmt)
            if fmt == "%m/%d":
                current_year = datetime.now().year
                return f"{current_year}-{parsed_date.month:02d}-{parsed_date.day:02d}"
            return parsed_date.strftime("%Y-%m-%d")
        except ValueError:
            continue

    if re.match(r"^\d{6}$", date_str):
        try:
            yy = int(date_str[0:2])
            mm = int(date_str[2:4])
            dd = int(date_str[4:6])
            if 1 <= mm <= 12 and 1 <= dd <= 31:
                current_year = datetime.now().year
                century = 1900 if yy > current_year % 100 else 2000
                year = century + yy
                return f"{year:04d}-{mm:02d}-{dd:02d}"
        except Exception:
            return None

    return None
