"""The audit log: complete, readable only by those who may, and impossible to rewrite."""

from datetime import timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test import Client
from django.utils import timezone

from apps.accounts.models import User
from apps.audit import services
from apps.audit.models import AuditEvent
from apps.audit.search import WORDS, Kind
from apps.audit.services import Event, record
from apps.registry.services import describe_system, register_system
from apps.tenancy.context import act_for_organisation
from apps.tenancy.models import Invitation, Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

from .conftest import as_server
from .test_registry import TEXTS, body, make
from .test_tenancy import PASSWORD, client_of, join, person, send

pytestmark = pytest.mark.django_db


@pytest.fixture
def org() -> Organisation:
    return create_organisation("Northwind", person("Ada"))


@pytest.fixture
def admin(org: Organisation) -> Membership:
    return Membership.objects.get(organisation=org)


def newest(organisation: Organisation) -> AuditEvent:
    return AuditEvent.objects.filter(organisation=organisation).latest("created_at", "id")


def what(event: AuditEvent) -> tuple[Any, ...]:
    return event.event, event.actor_id, event.person_id, event.changes


# --- what is recorded


def test_a_new_organisation_starts_its_log_without_an_actor(org: Organisation) -> None:
    first, second = AuditEvent.objects.order_by("created_at")
    ada = User.objects.get()
    assert what(first) == ("organisation.created", None, None, {"name": [None, "Northwind"]})
    assert what(second) == ("member.joined", None, ada.pk, {"roles": [None, ["admin"]]})
    assert first.request_id is None  # a command, not a request


def test_a_change_of_roles(org: Organisation, admin: Membership) -> None:
    ben = join(org, "Ben", Role.REVIEWER)
    path = f"organisations/{org.pk}/members/{ben.pk}"
    answer = send(client_of(admin), "patch", path, {"roles": ["approver"]})
    event = newest(org)
    changes = {"roles": [["reviewer"], ["approver"]]}
    assert what(event) == ("member.roles_changed", admin.user_id, ben.user_id, changes)
    assert event.record_id == ben.pk
    assert answer["X-Request-ID"] == str(event.request_id)

    send(client_of(admin), "patch", path, {"roles": ["approver"]})
    assert newest(org) == event, "nothing changed, so there is nothing to record"


def test_a_removal_and_a_departure_differ(org: Organisation, admin: Membership) -> None:
    ben, eve = join(org, "Ben", Role.REVIEWER), join(org, "Eve", Role.AUDITOR)
    send(client_of(admin), "delete", f"organisations/{org.pk}/members/{ben.pk}")
    changes: dict[str, Any] = {"roles": [["reviewer"], None]}
    assert what(newest(org)) == ("member.removed", admin.user_id, ben.user_id, changes)
    send(client_of(eve), "delete", f"organisations/{org.pk}/members/{eve.pk}")
    changes = {"roles": [["auditor"], None]}
    assert what(newest(org)) == ("member.left", eve.user_id, eve.user_id, changes)


def test_an_invitation_from_start_to_end(org: Organisation, admin: Membership) -> None:
    ada = client_of(admin)
    path = f"organisations/{org.pk}/invitations"

    def invite(role: str) -> Any:
        return send(ada, "post", path, {"email": "ben@example.com", "roles": [role]}).json()

    invite("reviewer")
    changes: dict[str, Any] = {"email": [None, "ben@example.com"], "roles": [None, ["reviewer"]]}
    assert what(newest(org)) == ("invitation.created", admin.user_id, None, changes)

    invitation = invite("approver")
    changes = {"email": ["ben@example.com"] * 2, "roles": [["reviewer"], ["approver"]]}
    assert what(newest(org)) == ("invitation.created", admin.user_id, None, changes)

    send(ada, "delete", f"{path}/{invitation['id']}")
    changes = {"email": ["ben@example.com", None], "roles": [["approver"], None]}
    assert what(newest(org)) == ("invitation.withdrawn", admin.user_id, None, changes)
    assert newest(org).record_id == UUID(invitation["id"])

    token = invite("auditor")["token"]
    body = {"token": token, "name": "Ben", "password": "another long phrase"}
    assert send(Client(), "post", "invitations/accept", body).status_code == 200
    ben = User.objects.get(email="ben@example.com")
    joined, signed_in = AuditEvent.objects.filter(actor=ben).order_by("created_at")
    changes = {"roles": [None, ["auditor"]]}
    assert what(joined) == ("member.joined", ben.pk, ben.pk, changes)
    assert signed_in.event == "account.signed_in"
    everything = str(list(AuditEvent.objects.values()))
    assert token not in everything
    assert "another long phrase" not in everything


def test_account_events_reach_every_organisation_of_the_person(org: Organisation) -> None:
    ada = User.objects.get()
    other = create_organisation("Contoso", ada)
    stranger = create_organisation("Fabrikam", person("Eve"))
    client = Client()
    send(client, "post", "session", {"email": ada.email, "password": PASSWORD})
    body = {"current_password": PASSWORD, "new_password": "quite another phrase"}
    assert send(client, "put", "account/password", body).status_code == 204
    for one in (org, other):
        events = AuditEvent.objects.filter(organisation=one, event__startswith="account.")
        names = [event.event for event in events.order_by("created_at")]
        assert names == ["account.signed_in", "account.password_changed"]
        assert {event.actor_id for event in events} == {ada.pk}
    assert not AuditEvent.objects.filter(organisation=stranger, actor=ada).exists()


