import logging
import time

logger = logging.getLogger("request_timing")


class RequestTimingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        start = time.monotonic()
        response = self.get_response(request)
        duration_ms = (time.monotonic() - start) * 1000.0
        response["X-Response-Time-ms"] = f"{duration_ms:.2f}"

        if duration_ms >= 500:
            logger.warning(
                "Slow request",
                extra={
                    "path": request.path,
                    "method": request.method,
                    "duration_ms": round(duration_ms, 2),
                },
            )
        return response
