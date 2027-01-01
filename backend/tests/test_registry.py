import threading
from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction
from django.test import Client
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.registry.models import AISystem, SystemVersion
from apps.registry.services import Outdated, describe_system, register_system
from apps.tenancy.models import Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

from .test_tenancy import client_of, join, person, send

pytestmark = pytest.mark.django_db

FACTS = {"name": "CV screening", "stage": "acquiring", "in_use_since": None}
TEXTS = {
    "purpose": "Sorts job applications before a person reads them.",
    "vendor": "Hirely",
    "model": "",
    "data_used": "Names, work history",
    "people": "Applicants",
    "regions": "Germany",
}


@pytest.fixture
def org() -> Organisation:
    return create_organisation("Northwind", person("Ada"))


@pytest.fixture
def admin(org: Organisation) -> Membership:
    return Membership.objects.get(organisation=org)


@pytest.fixture
def owner(org: Organisation) -> Membership:
    return join(org, "Olga", Role.CONTRIBUTOR)


def body(**other: Any) -> dict[str, Any]:
    return {**FACTS, **TEXTS, "owner_id": None, **other}


def make(actor: Membership, owner: Membership | None = None) -> AISystem:
    return register_system(actor, **body(owner_id=owner and owner.pk))


def path(system: AISystem, rest: str = "") -> str:
    return f"organisations/{system.organisation_id}/systems/{system.pk}{rest}"


def test_registering_makes_version_1_and_an_entry_in_the_log(
    org: Organisation, owner: Membership
) -> None:
    client = client_of(owner)
    answer = send(client, "post", f"organisations/{org.pk}/systems", body(owner_id=str(owner.pk)))
    assert answer.status_code == 201
    made = answer.json()
    assert made["owner"] == {"id": str(owner.pk), "name": "Olga"}
    assert [(v["number"], v["created_by"]) for v in made["versions"]] == [(1, "Olga")]
    assert made["versions"][0]["model"] == ""
    assert {"edit_system", "assign_owner", "submit_review"} <= set(made["allowed_actions"])

    row = send(client, "get", f"organisations/{org.pk}/systems").json()
    assert row == [
        {
            "id": made["id"],
            "name": "CV screening",
            "stage": "acquiring",
            "owner": made["owner"],
            "vendor": "Hirely",
            "version": 1,
        }
    ]
    event = AuditEvent.objects.get(event="system.registered")
    assert (str(event.record_id), event.person_id) == (made["id"], owner.user_id)


@pytest.mark.parametrize("role", list(Role))
def test_who_may_register(org: Organisation, role: Role) -> None:
    client = client_of(join(org, "Ben", role))
    answer = send(client, "post", f"organisations/{org.pk}/systems", body())
    expected = 403 if role in (Role.APPROVER, Role.AUDITOR) else 201
    assert answer.status_code == expected


@pytest.mark.parametrize(
    ("wrong", "field"),
    [
        ({"name": " "}, "name"),
        ({"purpose": ""}, "purpose"),
        ({"stage": "approved"}, "stage"),
        ({"in_use_since": "2026-01-01"}, "in_use_since"),
        ({"stage": "in_use", "in_use_since": "2999-01-01"}, "in_use_since"),
        ({"vendor": "x" * 201}, "vendor"),
    ],
)
def test_impossible_facts_are_refused(
    org: Organisation, owner: Membership, wrong: dict[str, Any], field: str
) -> None:
    answer = send(client_of(owner), "post", f"organisations/{org.pk}/systems", body(**wrong))
    assert answer.status_code == 400
    assert list(answer.json()["fields"]) == [field]
    assert not AISystem.objects.exists()


def test_the_owner_has_to_be_a_contributor_of_this_organisation(
    org: Organisation, admin: Membership
) -> None:
    stranger = join(create_organisation("Contoso", person("Eve")), "Sam", Role.CONTRIBUTOR)
    for other in (admin.pk, stranger.pk, uuid4()):
        answer = send(
            client_of(admin),
            "post",
            f"organisations/{org.pk}/systems",
            body(owner_id=str(other)),
        )
        assert (answer.status_code, answer.json()["code"]) == (400, "owner_not_contributor")


def describe(client: Client, system: AISystem, based_on: int, **texts: str) -> Any:
    new = {**TEXTS, "based_on": based_on, "reason": "", **texts}
    return send(client, "post", path(system, "/versions"), new)


def test_a_new_description_leaves_the_old_one_as_it_was(
    admin: Membership, owner: Membership
) -> None:
    system = make(admin, owner)
    answer = describe(client_of(owner), system, 1, model="Hirely 2", reason="The vendor changed it")
    assert answer.status_code == 201
    new, old = answer.json()["versions"]
    assert (new["number"], new["model"], new["reason"]) == (2, "Hirely 2", "The vendor changed it")
    assert (old["number"], old["model"]) == (1, "")
    event = AuditEvent.objects.get(event="system.described")
    assert event.changes["version"] == [1, 2]
    assert event.changes["parts"] == [None, ["model"]]


