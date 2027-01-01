from typing import Any

from django.conf import settings
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import PermissionDenied
from rest_framework.request import Request


class CookieSession(SessionAuthentication):
    """Django's session, with two changes to what REST framework does by default.

    Every change needs a CSRF token, also when nobody is signed in. Otherwise another site
    could sign a visitor in to the attacker's account.
    A missing session answers 401 and not 403, so the site knows when to ask for a password.
    """

    def authenticate(self, request: Request) -> tuple[Any, None] | None:
        self.enforce_csrf(request)
        user = getattr(request._request, "user", None)
        if user is None or not user.is_active:
            return None
        return (user, None)

    def enforce_csrf(self, request: Request) -> None:
        try:
            super().enforce_csrf(request)
        except PermissionDenied as error:
            # Its own code, because the site can fix this by itself.
            raise PermissionDenied(str(error.detail), code="csrf_failed") from None

    def authenticate_header(self, request: Request) -> str:
        return "Session"


class CookieSessionDescription(OpenApiAuthenticationExtension):  # type: ignore[no-untyped-call]
    """For the description of the API in openapi.yaml."""

    target_class = CookieSession
    name = "session"

    def get_security_definition(self, auto_schema: Any) -> dict[str, str]:
        return {"type": "apiKey", "in": "cookie", "name": settings.SESSION_COOKIE_NAME}
