"""What we know about the current request. The audit log and every log line use it."""

import logging
import time
from collections.abc import Callable
from contextvars import ContextVar
from uuid import UUID, uuid4

from django.http import HttpRequest, HttpResponse

logger = logging.getLogger(__name__)

_current: ContextVar[dict[str, UUID] | None] = ContextVar("request", default=None)


def current_request_id() -> UUID | None:
    """None outside a request, for example in a command."""
    return current_context().get("request_id")


def current_context() -> dict[str, UUID]:
    return _current.get() or {}


def note(**ids: UUID) -> None:
    """Add who and where, once that is known. Only IDs, because log lines carry all of it."""
    if (context := _current.get()) is not None:
        context.update(ids)


class RequestContext:
    """Numbers each request and writes one log line about it.

    It always makes a new number. One sent by a visitor could be a copy of somebody else's.
    """

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        request_id = uuid4()
        token = _current.set({"request_id": request_id})
        start = time.monotonic()
        try:
            response = self.get_response(request)
            self._log(request, response, time.monotonic() - start)
        finally:
            _current.reset(token)
        response["X-Request-ID"] = str(request_id)
        return response

    def _log(self, request: HttpRequest, response: HttpResponse, seconds: float) -> None:
        # The pattern and not the address, because people paste anything into an address.
        match = request.resolver_match
        if match and match.url_name == "health" and response.status_code == 200:
            return  # every few seconds, for ever
        logger.log(
            logging.ERROR if response.status_code >= 500 else logging.INFO,
            "request",
            extra={
                "method": request.method,
                "route": match.route if match else None,
                "status": response.status_code,
                "duration_ms": round(seconds * 1000),
            },
        )
