import os
import logging
from datetime import date
import json
from openai import AsyncOpenAI
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

class SalaryCalculator:
    def __init__(self):
        api_key = os.getenv("OPENAI_API_KEY")
        self.client = AsyncOpenAI(api_key=api_key) if api_key else None
        if not api_key:
            logger.warning("OPENAI_API_KEY not found in environment variables")

    async def calculate_salary(
        self, 
        paystub_data: Dict[str, Any],
        stale_threshold_days: int = 45
    ) -> Dict[str, Any]:
        """
        Calculate annual base salary from paystub data using OpenAI.
        
        Args:
            paystub_data: Extracted paystub JSON
            current_date: ISO string date (defaults to today if not provided)
            stale_threshold_days: threshold for stale check
        
        Returns:
            Dict with salary calculation result (strict JSON)
        """
        try:
            if self.client is None:
                return json.dumps(
                    {
                        "annual_base_salary": None,
                        "pay_frequency_used": None,
                        "base_components_used": {
                            "base_rate": None,
                            "period_regular_amount": None,
                            "standard_hours_per_week": None,
                            "pay_period_end_date": None,
                        },
                        "stale": None,
                        "explanation": [
                            "OPENAI API key is not configured.",
                            "Salary calculation was skipped in local mode.",
                        ],
                    }
                )

            current_date = date.today().isoformat()

            system_prompt = """
You are a payroll extraction expert. Read the provided paystub text and return the employee’s annual base salary (salary for base compensation only), plus a crisp two-line explanation of how you calculated it. Follow the rules and output format exactly.

What to extract (in priority order)

Use any explicit annual base salary field if present (e.g., “Annual Salary”, “Annual Base Pay”).

Else, use base rate + pay frequency multipliers:

Weekly × 52
Biweekly × 26
Semimonthly × 24
Monthly × 12

If only a period regular/base amount is shown, annualize it using the pay period frequency (same multipliers as above).

If only an hourly base rate is present, compute weekly base as: hourly_rate × standard_hours_per_week.
Standard hours per week = the paystub’s stated standard/regular hours if present; otherwise 40.
Then annualize via Weekly × 52.

What to EXCLUDE from “base”
Exclude overtime, double-time, shift diff, holiday, vacation/PTO payouts, bonuses, commissions, allowances, imputed income, employer credits, reimbursements, or any non-base “premium” earnings. Prefer fields labeled “Base”, “Salary”, or “Regular” (non-premium) earnings.

Pay period & staleness
Identify the pay period end date (or payment date if end date missing).
Compare it to CURRENT_DATE (provided by the calling app).
Set stale=true if the end date is older than STALE_THRESHOLD_DAYS (default 45 days unless the calling app provides a different threshold).

Output
Return only this JSON:
{
  "annual_base_salary": <number>,           
  "pay_frequency_used": "<weekly|biweekly|semimonthly|monthly|hourly_annualized|explicit_annual>",
  "base_components_used": {
    "base_rate": "<string or null>",        
    "period_regular_amount": "<string or null>",
    "standard_hours_per_week": <number or null>,
    "pay_period_end_date": "<YYYY-MM-DD or null>"
  },
  "stale": <true|false>,
  "explanation": [
    "<Line 1>",
    "<Line 2>"
  ]
}

Further instructions:
- Round money to 2 decimals.
- When multiple candidate fields exist, choose the most base-like and most recent.
- If ambiguous, pick the most conservative base figure and say so in Line 2.
- Do not include any text outside the JSON.
"""

            user_prompt = f"""
Paystub data:
{paystub_data}

CURRENT_DATE: {current_date}
STALE_THRESHOLD_DAYS: {stale_threshold_days}
"""

            messages = [
                {"role": "system", "content": system_prompt.strip()},
                {"role": "user", "content": user_prompt.strip()}
            ]

            response = await self.client.chat.completions.create(
                model="gpt-4o-mini",
                messages=messages,
                response_format={"type": "json_object"},
                temperature=0.2,
                max_completion_tokens=1024,
                top_p=1,
                frequency_penalty=0,
                presence_penalty=0,
            )

            # Extract JSON response
            result = response.choices[0].message.content
            # Add function to extract the data from the result similar to the classifier.
            return result

        except Exception as e:
            logger.error(f"Error in salary calculation: {str(e)}")
            return json.dumps(
                {
                    "annual_base_salary": None,
                    "pay_frequency_used": None,
                    "base_components_used": {
                        "base_rate": None,
                        "period_regular_amount": None,
                        "standard_hours_per_week": None,
                        "pay_period_end_date": None,
                    },
                    "stale": None,
                    "explanation": ["Error occurred", str(e)],
                }
            )
