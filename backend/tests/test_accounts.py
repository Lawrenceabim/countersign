from datetime import timedelta
from io import StringIO
from typing import Any

import pytest
from django.contrib.auth.hashers import identify_hasher
from django.core.management import CommandError, call_command
from django.db import IntegrityError
from django.test import Client, RequestFactory, override_settings
from django.urls import get_resolver
from django.utils import timezone

from apps.accounts import limits
from apps.accounts.models import Session, SignInAttempt, User

pytestmark = pytest.mark.django_db

SESSION = "/api/v1/session"
OTHERS = "/api/v1/session/others"
PASSWORD_URL = "/api/v1/account/password"
PASSWORD = "correct horse battery"
NEW = "a different long phrase"


@pytest.fixture
def user() -> User:
    return User.objects.create_user("Mara@Example.com", "Mara Lindqvist", PASSWORD)


def sign_in(client: Client, email: str = "mara@example.com", password: str = PASSWORD) -> Any:
    return client.post(
        SESSION, {"email": email, "password": password}, content_type="application/json"
    )


def who(client: Client) -> Any:
    return client.get(SESSION).json()["user"]


def change(client: Client, current: str, new: str) -> Any:
    return client.put(
        PASSWORD_URL,
        {"current_password": current, "new_password": new},
        content_type="application/json",
    )


# --- accounts


def test_passwords_are_stored_with_argon2id(user: User) -> None:
    assert identify_hasher(user.password).algorithm == "argon2"
    assert user.password.startswith("argon2$argon2id$")


def test_one_address_is_one_account(user: User) -> None:
    with pytest.raises(IntegrityError):
        User.objects.create_user("MARA@example.com ", "Somebody else", PASSWORD)


def test_the_database_refuses_an_address_with_capitals(user: User) -> None:
    with pytest.raises(IntegrityError):
        User.objects.filter(pk=user.pk).update(email="Mara@example.com")


def test_create_account_asks_for_a_password(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "apps.accounts.management.commands.create_account.getpass", lambda _: PASSWORD
    )
    call_command("create_account", "New@Example.com", "New Person", stdout=StringIO())
    assert User.objects.get(email="new@example.com").check_password(PASSWORD)


def test_create_account_refuses_a_weak_password(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "apps.accounts.management.commands.create_account.getpass", lambda _: "password123"
    )
    with pytest.raises(CommandError, match="too short"):
        call_command("create_account", "new@example.com", "New Person")
    assert not User.objects.exists()


# --- sign in and out


def test_sign_in_and_out(client: Client, user: User) -> None:
    assert who(client) is None

    response = sign_in(client, email=" MARA@example.com")

    assert response.status_code == 200
    expected = {"id": str(user.pk), "email": "mara@example.com", "name": "Mara Lindqvist"}
    assert response.json() == {"user": expected}
    assert who(client) == expected

    assert client.delete(SESSION).status_code == 204
    assert who(client) is None
    assert not Session.objects.exists()


def test_wrong_password_unknown_address_and_closed_account_look_the_same(
    client: Client, user: User
) -> None:
    User.objects.create_user("closed@example.com", "Closed", PASSWORD)
    User.objects.filter(email="closed@example.com").update(is_active=False)

    answers = [
        sign_in(client, password="wrong password here"),
        sign_in(client, email="nobody@example.com"),
        sign_in(client, email="closed@example.com"),
    ]

    assert {answer.status_code for answer in answers} == {400}
    assert len({answer.content for answer in answers}) == 1
    assert who(client) is None


