"""Safeguards with their evidence, and the conditions that close the gaps."""

from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.classification.controls import CONTROLS, needed, strictest
from apps.classification.rules import QUESTIONS, duties
from apps.registry.models import AISystem
from apps.reviews.models import Condition, Decision, Review
from apps.reviews.services import start_review
from apps.tenancy.models import Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

from .test_registry import make
from .test_reviews import SAFE, SCREENING, Desk, in_days
from .test_tenancy import client_of, join, person, send

pytestmark = pytest.mark.django_db

PROOF = {"title": "Training plan, version 3", "url": "https://intranet.example/training?v=3"}


@pytest.fixture
def org() -> Organisation:
    return create_organisation("Northwind", person("Ada"))


@pytest.fixture
def owner(org: Organisation) -> Membership:
    return join(org, "Olga", Role.CONTRIBUTOR)


@pytest.fixture
def system(owner: Membership) -> AISystem:
    return make(owner, owner)


@pytest.fixture
def desk(owner: Membership, system: AISystem) -> Desk:
    return Desk(owner, start_review(owner, system.pk).pk)


@pytest.fixture
def rita(org: Organisation, desk: Desk) -> Desk:
    return Desk(join(org, "Rita", Role.REVIEWER), desk.seen["id"])


@pytest.fixture
def paul(org: Organisation, desk: Desk) -> Desk:
    return Desk(join(org, "Paul", Role.APPROVER), desk.seen["id"])


def put(desk: Desk, control: str, **other: Any) -> Any:
    return desk.do("put", "safeguards", control=control, **{**SAFE, **other})


def condition(member: Membership, **other: Any) -> dict[str, Any]:
    good = {"control": "", "text": "Train them.", "person_id": str(member.pk), "due": in_days(30)}
    return {**good, **other}


# --- which safeguards are asked for


def test_every_safeguard_has_a_source_and_every_duty_a_safeguard() -> None:
    for control in CONTROLS:
        assert bool(control.articles) or bool(control.nist), control.id
    answers = {q.id: [q.options[0].id] if q.options else ["yes"] for q in QUESTIONS}
    asked = {article for control in CONTROLS for article in control.articles}
    found = {duty.article for duty in duties(answers, "high")}
    # Countersign itself is the help for the authorities: records and an audit log.
    assert found - asked == {"Article 26(12)"}


def test_the_level_decides_what_is_needed() -> None:
    def ids(level: str) -> set[str]:
        return {control.id for control in needed(SCREENING, level)}

    general = {"fairness", "vendor", "retirement"}
    assert ids("outside") == general
    assert ids("minimal") == {*general, "literacy"}
    assert {"oversight", "logs", "workers"} <= ids("high")
    # An unclear level asks for as much as a high one, and a person can only add to that.
    assert strictest({}, None) == strictest({}, "minimal") == "high"
    plain = {**SCREENING, "area": ["none"]}
    assert (strictest(plain, None), strictest(plain, "high")) == ("minimal", "high")


# --- writing


def test_writing_about_a_safeguard(desk: Desk) -> None:
    assert desk.seen["safeguards"] == []
    desk.do("put", "screening", answers=SCREENING)
    assert desk.seen["safeguards"][0]["status"] is None
    note = "Two recruiters, trained in May."
    assert put(desk, "oversight", note=note, evidence=[PROOF]).status_code == 200
    (found,) = [one for one in desk.seen["safeguards"] if one["id"] == "oversight"]
    assert (found["status"], found["evidence"]) == ("in_place", [PROOF])
    assert found["helps"] == ["EU AI Act, Article 26(2)", "NIST AI RMF, MAP 3.5 (voluntary)"]
    before = desk.seen["revision"]
    put(desk, "oversight", note=note, evidence=[PROOF])
    assert desk.seen["revision"] == before

    put(desk, "oversight", status="planned")
    events = AuditEvent.objects.filter(event="review.safeguard_set").order_by("created_at")
    assert [event.changes["status"] for event in events] == [
        [None, "in_place"],
        ["in_place", "planned"],
    ]
    assert "recruiters" not in str([event.changes for event in events])


@pytest.mark.parametrize(
    "wrong",
    [
        {"control": "magic"},
        {"status": "compliant"},
        {"status": "not_needed", "note": " "},
        {"evidence": [{"title": "x", "url": "javascript:alert(1)"}]},
        {"evidence": [{"title": "x", "url": "file:///etc/passwd"}]},
        {"evidence": [{"title": "", "url": "https://example.com"}]},
        {"evidence": [PROOF] * 11},
    ],
)
def test_what_is_refused(desk: Desk, wrong: dict[str, Any]) -> None:
    answer = put(desk, **{"control": "oversight", **wrong})
    assert (answer.status_code, answer.json()["code"]) == (400, "invalid")


def several(desk: Desk, *known: tuple[str, str, str]) -> Any:
    words = [{"control": one, "status": status, "note": note} for one, status, note in known]
    return desk.do("patch", "safeguards", safeguards=words)


