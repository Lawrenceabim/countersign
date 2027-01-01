import logging
import time

from django.contrib.auth import authenticate, login, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from apps.audit.services import Event, record_for_account
from apps.core.request_context import note

from .limits import (
    client_address,
    demo_limits,
    forget,
    password_change_limits,
    seconds_to_wait,
    sign_in_limits,
)
from .models import Session, User
from .sessions import SEEN_AT, SIGNED_IN_AT, end_sessions

logger = logging.getLogger(__name__)


class TooManyAttempts(Exception):
    def __init__(self, seconds: int) -> None:
        super().__init__(f"Wait {seconds} seconds")
        self.seconds = seconds


class WrongPassword(Exception):
    """Also raised for an unknown address and a closed account, so nobody can tell them apart."""


def _new_session(request: HttpRequest, user: User) -> None:
    request.session.flush()
    login(request, user)
    Session.objects.filter(expire_date__lt=timezone.now()).delete()
    request.session[SIGNED_IN_AT] = request.session[SEEN_AT] = int(time.time())


@transaction.atomic
def start_session(request: HttpRequest, user: User) -> None:
    """Sign in someone whose identity has just been proved."""
    # Django keeps the old key when the same person signs in again. A new one makes a copy of
    # the old key worthless.
    _new_session(request, user)
    record_for_account(Event.ACCOUNT_SIGNED_IN, user)
    note(user_id=user.pk)
    logger.info("Signed in")


def sign_in(request: HttpRequest, email: str, password: str) -> User:
    limits = sign_in_limits(email, client_address(request))
    if wait := seconds_to_wait(limits):
        logger.warning("Sign-in refused: too many attempts")
        raise TooManyAttempts(wait)
    # Django hashes a password for an unknown address too, so both take the same time.
    user = authenticate(request, username=email, password=password)
    if not isinstance(user, User):
        raise WrongPassword
    forget(limits)
    start_session(request, user)
    return user


def open_demo(request: HttpRequest) -> User:
    """Let a visitor in without a password. `CookieSession` refuses every change they try.

    It leaves no entry in the audit log of the demo, or visits would soon be all that it shows.
    """
    user = User.objects.get(is_demo=True, is_active=True)
    if wait := seconds_to_wait(demo_limits(client_address(request))):
        raise TooManyAttempts(wait)
    with transaction.atomic():
        _new_session(request, user)
    logger.info("Opened the demo")
    return user


def change_password(request: HttpRequest, user: User, current: str, new: str) -> None:
    """Change it and sign out every other session, because one of them may be the reason."""
    limits = password_change_limits(str(user.pk))
    if wait := seconds_to_wait(limits):
        raise TooManyAttempts(wait)
    if not user.check_password(current):
        raise WrongPassword
    forget(limits)
    if current == new:
        raise ValidationError("Choose a password that differs from the current one.")
    validate_password(new, user)
    with transaction.atomic():
        user.set_password(new)
        user.save(update_fields=["password"])
        end_sessions(user, keep=request.session.session_key)
        update_session_auth_hash(request, user)
        record_for_account(Event.ACCOUNT_PASSWORD_CHANGED, user)
    logger.info("Password changed")