def test_an_unknown_address_costs_as_much_work_as_a_known_one(
    client: Client, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    from django.contrib.auth.hashers import Argon2PasswordHasher

    hashed: list[str] = []
    encode = Argon2PasswordHasher.encode

    def count(self: Argon2PasswordHasher, password: str, salt: str) -> str:
        hashed.append(password)
        return encode(self, password, salt)

    monkeypatch.setattr(Argon2PasswordHasher, "encode", count)
    sign_in(client, email="nobody@example.com")
    assert len(hashed) == 1


def test_a_very_long_password_is_refused_before_hashing(client: Client, user: User) -> None:
    assert "password" in sign_in(client, password="x" * 129).json()
    assert not SignInAttempt.objects.exists()


def test_answers_about_a_session_are_never_cached(client: Client) -> None:
    assert "no-store" in client.get(SESSION)["Cache-Control"]


# --- cookies and CSRF


def test_the_session_cookie_is_hidden_from_scripts(client: Client, user: User) -> None:
    sign_in(client)
    cookie = client.cookies["session"]
    assert cookie["httponly"]
    assert cookie["samesite"] == "Lax"


def test_sign_in_replaces_a_session_key_from_before(client: Client, user: User) -> None:
    sign_in(client)
    planted = client.cookies["session"].value
    sign_in(client)
    assert client.cookies["session"].value != planted
    assert not Session.objects.filter(session_key=planted).exists()


@pytest.mark.parametrize("method", ["post", "delete"])
def test_changes_need_a_csrf_token_also_before_sign_in(user: User, method: str) -> None:
    strict = Client(enforce_csrf_checks=True)
    body = {"email": "mara@example.com", "password": PASSWORD}
    call = getattr(strict, method)

    assert call(SESSION, body, content_type="application/json").status_code == 403

    strict.get(SESSION)
    token = {"X-CSRFToken": strict.cookies["csrf"].value}
    assert call(SESSION, body, content_type="application/json", headers=token).status_code < 300


def test_another_site_cannot_use_the_token(user: User) -> None:
    strict = Client(enforce_csrf_checks=True)
    strict.get(SESSION)
    headers = {"X-CSRFToken": strict.cookies["csrf"].value, "Origin": "https://evil.example"}
    response = strict.post(
        SESSION,
        {"email": "mara@example.com", "password": PASSWORD},
        content_type="application/json",
        headers=headers,
    )
    assert response.status_code == 403


def test_everything_but_health_and_session_needs_a_session(client: Client) -> None:
    """Finds the addresses by itself, so a new view that is open by mistake fails here."""
    routes = [str(pattern.pattern) for pattern in get_resolver().url_patterns]
    assert len(routes) >= 4
    for route in set(routes) - {"api/v1/health", "api/v1/session"}:
        for method in ("get", "post", "put", "patch", "delete"):
            assert getattr(client, method)(f"/{route}").status_code == 401, route


# --- the end of a session


def shift(monkeypatch: pytest.MonkeyPatch, **delta: float) -> None:
    now = timezone.now() + timedelta(**delta)
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)
    monkeypatch.setattr("apps.accounts.sessions.time.time", now.timestamp)


def test_an_idle_session_ends(client: Client, user: User, monkeypatch: pytest.MonkeyPatch) -> None:
    sign_in(client)
    shift(monkeypatch, minutes=59)
    assert who(client)
    shift(monkeypatch, minutes=61)
    assert who(client) is None