def test_several_safeguards_at_once(desk: Desk) -> None:
    desk.do("put", "screening", answers=SCREENING)
    put(desk, "logs", status="planned", evidence=[PROOF])
    before = desk.seen["revision"]
    answer = several(desk, ("logs", "in_place", ""), ("oversight", "missing", "Nobody is trained."))
    assert answer.status_code == 200
    assert desk.seen["revision"] == before + 1
    found = {one["id"]: one for one in desk.seen["safeguards"]}
    assert (found["logs"]["status"], found["logs"]["evidence"]) == ("in_place", [PROOF])
    assert (found["oversight"]["status"], found["oversight"]["evidence"]) == ("missing", [])
    assert found["inputs"]["status"] is None
    # One entry for each, and none for what stays the same.
    several(desk, ("logs", "in_place", ""), ("inputs", "in_place", ""))
    events = AuditEvent.objects.filter(event="review.safeguard_set")
    logged = [(one.changes["control"][1], *one.changes["status"]) for one in events]
    assert sorted(logged, key=str) == [
        ("Its logs are kept", "planned", "in_place"),
        ("Its logs are kept", None, "planned"),
        ("The input data fits the purpose", None, "in_place"),
        ("Trained people oversee it", None, "missing"),
    ]


@pytest.mark.parametrize(
    "wrong",
    [
        [],
        [("magic", "in_place", "")],
        [("logs", "in_place", ""), ("logs", "missing", "")],
        [("logs", "in_place", ""), ("oversight", "not_needed", " ")],
    ],
)
def test_several_are_saved_together_or_not_at_all(
    desk: Desk, wrong: list[tuple[str, str, str]]
) -> None:
    answer = several(desk, *wrong)
    assert (answer.status_code, answer.json()["code"]) == (400, "invalid")
    assert Review.objects.get().safeguards == {}


def test_an_approver_does_not_fill_in_several(desk: Desk, paul: Desk) -> None:
    assert several(paul, ("logs", "in_place", "")).status_code == 403


def test_nothing_is_sent_while_a_safeguard_is_empty(desk: Desk) -> None:
    desk.write()
    known = Review.objects.get().safeguards
    Review.objects.update(safeguards={k: v for k, v in known.items() if k != "logs"})
    desk.look()
    assert desk.seen["missing"] == ["safeguards"]
    assert desk.submit().json()["code"] == "incomplete"
    # A gap is an answer.
    put(desk, "logs", status="missing")
    assert desk.submit().status_code == 200


def test_a_stricter_level_asks_for_more(desk: Desk, rita: Desk, paul: Desk) -> None:
    desk.write()
    desk.do("put", "screening", answers={**SCREENING, "area": ["none"]})
    Review.objects.update(
        safeguards={one: SAFE for one in ("fairness", "vendor", "retirement", "literacy")}
    )
    desk.look()
    desk.submit()
    rita.look()
    assert rita.classify("high", "It decides who is invited.").status_code == 200
    paul.look()
    assert paul.decide().json()["code"] == "safeguards_missing"
    rita.do("post", "return", note="Please add the safeguards.")
    desk.look()
    # The answers still say "no special duties", but the list follows the reviewer now.
    assert desk.seen["missing"] == ["safeguards"]
    assert "oversight" in [one["id"] for one in desk.seen["safeguards"]]


def test_the_next_review_starts_with_what_the_last_one_said(
    desk: Desk, rita: Desk, owner: Membership, system: AISystem
) -> None:
    desk.write()
    desk.do("post", "withdraw", note="")
    second = Desk(owner, start_review(owner, system.pk).pk)
    for part in ("need", "screening", "safeguards"):
        assert second.seen[part] == desk.seen[part]
    assert [one["harm"] for one in second.seen["risks"]] == [
        one["harm"] for one in desk.seen["risks"]
    ]
    assert second.seen["missing"] == []
    assert second.seen["steps"] == []
    # It is a copy, and the old review stays as it was.
    risk = second.seen["risks"][0]["id"]
    send(second.client, "delete", f"{second.path}/risks/{risk}?based_on=1")
    assert len(desk.look()["risks"]) == 1


# --- conditions


@pytest.fixture
def gap(desk: Desk, rita: Desk, paul: Desk) -> Desk:
    """An approver, in front of a review where nobody has trained the people yet."""
    desk.write()
    put(desk, "oversight", status="planned")
    desk.submit()
    rita.look()
    rita.classify()
    paul.look()
    return paul


def test_a_gap_needs_a_condition(gap: Desk, desk: Desk, owner: Membership) -> None:
    refused = gap.decide()
    assert refused.json()["code"] == "gap_without_condition"
    assert "Trained people oversee it" in refused.json()["detail"]
    assert gap.decide(conditions=[condition(owner)]).json()["code"] == "gap_without_condition"
    asked = condition(owner, control="oversight")
    assert gap.decide(conditions=[asked]).status_code == 200
    (found,) = gap.seen["conditions"]
    assert (found["person"], found["done_at"], found["may_complete"]) == ("Olga", None, False)
    basis = Decision.objects.get().basis
    assert basis["conditions"] == [{"text": "Train them.", "person": "Olga", "due": in_days(30)}]

    address = f"organisations/{owner.organisation_id}/conditions"
    (row,) = send(desk.client, "get", address).json()
    assert (row["system_name"], row["may_complete"]) == ("CV screening", True)


