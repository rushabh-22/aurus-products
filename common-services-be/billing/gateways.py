from decimal import Decimal
import socket
import time
import uuid

import requests
from urllib3.util import connection as urllib3_connection


def _force_ipv4_for_outbound_https():
    return socket.AF_INET


urllib3_connection.allowed_gai_family = _force_ipv4_for_outbound_https


STRIPE_RETRYABLE_EXCEPTIONS = (
    requests.exceptions.ConnectionError,
    requests.exceptions.SSLError,
    requests.exceptions.Timeout,
)


class ManualBillingGateway:
    provider = "manual"

    def create_session(self, *, plan, payload, currency):
        return {
            "id": f"manual_{uuid.uuid4().hex}",
            "status": "created",
            "currency": currency,
            "amount": str(payload.get("amount") or plan.base_price or Decimal("0.00")),
        }

    def retrieve_session(self, session_id):
        return {
            "id": session_id,
            "payment_status": "paid",
            "metadata": {},
        }


class StripeBillingGateway:
    provider = "stripe"

    def __init__(self, *, create_url, detail_url, headers):
        self.create_url = create_url
        self.detail_url = detail_url
        self.headers = headers

    def _request(self, method, url, *, idempotency_key=None, **kwargs):
        request_headers = {
            **self.headers,
            "Connection": "close",
        }
        if idempotency_key:
            request_headers["Idempotency-Key"] = idempotency_key

        last_error = None
        for attempt in range(5):
            try:
                if method == "post":
                    stripe_response = requests.post(
                        url,
                        headers=request_headers,
                        timeout=(10, 30),
                        **kwargs,
                    )
                elif method == "get":
                    stripe_response = requests.get(
                        url,
                        headers=request_headers,
                        timeout=(10, 30),
                        **kwargs,
                    )
                else:
                    stripe_response = requests.request(
                        method,
                        url,
                        headers=request_headers,
                        timeout=(10, 30),
                        **kwargs,
                    )
                stripe_response.raise_for_status()
                return stripe_response.json()
            except requests.exceptions.HTTPError:
                raise
            except STRIPE_RETRYABLE_EXCEPTIONS as error:
                last_error = error
                if attempt >= 4:
                    break
                time.sleep(0.5 * (attempt + 1))

        raise last_error

    def create_session(self, *, plan, payload, currency):
        return self._request(
            "post",
            self.create_url,
            data=payload,
            idempotency_key=f"checkout_{uuid.uuid4().hex}",
        )

    def retrieve_session(self, session_id):
        return self._request(
            "get",
            self.detail_url.format(session_id=session_id),
        )
