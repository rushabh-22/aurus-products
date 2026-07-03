import json
import logging
import os
import re
from functools import lru_cache
from typing import Dict, Optional

from openai import OpenAI

logger = logging.getLogger(__name__)
_OPENAI_CLIENT = None


def _get_openai_client() -> Optional[OpenAI]:
    global _OPENAI_CLIENT
    if _OPENAI_CLIENT is not None:
        return _OPENAI_CLIENT
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        logger.warning("OPENAI_API_KEY not found in environment variables")
        return None
    _OPENAI_CLIENT = OpenAI(api_key=api_key)
    return _OPENAI_CLIENT


def parse_us_address(address: str) -> Optional[Dict[str, str]]:
    """
    Best-effort parser for common US address formats such as:
        "123 Main St, Austin, TX 78701"
        "123 Main St Apt 4B, Austin, TX"
    Returns a dict with street, city, state, and postal_code when possible.
    """
    if not address or not isinstance(address, str):
        return None

    # Normalize whitespace and commas
    normalized = " ".join(address.replace("\n", " ").split())

    # Pattern with street, city, state, and optional ZIP
    pattern = re.compile(
        r"""
        ^\s*
        (?P<street>.+?)            # everything up to first comma -> street
        \s*,\s*
        (?P<city>[^,]+?)           # city up to next comma
        \s*,\s*
        (?P<state>[A-Za-z]{2})     # state code
        (?:\s+(?P<zip>\d{5}(?:-\d{4})?))?  # optional ZIP
        \s*$
        """,
        re.VERBOSE,
    )

    match = pattern.match(normalized)
    if match:
        parts = match.groupdict()
        return {
            "street": parts.get("street", "").strip(),
            "city": parts.get("city", "").strip(),
            "state": parts.get("state", "").upper(),
            "postal_code": (parts.get("zip") or "").strip(),
        }

    # Fallback: try splitting by commas if regex fails
    bits = [b.strip() for b in normalized.split(",") if b.strip()]
    if len(bits) == 2:
        street_city = bits[0]
        state_zip = bits[1]

        state = ""
        zip_code = ""
        match = re.match(r"^(?P<state>[A-Za-z]{2})(?:\s+(?P<zip>\d{5}(?:-\d{4})?))?$", state_zip.strip())
        if match:
            state = match.group("state").upper()
            zip_code = (match.group("zip") or "").strip()

        if state:
            tokens = [token for token in street_city.split() if token]
            if len(tokens) >= 2:
                city_prefixes = {
                    "los", "las", "san", "santa", "saint", "st", "new",
                    "fort", "ft", "mount", "mt", "north", "south", "east", "west",
                }
                if tokens[-2].lower() in city_prefixes:
                    city_tokens = tokens[-2:]
                    street_tokens = tokens[:-2]
                else:
                    city_tokens = tokens[-1:]
                    street_tokens = tokens[:-1]

                street = " ".join(street_tokens).strip()
                city = " ".join(city_tokens).strip()
                if street and city:
                    return {
                        "street": street,
                        "city": city,
                        "state": state,
                        "postal_code": zip_code,
                    }

    if len(bits) >= 3:
        street = bits[0]
        city = bits[1]
        state_zip = bits[2].split()
        state = state_zip[0] if state_zip else ""
        zip_code = state_zip[1] if len(state_zip) > 1 else ""
        return {
            "street": street,
            "city": city,
            "state": state.upper(),
            "postal_code": zip_code,
        }

    # If parsing fails, return None so caller can continue gracefully
    return None


def parse_employer_address(address: str) -> Optional[Dict[str, str]]:
    """
    Parse employer addresses using an LLM.
    Returns a dict with street, unit, city, state, postal_code, and country when possible.
    """
    if not address or not isinstance(address, str):
        return None
    address = address.strip()
    if not address:
        return None
    cached = _parse_employer_address_cached(address)
    return dict(cached) if cached else None


@lru_cache(maxsize=512)
def _parse_employer_address_cached(address: str) -> Optional[Dict[str, str]]:
    if not address or not isinstance(address, str):
        return None

    client = _get_openai_client()
    if not client:
        return None

    system_prompt = """
You are an address normalization and parsing expert.
Return only JSON with exactly these fields:
{
  "unit": "<string or empty>",
  "address": "<street address, without unit>",
  "city": "<city in normal case>",
  "state": "<2-letter state code in uppercase>",
  "country": "USA",
  "zip": "<5-digit ZIP code, or empty if missing>"
}
Rules:
- Extract apartment/suite/unit/floor/building identifiers into "unit".
- If any component is missing, leave it as an empty string.
- Do not include any text outside the JSON.
"""

    user_prompt = f"Parse the following US address string:\n{address}"

    try:
        response = client.chat.completions.create(
            model=os.getenv("OPENAI_ADDRESS_PARSER_MODEL", "gpt-4o-mini"),
            messages=[
                {"role": "system", "content": system_prompt.strip()},
                {"role": "user", "content": user_prompt.strip()},
            ],
            response_format={"type": "json_object"},
            temperature=0,
            max_completion_tokens=512,
        )
    except Exception as exc:
        logger.error("Error parsing employer address: %s", exc)
        return None

    content = response.choices[0].message.content if response.choices else None
    logger.info("LLM employer address parse", extra={"raw_address": address, "llm_response": content})
    return _normalize_llm_address_response(content)


def parse_borrower_address(address: str) -> Optional[Dict[str, str]]:
    """
    Parse borrower addresses using the same LLM-based address normalization.
    """
    return parse_employer_address(address)


def _normalize_llm_address_response(content: Optional[str]) -> Optional[Dict[str, str]]:
    if not content:
        return None
    try:
        data = json.loads(content)
    except (TypeError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict):
        return None
    return {
        "street": str(data.get("address") or data.get("street") or "").strip(),
        "unit": str(data.get("unit") or "").strip(),
        "city": str(data.get("city") or "").strip(),
        "state": str(data.get("state") or "").strip(),
        "postal_code": str(data.get("zip") or data.get("postal_code") or "").strip(),
        "country": str(data.get("country") or "").strip(),
    }
