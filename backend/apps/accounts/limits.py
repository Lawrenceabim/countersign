"""Slows down password guessing. It counts in PostgreSQL, so that all servers share one count."""

import ipaddress
from dataclasses import dataclass
from datetime import timedelta

from django.conf import settings
from django.http import HttpRequest
from django.utils import timezone
from django.utils.crypto import salted_hmac

from .models import SignInAttempt, clean_email

WINDOW = timedelta(minutes=15)


@dataclass(frozen=True)
class Limit:
    kind: str
    value: str
    most: int

    @property
    def key(self) -> str:
        digest = salted_hmac(f"sign-in:{self.kind}", self.value, algorithm="sha256")
        return digest.hexdigest()


def client_address(request: HttpRequest) -> str:
    """The visitor's address. Only entries that our own proxies added are believed."""
    direct = str(request.META.get("REMOTE_ADDR", ""))
    proxies = settings.TRUSTED_PROXIES
    chain = [part.strip() for part in request.headers.get("X-Forwarded-For", "").split(",")]
    if proxies < 1 or len(chain) < proxies:
        return direct
    try:
        address = ipaddress.ip_address(chain[-proxies])
    except ValueError:
        return direct
    if address.version == 6:
        # One customer usually gets a whole /64 network, so it counts as one visitor.
        return str(ipaddress.ip_network((address, 64), strict=False))
    return str(address)


def sign_in_limits(email: str, address: str) -> list[Limit]:
    """The first limit stops one guesser, the second many at once, the third a list of accounts.

    The second is higher, because a stranger can use it to lock somebody out for 15 minutes.
    """
    email = clean_email(email)
    return [
        Limit("account and address", f"{email}\n{address}", 5),
        Limit("account", email, 30),
        Limit("address", address, 60),
    ]


def password_change_limits(user_id: str) -> list[Limit]:
    return [Limit("password change", user_id, 5)]


def demo_limits(address: str) -> list[Limit]:
    """Nothing is secret there, but each visit stores a session."""
    return [Limit("demo", address, 20)]


def seconds_to_wait(limits: list[Limit]) -> int:
    """Count one attempt and say how long to wait. 0 means that the password may be checked.

    The attempt is saved before the counting, so parallel requests can't slip under a limit.
    A refused attempt is removed again. Otherwise one visitor who keeps trying after their own
    limit would also fill the limit of the whole account and lock its owner out.
    """
    now = timezone.now()
    SignInAttempt.objects.filter(at__lt=now - WINDOW).delete()
    mine = SignInAttempt.objects.bulk_create([SignInAttempt(key=limit.key) for limit in limits])
    wait = 0
    for limit in limits:
        attempts = SignInAttempt.objects.filter(key=limit.key, at__gt=now - WINDOW)
        times = list(attempts.order_by("-at").values_list("at", flat=True)[: limit.most + 1])
        if len(times) > limit.most:
            opens = times[-1] + WINDOW
            wait = max(wait, int((opens - now).total_seconds()) + 1)
    if wait:
        SignInAttempt.objects.filter(pk__in=[attempt.pk for attempt in mine]).delete()
    return wait


def forget(limits: list[Limit]) -> None:
    """After a correct password, one person's earlier typing mistakes no longer count."""
    SignInAttempt.objects.filter(key=limits[0].key).delete()