def test_refused_and_failed_attempts_leave_no_event(org: Organisation, admin: Membership) -> None:
    before = AuditEvent.objects.count()
    send(client_of(admin), "delete", f"organisations/{org.pk}/members/{admin.pk}")
    send(Client(), "post", "session", {"email": "ada@example.com", "password": "wrong"})
    assert AuditEvent.objects.count() == before


# --- both or neither


@pytest.mark.parametrize("change", ["roles", "remove", "invite", "withdraw"])
def test_without_its_event_a_change_is_not_saved(
    org: Organisation, admin: Membership, monkeypatch: pytest.MonkeyPatch, change: str
) -> None:
    ben = join(org, "Ben", Role.REVIEWER)
    ada = client_of(admin)
    ada.raise_request_exception = False
    base = f"organisations/{org.pk}"
    body = {"email": "new@example.com", "roles": ["reviewer"]}
    invitation = send(ada, "post", f"{base}/invitations", body).json()["id"]

    def state() -> list[Any]:
        return [list(Membership.objects.values()), list(Invitation.objects.values())]

    before = state()

    def broken(*args: Any, **kwargs: Any) -> None:
        raise RuntimeError("the log can't be written")

    monkeypatch.setattr("apps.audit.models.AuditEvent.objects.create", broken)
    answer = {
        "roles": lambda: send(ada, "patch", f"{base}/members/{ben.pk}", {"roles": ["approver"]}),
        "remove": lambda: send(ada, "delete", f"{base}/members/{ben.pk}"),
        "invite": lambda: send(ada, "post", f"{base}/invitations", body),
        "withdraw": lambda: send(ada, "delete", f"{base}/invitations/{invitation}"),
    }[change]()
    assert answer.status_code == 500
    assert state() == before


@pytest.mark.django_db(transaction=True)
def test_recording_outside_a_transaction_is_an_error() -> None:
    with pytest.raises(RuntimeError, match="transaction"):
        record(Event.MEMBER_LEFT, organisation_id=uuid4(), actor_id=None, record_id=uuid4())


# --- nobody rewrites it


STATEMENTS = [
    "UPDATE audit_auditevent SET actor_id = NULL",
    "DELETE FROM audit_auditevent",
    "TRUNCATE audit_auditevent",
]


@pytest.mark.parametrize("statement", STATEMENTS)
def test_the_server_cannot_rewrite_the_log(org: Organisation, statement: str) -> None:
    with as_server(), pytest.raises(ProgrammingError, match="permission denied"):
        with transaction.atomic(), connection.cursor() as cursor:
            act_for_organisation(org.pk)
            cursor.execute(statement)


@pytest.mark.parametrize("statement", STATEMENTS)
def test_the_owner_cannot_rewrite_it_by_accident(org: Organisation, statement: str) -> None:
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("ALTER TABLE audit_auditevent ENABLE TRIGGER audit_no_truncate")
        with pytest.raises(ProgrammingError, match="append-only"), transaction.atomic():
            cursor.execute(statement)
    assert AuditEvent.objects.count() == 2


def test_an_event_cannot_be_put_into_the_log_of_someone_else(org: Organisation) -> None:
    other = create_organisation("Contoso", person("Eve"))
    with as_server(), pytest.raises(ProgrammingError, match="row-level security"):
        with transaction.atomic():
            act_for_organisation(org.pk)
            record(Event.MEMBER_LEFT, organisation_id=other.pk, actor_id=None, record_id=uuid4())


# --- reading


def test_who_may_read(org: Organisation) -> None:
    path = f"organisations/{org.pk}/audit-events"
    allowed = {
        role: send(client_of(join(org, role.label, role)), "get", path).status_code for role in Role
    }
    assert allowed == {role: 403 if role == Role.CONTRIBUTOR else 200 for role in Role}


def test_the_log_shows_only_its_own_organisation(org: Organisation, admin: Membership) -> None:
    eve = person("Eve")
    create_organisation("Contoso", eve)
    path = f"organisations/{org.pk}/audit-events"
    assert send(client_of(eve), "get", path).status_code == 404
    answer = send(client_of(admin), "get", path).json()
    joined, created = answer["events"]
    assert not answer["has_older"]
    assert created["changes"] == {"name": [None, "Northwind"]}
    assert joined["person"] == {"name": "Ada", "email": "ada@example.com"}
    assert joined["actor"] is None