def test_an_outdated_or_empty_change_is_refused(admin: Membership, owner: Membership) -> None:
    system = make(admin, owner)
    client = client_of(owner)
    assert describe(client, system, 1).json()["code"] == "nothing_changed"
    assert describe(client, system, 1, model="A").status_code == 201
    late = describe(client, system, 1, model="B")
    assert (late.status_code, late.json()["code"]) == (409, "outdated")
    assert SystemVersion.objects.count() == 2


@pytest.mark.django_db(transaction=True)
def test_two_people_who_save_at_the_same_moment_cannot_overwrite_each_other() -> None:
    org = create_organisation("Northwind", person("Ada"))
    owner = join(org, "Olga", Role.CONTRIBUTOR)
    system = make(owner, owner)
    start = threading.Barrier(2)
    outcomes: list[str] = []

    def save(model: str) -> None:
        start.wait()
        try:
            describe_system(owner, system.pk, based_on=1, reason="", **{**TEXTS, "model": model})
            outcomes.append("saved")
        except Outdated:
            outcomes.append("outdated")
        finally:
            connection.close()

    threads = [threading.Thread(target=save, args=(name,)) for name in ("A", "B")]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
    assert sorted(outcomes) == ["outdated", "saved"]


def test_only_the_owner_or_a_reviewer_edits(
    org: Organisation, admin: Membership, owner: Membership
) -> None:
    system = make(admin, owner)
    other = client_of(join(org, "Carl", Role.CONTRIBUTOR))
    in_use = {**FACTS, "stage": "in_use", "in_use_since": "2026-03-01"}
    for client in (other, client_of(admin)):
        assert send(client, "put", path(system), in_use).status_code == 403
        assert describe(client, system, 1, model="A").status_code == 403
    assert send(other, "put", path(system, "/owner"), {"owner_id": None}).status_code == 403

    reviewer = client_of(join(org, "Rita", Role.REVIEWER))
    assert describe(reviewer, system, 1, model="A").status_code == 201
    answer = send(client_of(owner), "put", path(system), in_use).json()
    assert (answer["stage"], answer["in_use_since"]) == ("in_use", "2026-03-01")
    # Changing the stage is no new description.
    assert len(answer["versions"]) == 2
    event = AuditEvent.objects.get(event="system.changed")
    assert event.changes["stage"] == ["acquiring", "in_use"]


def test_an_owner_can_be_named_and_loses_the_right_with_the_system(
    org: Organisation, admin: Membership, owner: Membership
) -> None:
    system = make(admin)
    answer = send(client_of(admin), "put", path(system, "/owner"), {"owner_id": str(owner.pk)})
    assert answer.json()["owner"]["name"] == "Olga"
    carl = join(org, "Carl", Role.CONTRIBUTOR)
    client = client_of(owner)
    assert describe(client, system, 1, model="A").status_code == 201
    handed = send(client, "put", path(system, "/owner"), {"owner_id": str(carl.pk)})
    assert handed.json()["owner"]["name"] == "Carl"
    assert describe(client, system, 2, model="B").status_code == 403


@pytest.mark.parametrize("how", ["removed", "no longer a contributor"])
def test_a_system_stays_when_its_owner_cannot_look_after_it(
    org: Organisation, admin: Membership, owner: Membership, how: str
) -> None:
    system = make(admin, owner)
    member = f"organisations/{org.pk}/members/{owner.pk}"
    if how == "removed":
        assert send(client_of(admin), "delete", member).status_code == 204
    else:
        assert send(client_of(admin), "patch", member, {"roles": ["approver"]}).status_code == 200
    assert send(client_of(admin), "get", path(system)).json()["owner"] is None
    event = AuditEvent.objects.get(event="system.owner_changed")
    assert event.changes["owner"] == ["Olga", None]


# --- what the database refuses by itself


def test_a_system_cannot_point_into_another_organisation(admin: Membership) -> None:
    other = create_organisation("Contoso", person("Eve"))
    eve = Membership.objects.get(organisation=other)
    system = make(admin)
    with pytest.raises(IntegrityError, match="system_owner_same_organisation"):
        with transaction.atomic():
            AISystem.objects.filter(pk=system.pk).update(owner=eve)
    with pytest.raises(IntegrityError, match="version_system_same_organisation"):
        with transaction.atomic():
            SystemVersion.objects.create(
                organisation=other, system=system, number=2, purpose="x", created_by=eve.user
            )


@pytest.mark.parametrize("how", ["update", "delete"])
def test_not_even_the_owner_of_the_table_can_change_a_version(admin: Membership, how: str) -> None:
    make(admin)
    statement = {
        "update": "UPDATE registry_systemversion SET purpose = 'x'",
        "delete": "DELETE FROM registry_systemversion",
    }[how]
    with pytest.raises(ProgrammingError, match="final"):
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(statement)


def test_the_database_wants_a_date_of_use_only_for_systems_in_use(admin: Membership) -> None:
    system = make(admin)
    with pytest.raises(IntegrityError, match="system_date_needs_use"), transaction.atomic():
        AISystem.objects.filter(pk=system.pk).update(
            in_use_since=timezone.now() - timedelta(days=1)
        )
