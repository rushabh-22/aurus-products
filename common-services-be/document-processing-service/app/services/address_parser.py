import os
import logging
from openai import AsyncOpenAI
from typing import Dict, Any

logger = logging.getLogger(__name__)

class AddressParser:
    def __init__(self):
        api_key = os.getenv("OPENAI_API_KEY")
        self.client = AsyncOpenAI(api_key=api_key) if api_key else None
        if not api_key:
            logger.warning("OPENAI_API_KEY not found in environment variables")

    async def parse_address(self, raw_address: str) -> Dict[str, Any]:
        """
        Parse a US address string into structured fields.

        Args:
            raw_address: raw address string (may contain extra fields, uppercase, newlines, etc.)

        Returns:
            Dict with structured address JSON
        """
        try:
            if self.client is None:
                return {
                    "unit": "",
                    "address": "",
                    "city": "",
                    "state": "",
                    "country": "USA",
                    "zip": "",
                }

            system_prompt = """
You are an address normalization and parsing expert. 
Your job is to take a raw US address string and output it as structured JSON.

Rules:
- Always return a JSON object with exactly these fields:
  {
    "unit": "<string or empty>",
    "address": "<street address, without unit>",
    "city": "<city in normal case>",
    "state": "<2-letter state code in uppercase>",
    "country": "USA",
    "zip": "<5-digit ZIP code, or empty if missing>"
  }

- Normalize casing:
  * City and address fields should be in title case (e.g., "Pleasanton", "Owens Dr").
  * State should always be uppercase (e.g., "CA").
  * Country should always be "USA".
- If any component is missing, leave it as an empty string.
- Extract apartment/suite/unit/floor/building identifiers into "unit".
- Do not include extra fields or explanations.
- Always output only JSON and nothing else.
"""

            user_prompt = f"Parse the following US address string:\n{raw_address}"

            messages = [
                {"role": "system", "content": system_prompt.strip()},
                {"role": "user", "content": user_prompt.strip()},
            ]

            response = await self.client.chat.completions.create(
                model="gpt-4o-mini",
                messages=messages,
                response_format={"type": "json_object"},
                temperature=0,
                max_completion_tokens=512,
            )

            return response.choices[0].message.content

        except Exception as e:
            logger.error(f"Error parsing address: {str(e)}")
            return {
                "unit": "",
                "address": "",
                "city": "",
                "state": "",
                "country": "USA",
                "zip": "",
            }