def test_paging_shows_every_event_once(
    org: Organisation, admin: Membership, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("apps.audit.views.PAGE", 3)
    # All in one statement, so all with the same time.
    AuditEvent.objects.bulk_create(
        AuditEvent(organisation=org, event="test.event", record_id=uuid4()) for _ in range(5)
    )
    path = f"organisations/{org.pk}/audit-events"
    client = client_of(admin)
    seen: list[str] = []
    query, more = "", True
    while more:
        page = client.get(f"/api/v1/{path}{query}").json()
        seen += [event["id"] for event in page["events"]]
        query, more = f"?before={seen[-1]}", page["has_older"]
    assert len(seen) == len(set(seen)) == 7

    for wrong in ("nonsense", uuid4()):
        assert client.get(f"/api/v1/{path}?before={wrong}").status_code == 400


# --- searching


@pytest.fixture
def busy(org: Organisation, admin: Membership) -> Membership:
    """An organisation with a few entries. Gives back an auditor."""
    olga = join(org, "Olga", Role.CONTRIBUTOR)
    system = make(olga, olga)
    describe_system(
        olga, system.pk, based_on=1, reason="", **{**TEXTS, "data_used": "Names and photos"}
    )
    register_system(olga, **body(name="Chat 100%", owner_id=olga.pk))
    ben = join(org, "Ben", Role.REVIEWER)
    path = f"organisations/{org.pk}/members/{ben.pk}"
    send(client_of(admin), "patch", path, {"roles": ["approver"]})
    return join(org, "Odd", Role.AUDITOR)


def find(reader: Membership, **query: Any) -> Any:
    address = f"/api/v1/organisations/{reader.organisation_id}/audit-events"
    return client_of(reader).get(address, query)


@pytest.mark.parametrize(
    ("q", "events"),
    [
        ("cv", ["system.described", "system.registered"]),
        ("CV registered", ["system.registered"]),
        ("  olga   chat ", ["system.registered"]),
        ("ben approver", ["member.roles_changed"]),
        ("ben@example.com", ["member.roles_changed"]),
        ("changed data", ["system.described"]),
        ("created organisation", ["organisation.created"]),
        ("100%", ["system.registered"]),
        ("%", ["system.registered"]),
        ("nothing-like-this", []),
        # The name of a field isn't something that people see.
        ("parts", []),
        ("'; drop table users", []),
    ],
)
def test_searching_finds_the_words_of_the_page(busy: Membership, q: str, events: list[str]) -> None:
    answer = find(busy, q=q)
    assert answer.status_code == 200
    assert [event["event"] for event in answer.json()["events"]] == events


def test_filters(busy: Membership) -> None:
    def names(**query: Any) -> set[str]:
        return {event["event"] for event in find(busy, **query).json()["events"]}

    assert names(kind="system") == {"system.registered", "system.described"}
    assert names(kind="member", q="ben") == {"member.roles_changed"}
    now = timezone.now()
    hour = timedelta(hours=1)
    assert names(since=(now + hour).isoformat()) == set()
    assert names(until=(now - hour).isoformat()) == set()
    assert len(names(since=(now - hour).isoformat(), until=(now + hour).isoformat())) > 3
    for wrong in ({"kind": "secret"}, {"since": "soon"}, {"q": "x" * 101}, {"q": "a " * 9}):
        assert find(busy, **wrong).status_code == 400, wrong


def test_a_search_looks_past_the_first_page(
    busy: Membership, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("apps.audit.views.PAGE", 2)
    (only,) = find(busy, q="created organisation").json()["events"]
    assert only["changes"] == {"name": [None, "Northwind"]}
    first = find(busy, kind="system").json()
    assert (len(first["events"]), first["has_older"]) == (2, True)
    second = find(busy, kind="system", before=first["events"][-1]["id"]).json()
    assert (len(second["events"]), second["has_older"]) == (1, False)


def test_a_search_never_leaves_the_organisation_or_widens_the_right(busy: Membership) -> None:
    eve = person("Eve")
    other = create_organisation("Contoso", eve)
    stranger = Membership.objects.get(organisation=other)
    assert find(stranger, q="olga").json()["events"] == []
    address = f"/api/v1/organisations/{busy.organisation_id}/audit-events?q=olga"
    assert client_of(eve).get(address).status_code == 404
    olga = Membership.objects.get(user__name="Olga")
    assert find(olga, q="olga").status_code == 403


def test_every_event_has_its_words() -> None:
    assert set(WORDS) == set(Event)
    assert {event.value.split(".")[0] for event in Event} == set(Kind.values)


def test_an_event_name_is_never_changed() -> None:
    """Old events keep their names for good. Add a new name here, but never edit one."""
    assert {event.value for event in services.Event} == {
        "system.registered",
        "system.changed",
        "system.owner_changed",
        "system.described",
        "organisation.created",
        "invitation.created",
        "invitation.withdrawn",
        "member.joined",
        "member.roles_changed",
        "member.removed",
        "member.left",
        "review.started",
        "review.assessed",
        "review.risk_added",
        "review.risk_changed",
        "review.risk_removed",
        "review.screened",
        "review.safeguard_set",
        "review.condition_done",
        "review.classified",
        "review.submitted",
        "review.returned",
        "review.withdrawn",
        "review.decided",
        "account.signed_in",
        "account.password_changed",
        "account.password_reset",
    }