@pytest.mark.parametrize(
    ("other", "code"),
    [
        ({"due": in_days(-1)}, "invalid"),
        ({"due": in_days(366)}, "invalid"),
        ({"text": " "}, "invalid"),
        ({"person_id": str(uuid4())}, "not_a_member"),
    ],
)
def test_incomplete_conditions(
    gap: Desk, owner: Membership, other: dict[str, Any], code: str
) -> None:
    asked = condition(owner, control="oversight", **other)
    assert gap.decide(conditions=[asked]).json()["code"] == code
    assert not Decision.objects.exists()


def test_a_rejection_has_no_conditions(gap: Desk, owner: Membership) -> None:
    wrong = gap.decide(outcome="rejected", valid_until=None, conditions=[condition(owner)])
    assert wrong.json()["code"] == "invalid"
    assert gap.decide(outcome="rejected", valid_until=None).status_code == 200


def test_somebody_of_another_organisation_cannot_be_responsible(gap: Desk) -> None:
    stranger = join(create_organisation("Contoso", person("Eve")), "Sam", Role.CONTRIBUTOR)
    asked = condition(stranger, control="oversight")
    assert gap.decide(conditions=[asked]).json()["code"] == "not_a_member"


def done(client: Any, org: Organisation, **other: Any) -> Any:
    address = f"organisations/{org.pk}/conditions/{Condition.objects.get().pk}/done"
    return send(client, "post", address, {"note": "Trained.", "url": PROOF["url"], **other})


def test_who_can_record_that_a_condition_is_met(
    gap: Desk, desk: Desk, org: Organisation, owner: Membership
) -> None:
    gap.decide(conditions=[condition(owner, control="oversight")])
    for role in (Role.CONTRIBUTOR, Role.APPROVER, Role.AUDITOR, Role.ADMIN):
        assert done(client_of(join(org, role.value, role)), org).status_code == 403
    assert done(desk.client, org, note=" ").json()["code"] == "invalid"
    assert done(desk.client, org, url="javascript:alert(1)").json()["code"] == "invalid"
    answer = done(desk.client, org)
    assert answer.status_code == 200
    (found,) = answer.json()["conditions"]
    assert (found["done_by"], found["done_note"], found["may_complete"]) == (
        "Olga",
        "Trained.",
        False,
    )
    again = done(client_of(join(org, "Ron", Role.REVIEWER)), org)
    assert again.json()["code"] == "already_done"
    assert send(desk.client, "get", f"organisations/{org.pk}/conditions").json() == []
    event = AuditEvent.objects.get(event="review.condition_done")
    assert "Trained" not in str(event.changes)


def test_an_overdue_condition_opens_the_approval_again(
    gap: Desk, desk: Desk, org: Organisation, owner: Membership
) -> None:
    gap.decide(conditions=[condition(owner, control="oversight")])
    assert gap.seen["decision"]["standing"] == "approved"
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("ALTER TABLE reviews_condition DISABLE TRIGGER condition_done_once")
        cursor.execute(
            "UPDATE reviews_condition SET due = %s", [timezone.now().date() - timedelta(days=1)]
        )
    assert gap.look()["decision"]["standing"] == "overdue"
    (row,) = send(desk.client, "get", f"organisations/{org.pk}/reviews").json()
    assert row["decision"]["standing"] == "overdue"
    done(desk.client, org)
    assert gap.look()["decision"]["standing"] == "approved"


def test_another_organisation_cannot_touch_a_condition(gap: Desk, owner: Membership) -> None:
    gap.decide(conditions=[condition(owner, control="oversight")])
    other = create_organisation("Contoso", person("Eve"))
    client = client_of(join(other, "Ron", Role.REVIEWER))
    assert done(client, other).status_code == 404
    assert send(client, "get", f"organisations/{other.pk}/conditions").json() == []


def test_the_database_keeps_conditions(gap: Desk, owner: Membership) -> None:
    gap.decide(conditions=[condition(owner, control="oversight")])
    for statement in (
        "UPDATE reviews_condition SET due = due + 1",
        "UPDATE reviews_condition SET text = 'x', done_at = now()",
        "DELETE FROM reviews_condition",
    ):
        with pytest.raises(ProgrammingError, match="final"):
            with transaction.atomic(), connection.cursor() as cursor:
                cursor.execute(statement)
    with pytest.raises(IntegrityError, match="condition_done_is_complete"):
        with transaction.atomic():
            Condition.objects.update(done_at=timezone.now(), done_by=owner.user)
    Condition.objects.update(done_at=timezone.now(), done_by=owner.user, done_note="Done.")
    with pytest.raises(ProgrammingError, match="final"), transaction.atomic():
        Condition.objects.update(done_note="Something else.")

    other = create_organisation("Contoso", person("Eve"))
    with pytest.raises(IntegrityError, match="condition_decision_same_organisation"):
        with transaction.atomic():
            Condition.objects.create(
                organisation=other,
                decision=Decision.objects.get(),
                text="x",
                person=owner.user,
                due=timezone.now().date(),
            )
