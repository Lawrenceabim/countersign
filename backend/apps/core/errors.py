"""Every error answer has one form: "problem details" from RFC 9457.

{
  "type": "about:blank", "title": "Bad Request", "status": 400,
  "code": "invalid",            for programs, and never renamed
  "detail": "...",              for people, and may be reworded
  "fields": {"email": ["..."]}, only if single fields are wrong
  "request_id": "..."           also in the logs and the audit log
}
"""

from http import HTTPStatus
from typing import Any

from django.http import HttpRequest, JsonResponse
from rest_framework import exceptions
from rest_framework.response import Response
from rest_framework.views import exception_handler

from .request_context import current_request_id

CONTENT_TYPE = "application/problem+json"


class Problem(exceptions.APIException):
    """A refusal that isn't about one field."""

    def __init__(self, code: str, detail: str, status: int = HTTPStatus.BAD_REQUEST) -> None:
        super().__init__(detail, code)
        self.status_code = status


def _body(
    status: int, code: str, detail: str, fields: dict[str, list[str]] | None = None
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "type": "about:blank",
        "title": HTTPStatus(status).phrase,
        "status": status,
        "code": code,
        "detail": detail,
        "request_id": current_request_id(),
    }
    if fields:
        body["fields"] = fields
    return body


def _texts(detail: Any) -> list[str]:
    """REST framework nests errors as deeply as the data. A form needs just the sentences."""
    if isinstance(detail, dict):
        detail = list(detail.values())
    if isinstance(detail, list):
        return [text for part in detail for text in _texts(part)]
    return [str(detail)]


def problem_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """For REST framework. None means a mistake in our code, which `server_error` answers."""
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, exceptions.ValidationError):
        fields = dict(exc.detail) if isinstance(exc.detail, dict) else {"": exc.detail}
        general = _texts([fields.pop("", []), fields.pop("non_field_errors", [])])
        body = _body(
            response.status_code,
            "invalid",
            " ".join(general) or "Check the fields that are marked.",
            {str(name): _texts(detail) for name, detail in fields.items()},
        )
    elif isinstance(exc, exceptions.APIException):
        body = _body(response.status_code, str(exc.get_codes()), str(exc.detail))
    else:  # Django's own "not found" and "permission denied"
        code = "not_found" if response.status_code == HTTPStatus.NOT_FOUND else "permission_denied"
        body = _body(response.status_code, code, str(response.data["detail"]))
    response.data = body
    response.content_type = CONTENT_TYPE
    return response


def _answer(status: int, code: str, detail: str) -> JsonResponse:
    return JsonResponse(_body(status, code, detail), status=status, content_type=CONTENT_TYPE)


# For errors outside REST framework. In debug mode, Django shows its own pages for some of them.


def bad_request(request: HttpRequest, exception: Exception) -> JsonResponse:
    return _answer(400, "bad_request", "The server can't read this request.")


def permission_denied(request: HttpRequest, exception: Exception) -> JsonResponse:
    return _answer(403, "permission_denied", "This isn't allowed.")


def not_found(request: HttpRequest, exception: Exception) -> JsonResponse:
    return _answer(404, "not_found", "There is nothing at this address.")


def server_error(request: HttpRequest) -> JsonResponse:
    return _answer(500, "server_error", "Something went wrong on our side.")
