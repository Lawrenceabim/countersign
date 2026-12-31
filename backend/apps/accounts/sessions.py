"""Where sessions are stored, and when they end."""

import time
from collections.abc import Callable
from typing import Any

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout
from django.contrib.sessions.backends.db import SessionStore as DatabaseStore
from django.http import HttpRequest, HttpResponse

from apps.core.request_context import note

from .models import Session, User

SIGNED_IN_AT = "signed_in_at"
SEEN_AT = "seen_at"
# Writing on every request would cost a database write each time.
SEEN_EVERY_SECONDS = 300


class SessionStore(DatabaseStore):
    @classmethod
    def get_model_class(cls) -> type[Session]:
        return Session

    def create_model_instance(self, data: dict[str, Any]) -> Any:
        session: Any = super().create_model_instance(data)
        session.user_id = data.get(SESSION_KEY)
        return session


class SessionLimits:
    """Ends a session a fixed time after sign-in, however busy it is.

    Django ends idle sessions itself through SESSION_COOKIE_AGE, once their last use is saved here.
    """

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if request.user.is_authenticated:
            now = int(time.time())
            # A session without a start time was not made by our sign-in, so it is not trusted.
            if now - request.session.get(SIGNED_IN_AT, 0) >= settings.SESSION_ABSOLUTE_AGE:
                logout(request)
            elif now - request.session.get(SEEN_AT, 0) >= SEEN_EVERY_SECONDS:
                request.session[SEEN_AT] = now
        if request.user.is_authenticated:
            note(user_id=request.user.pk)
        return self.get_response(request)


def end_sessions(user: User, keep: str | None = None) -> int:
    """Sign a person out everywhere at once, except in the session `keep`."""
    sessions = Session.objects.filter(user=user)
    if keep:
        sessions = sessions.exclude(session_key=keep)
    count, _ = sessions.delete()
    return count