def test_a_busy_session_still_ends_after_twelve_hours(
    client: Client, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    sign_in(client)
    with monkeypatch.context() as patch:
        # Each step starts from the real time, so the last one is just under twelve hours.
        for minutes in range(30, 12 * 60, 30):
            with patch.context() as step:
                shift(step, minutes=minutes)
                assert who(client), minutes
    shift(monkeypatch, hours=12, seconds=1)
    assert who(client) is None


def test_ending_other_sessions_keeps_this_one(user: User) -> None:
    here, lost, stranger = Client(), Client(), Client()
    User.objects.create_user("other@example.com", "Other", PASSWORD)
    sign_in(here)
    sign_in(lost)
    sign_in(stranger, email="other@example.com")

    assert here.delete(OTHERS).json() == {"ended": 1}

    assert who(here)
    assert who(lost) is None
    assert who(stranger)


def test_closing_an_account_ends_its_session_at_once(client: Client, user: User) -> None:
    sign_in(client)
    User.objects.filter(pk=user.pk).update(is_active=False)
    assert who(client) is None


# --- changing a password


def test_a_new_password_signs_out_the_other_sessions(user: User) -> None:
    here, lost = Client(), Client()
    sign_in(here)
    sign_in(lost)

    assert change(here, PASSWORD, NEW).status_code == 204

    assert who(here)
    assert who(lost) is None
    assert sign_in(Client()).status_code == 400
    assert sign_in(Client(), password=NEW).status_code == 200


@pytest.mark.parametrize(
    ("current", "new", "field"),
    [
        ("wrong password here", NEW, "current_password"),
        (PASSWORD, "short", "new_password"),
        (PASSWORD, "mara@example.com", "new_password"),
        (PASSWORD, PASSWORD, "new_password"),
    ],
)
def test_a_password_change_can_be_refused(
    client: Client, user: User, current: str, new: str, field: str
) -> None:
    sign_in(client)
    response = change(client, current, new)
    assert response.status_code == 400
    assert field in response.json()
    user.refresh_from_db()
    assert user.check_password(PASSWORD)


def test_a_stolen_session_cannot_guess_the_password(client: Client, user: User) -> None:
    sign_in(client)
    for _ in range(5):
        assert change(client, "wrong password here", NEW).status_code == 400
    assert change(client, PASSWORD, NEW).status_code == 429


# --- password guessing


def test_guessing_stops_even_for_the_right_password(client: Client, user: User) -> None:
    for _ in range(5):
        assert sign_in(client, password="wrong password here").status_code == 400

    response = sign_in(client)

    assert response.status_code == 429
    assert 0 < int(response["Retry-After"]) <= 15 * 60 + 1


def test_an_unknown_address_is_limited_in_the_same_way(client: Client) -> None:
    codes = [sign_in(client, email="nobody@example.com").status_code for _ in range(6)]
    assert codes == [400] * 5 + [429]


def test_the_limit_opens_again(client: Client, user: User, monkeypatch: pytest.MonkeyPatch) -> None:
    for _ in range(6):
        sign_in(client, password="wrong password here")
    shift(monkeypatch, minutes=16)
    assert sign_in(client).status_code == 200


def test_typing_mistakes_are_forgotten_after_the_right_password(client: Client, user: User) -> None:
    for _ in range(3):
        for _ in range(4):
            sign_in(client, password="wrong password here")
        assert sign_in(client).status_code == 200


def test_many_addresses_together_are_limited(user: User) -> None:
    for n in range(30):
        Client(REMOTE_ADDR=f"192.0.2.{n}").post(
            SESSION, {"email": "mara@example.com", "password": "guess"}, "application/json"
        )
    response = sign_in(Client(REMOTE_ADDR="192.0.2.99"))
    assert response.status_code == 429


def test_one_visitor_cannot_lock_the_owner_out(user: User) -> None:
    guesser = Client(REMOTE_ADDR="192.0.2.1")
    for _ in range(40):
        sign_in(guesser, password="wrong password here")
    assert sign_in(Client(REMOTE_ADDR="192.0.2.2")).status_code == 200


def test_sign_in_clears_away_expired_sessions(client: Client, user: User) -> None:
    Session.objects.create(session_key="old", expire_date=timezone.now() - timedelta(days=1))
    sign_in(client)
    assert not Session.objects.filter(session_key="old").exists()


def test_one_address_cannot_try_a_list_of_accounts(client: Client) -> None:
    codes = [sign_in(client, email=f"p{n}@example.com").status_code for n in range(61)]
    assert codes == [400] * 60 + [429]


def test_attempts_hold_no_addresses(client: Client) -> None:
    sign_in(client, email="secret@example.com")
    stored = str(list(SignInAttempt.objects.values()))
    assert "secret" not in stored
    assert "127.0.0.1" not in stored


@pytest.mark.parametrize(
    ("proxies", "forwarded", "expected"),
    [
        (0, "203.0.113.9", "10.0.0.1"),
        (1, "203.0.113.9", "203.0.113.9"),
        (1, "1.1.1.1, 203.0.113.9", "203.0.113.9"),
        (2, "1.1.1.1, 203.0.113.9, 10.0.0.7", "203.0.113.9"),
        (2, "203.0.113.9", "10.0.0.1"),
        (1, "nonsense", "10.0.0.1"),
        (1, "2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"),
    ],
)
def test_a_visitor_cannot_fake_their_address(proxies: int, forwarded: str, expected: str) -> None:
    request = RequestFactory().get(
        "/", REMOTE_ADDR="10.0.0.1", headers={"X-Forwarded-For": forwarded}
    )
    with override_settings(TRUSTED_PROXIES=proxies):
        assert limits.client_address(request) == expected
