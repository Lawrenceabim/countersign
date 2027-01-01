from datetime import timedelta
from typing import Any

import pytest
from django.db import DatabaseError, connection, transaction
from django.test import Client
from django.utils import timezone

from apps.accounts.models import PasswordReset, Session, User
from apps.audit.models import AuditEvent
from apps.tenancy.services import create_organisation

from .conftest import as_server, without_number
from .test_accounts import NEW, PASSWORD, change, sign_in, who

pytestmark = pytest.mark.django_db

RESET = "/api/v1/password-reset"
SITE = "https://countersign.example"


@pytest.fixture
def user() -> User:
    return User.objects.create_user("mara@example.com", "Mara Lindqvist", PASSWORD)


def make_link(email: str = "mara@example.com", site: str = SITE) -> str:
    """As the operator does it, in the database's own console."""
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("SELECT password_reset_link(%s, %s)", [email, site])
        return str(cursor.fetchone()[0])


def make_token(email: str = "mara@example.com") -> str:
    return make_link(email).partition("#")[2]


def preview(client: Client, token: str) -> Any:
    return client.post(f"{RESET}/preview", {"token": token}, content_type="application/json")


def reset(client: Client, token: str, password: str = NEW) -> Any:
    body = {"token": token, "password": password}
    return client.post(RESET, body, content_type="application/json")


def test_a_link_sets_a_new_password_once(client: Client, user: User) -> None:
    link = make_link(" Mara@Example.com ", f"{SITE}/")
    assert link.startswith(f"{SITE}/reset-password#")
    token = link.partition("#")[2]
    assert len(token) == 64
    assert token not in str(PasswordReset.objects.values().get())

    assert preview(client, token).json() == {"email": "mara@example.com"}
    assert reset(client, token).status_code == 204

    assert who(client) is None  # the link doesn't sign anyone in
    assert sign_in(client).status_code == 400
    assert sign_in(client, password=NEW).status_code == 200
    assert reset(Client(), token, "yet another long phrase").status_code == 404
    assert sign_in(Client(), password=NEW).status_code == 200


def test_it_ends_every_session_also_the_one_that_uses_the_link(user: User) -> None:
    here, elsewhere = Client(), Client()
    sign_in(here)
    sign_in(elsewhere)
    session = here.session
    session["seen_at"] = 0  # so that the request wants to save the session that it ends
    session.save()
    assert Session.objects.filter(user=user).count() == 2

    assert reset(here, make_token()).status_code == 204
    assert who(here) is None
    assert who(elsewhere) is None


def test_somebody_else_who_is_signed_in_stays_signed_in(client: Client, user: User) -> None:
    User.objects.create_user("other@example.com", "Other", PASSWORD)
    sign_in(client, "other@example.com")
    assert reset(client, make_token()).status_code == 204
    assert who(client)["email"] == "other@example.com"
    assert sign_in(Client(), "other@example.com").status_code == 200


def test_a_link_that_does_not_work_never_says_why(client: Client, user: User) -> None:
    old = make_token()
    current = make_token()
    answers = [preview(client, "unknown"), preview(client, old), reset(client, old)]

    PasswordReset.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    answers += [preview(client, current), reset(client, current)]

    current = make_token()
    User.objects.update(is_active=False)
    answers += [preview(client, current), reset(client, current)]

    assert {answer.status_code for answer in answers} == {404}
    first, *others = [without_number(answer) for answer in answers]
    assert all(other == first for other in others)
    user.refresh_from_db()
    assert user.check_password(PASSWORD)


def test_a_link_lasts_one_hour(user: User) -> None:
    make_link()
    left = PasswordReset.objects.get().expires_at - timezone.now()
    assert timedelta(minutes=59) < left <= timedelta(hours=1)


def test_a_weak_password_does_not_use_the_link_up(client: Client, user: User) -> None:
    token = make_token()
    answer = reset(client, token, "short")
    assert answer.status_code == 400
    assert "password" in answer.json()["fields"]
    assert reset(client, token).status_code == 204


def test_changing_the_password_ends_an_open_link(client: Client, user: User) -> None:
    token = make_token()
    sign_in(client)
    assert change(client, PASSWORD, NEW).status_code == 204
    assert reset(client, token, "yet another long phrase").status_code == 404


def test_it_opens_sign_in_again_after_too_many_mistakes(client: Client, user: User) -> None:
    for _ in range(6):
        last = sign_in(client, password="wrong password here")
    assert last.status_code == 429
    reset(client, make_token())
    assert sign_in(client, password=NEW).status_code == 200


@pytest.mark.parametrize("email", ["nobody@example.com", "closed@example.com", "demo@example.com"])
def test_no_link_for_an_unknown_closed_or_demo_account(email: str) -> None:
    User.objects.create_user("closed@example.com", "Closed", PASSWORD)
    User.objects.filter(email="closed@example.com").update(is_active=False)
    User.objects.create_user("demo@example.com", "Visitor", PASSWORD)
    User.objects.filter(email="demo@example.com").update(is_demo=True)
    with pytest.raises(DatabaseError, match="No open account"):
        make_link(email)


def test_the_link_needs_a_safe_address(user: User) -> None:
    with pytest.raises(DatabaseError, match="https://"):
        make_link(site="http://countersign.example")


def test_the_server_cannot_make_or_change_a_link(user: User) -> None:
    """Even someone who takes over the API can't reset a password this way."""
    make_link()
    for statement in (
        "SELECT password_reset_link('mara@example.com', 'https://countersign.example')",
        "INSERT INTO accounts_passwordreset SELECT id, 'x', now() FROM accounts_user",
        "UPDATE accounts_passwordreset SET token_hash = 'x'",
    ):
        with (
            as_server(),
            pytest.raises(DatabaseError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute(statement)


def test_every_organisation_of_the_person_sees_it_in_its_log(client: Client, user: User) -> None:
    first, second = (create_organisation(name, user) for name in ("First", "Second"))
    stranger = User.objects.create_user("other@example.com", "Other", PASSWORD)
    create_organisation("Third", stranger)

    token = make_token()
    reset(client, token)

    events = AuditEvent.objects.filter(event="account.password_reset")
    assert {event.organisation_id for event in events} == {first.pk, second.pk}
    assert {event.actor for event in events} == {user}
    assert all(event.changes == {} for event in events)
    assert token not in str(list(AuditEvent.objects.values()))


def test_it_needs_a_csrf_token(user: User) -> None:
    token = make_token()
    assert reset(Client(enforce_csrf_checks=True), token).status_code == 403
    assert PasswordReset.objects.exists()
