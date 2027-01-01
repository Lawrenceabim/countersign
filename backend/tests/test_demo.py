"""The demo: made by the same rules as everything else, open to everyone, and changed by nobody."""

from typing import Any

import pytest
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import Client

from apps.accounts.models import Session, User
from apps.audit.models import AuditEvent
from apps.demo.content import create_demo
from apps.reviews.models import Decision
from apps.reviews.services import digest
from apps.tenancy.models import Membership, Organisation
from apps.tenancy.services import create_organisation

from .test_tenancy import METHODS, client_of, fill, person, routes, send

pytestmark = pytest.mark.django_db


@pytest.fixture
def visitor() -> Client:
    assert create_demo()
    client = Client()
    assert send(client, "post", "demo").status_code == 200
    return client


def look(client: Client, rest: str) -> Any:
    organisation = Organisation.objects.get(name__contains="demo")
    answer = send(client, "get", f"organisations/{organisation.pk}/{rest}")
    assert answer.status_code == 200, rest
    return answer.json()


def test_it_is_made_once() -> None:
    call_command("create_demo")
    before = AuditEvent.objects.count()
    call_command("create_demo")
    assert (Organisation.objects.count(), AuditEvent.objects.count()) == (1, before)
    assert not any(user.has_usable_password() for user in User.objects.all())
    with pytest.raises(IntegrityError, match="one_demo"), transaction.atomic():
        User.objects.create(email="second@example.com", name="Second", is_demo=True)


def test_it_shows_each_situation(visitor: Client) -> None:
    rows = look(visitor, "reviews")
    found = {row["system_name"]: row["decision"] and row["decision"]["standing"] for row in rows}
    assert found == {
        "CV Screening Assistant": "overdue",
        "Customer Chat": "changed",
        "Invoice Reader": "approved",
        "Claims Triage": None,
        "Meeting Mood Meter": "rejected",
    }
    assert len(look(visitor, "systems")) == 6
    assert [one["due"] for one in look(visitor, "conditions")]
    assert look(visitor, "audit-events?q=approved")["events"]
    for decision in Decision.objects.all():
        assert digest(decision.basis) == decision.digest


def test_a_visitor_can_change_nothing(visitor: Client) -> None:
    """Every address, with the real organisation, so that a new one can't be forgotten."""
    organisation = Organisation.objects.get()
    member = Membership.objects.get(user__is_demo=True)
    events = AuditEvent.objects.count()
    # The health check knows no accounts and has nothing to change.
    open_to_demo = {"/api/v1/session", "/api/v1/demo", "/api/v1/health"}
    # A reset link belongs to somebody else, whoever is signed in here. The demo never gets one.
    open_to_demo |= {"/api/v1/password-reset", "/api/v1/password-reset/preview"}
    for route in set(routes()) - open_to_demo:
        for method in METHODS:
            if method == "get":
                continue
            address = fill(route, organisation_id=organisation.pk, member_id=member.pk)
            answer = getattr(visitor, method)(address)
            assert (answer.status_code, answer.json()["code"]) == (403, "demo"), (method, route)
    assert AuditEvent.objects.count() == events
    assert Membership.objects.filter(user__is_demo=True).exists()


def test_visitors_share_the_account_but_not_the_session(visitor: Client) -> None:
    other = Client()
    send(other, "post", "demo")
    assert Session.objects.count() == 2
    assert send(visitor, "delete", "session").status_code == 204
    assert send(visitor, "get", "session").json()["user"] is None
    assert send(other, "get", "session").json()["user"]["is_demo"]
    assert not AuditEvent.objects.filter(event="account.signed_in").exists()


def test_a_visitor_sees_no_other_organisation(visitor: Client) -> None:
    other = create_organisation("Contoso", person("Eve"))
    assert [one["name"] for one in send(visitor, "get", "organisations").json()] == [
        "Linden Insurance (demo)"
    ]
    assert send(visitor, "get", f"organisations/{other.pk}/systems").status_code == 404


def test_the_demo_never_replaces_the_session_of_somebody(visitor: Client) -> None:
    eve = person("Eve")
    create_organisation("Contoso", eve)
    client = client_of(eve)
    assert send(client, "post", "demo").json()["code"] == "signed_in"
    assert send(client, "get", "session").json()["user"]["name"] == "Eve"


def test_without_a_demo_there_is_nothing_to_open() -> None:
    assert send(Client(), "post", "demo").status_code == 404


def test_many_visits_from_one_address_have_to_wait(visitor: Client) -> None:
    codes = [send(Client(), "post", "demo").status_code for _ in range(20)]
    assert codes == [*[200] * 19, 429]
