import threading
from datetime import timedelta
from typing import Any

import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.classification.rules import RULES
from apps.registry.models import AISystem
from apps.registry.services import Outdated, assign_owner, describe_system
from apps.reviews.models import Decision, Review, Step
from apps.reviews.services import decide_review, digest, standing, start_review
from apps.tenancy.models import Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

from .test_registry import TEXTS, make
from .test_reviews import ANSWERS, RISK, Desk, in_days
from .test_tenancy import client_of, join, person, send

pytestmark = pytest.mark.django_db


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
    """The owner's page, after they sent the review."""
    desk = Desk(owner, start_review(owner, system.pk).pk)
    desk.write()
    desk.submit()
    return desk


@pytest.fixture
def rita(org: Organisation, desk: Desk) -> Desk:
    return Desk(join(org, "Rita", Role.REVIEWER), desk.seen["id"])


@pytest.fixture
def paul(org: Organisation, desk: Desk, rita: Desk) -> Desk:
    """An approver, after a reviewer confirmed the level."""
    assert rita.classify().status_code == 200
    return Desk(join(org, "Paul", Role.APPROVER), desk.seen["id"])


def record(desk: Desk) -> Any:
    return send(desk.client, "get", f"{desk.path}/decision").json()


def test_an_old_record_still_shows_what_was_approved(
    desk: Desk, paul: Desk, owner: Membership, system: AISystem
) -> None:
    assert send(desk.client, "get", f"{desk.path}/decision").status_code == 404
    until = in_days(365)
    assert paul.decide(valid_until=until).status_code == 200
    assert (paul.seen["state"], paul.seen["moves"]) == ("decided", [])
    approved = {"outcome": "approved", "valid_until": until, "version": 1, "level": "high"}
    assert paul.seen["decision"] == {**approved, "standing": "approved"}

    before = record(desk)
    assert before["intact"]
    basis = before["basis"]
    safeguards = basis["assessment"]["safeguards"]
    assert {one["status"] for one in safeguards} == {"in_place"}
    assert basis["assessment"] == {**ANSWERS, "risks": [RISK], "safeguards": safeguards}
    level = basis["classification"]
    assert (level["level"], level["confirmed"]["level"]) == ("high", "high")
    assert (level["confirmed"]["by"], level["rules"]) == ("Rita", RULES)
    assert "Article 26(2)" in [duty["article"] for duty in level["duties"]]
    assert (basis["submitted_by"], basis["decided_by"]) == ("Olga", "Paul")
    assert basis["reason"] == "People decide."

    # Everything that it was based on changes.
    describe_system(owner, system.pk, based_on=1, reason="", **{**TEXTS, "model": "Hirely 2"})
    AISystem.objects.filter(pk=system.pk).update(name="Renamed")
    assign_owner(owner, system.pk, None)
    after = record(desk)
    assert after["basis"] == basis
    assert after["basis"]["description"]["model"] == ""
    assert (after["standing"], after["intact"]) == ("changed", True)

    event = AuditEvent.objects.get(event="review.decided")
    assert event.changes["outcome"] == [None, "approved"]
    assert "People" not in str(event.changes)


def test_a_rejection_ends_the_review_and_the_next_one_can_start(
    desk: Desk, paul: Desk, system: AISystem
) -> None:
    assert paul.decide(outcome="rejected", valid_until=None).status_code == 200
    assert paul.seen["decision"]["standing"] == "rejected"
    address = f"organisations/{system.organisation_id}/systems/{system.pk}/reviews"
    assert send(desk.client, "post", address).status_code == 201
    rows = send(desk.client, "get", address).json()["reviews"]
    assert [row["decision"] and row["decision"]["outcome"] for row in rows] == [None, "rejected"]


@pytest.mark.parametrize(
    "wrong",
    [
        {"valid_until": None},
        {"valid_until": in_days(0)},
        {"valid_until": in_days(800)},
        {"outcome": "rejected"},
        {"reason": " "},
        {"outcome": "approved_forever"},
    ],
)
def test_an_incomplete_decision_is_refused(paul: Desk, wrong: dict[str, Any]) -> None:
    answer = paul.decide(**wrong)
    assert (answer.status_code, answer.json()["code"]) == (400, "invalid")
    assert not Decision.objects.exists()


@pytest.mark.parametrize("why", ["owner", "sender", "both"])
def test_nobody_decides_about_their_own_system(
    org: Organisation, desk: Desk, owner: Membership, system: AISystem, why: str
) -> None:
    other = join(org, "Carl", Role.CONTRIBUTOR, Role.APPROVER)
    Membership.objects.filter(pk=owner.pk).update(roles=["contributor", "approver"])
    who = desk
    if why != "both":
        assign_owner(owner, system.pk, other.pk)
        who = Desk(other, desk.seen["id"]) if why == "owner" else desk
    who.look()
    assert who.seen["moves"] == ["return"]
    for outcome, until in (("approved", in_days(9)), ("rejected", None)):
        answer = who.decide(outcome=outcome, valid_until=until)
        assert (answer.status_code, answer.json()["code"]) == (400, "own_review")


def test_an_approval_needs_an_owner_and_the_current_description(
    paul: Desk, org: Organisation, owner: Membership, system: AISystem
) -> None:
    describe_system(owner, system.pk, based_on=1, reason="", **{**TEXTS, "model": "Hirely 2"})
    assert paul.decide().json()["code"] == "description_changed"
    assign_owner(owner, system.pk, None)
    assert paul.decide().json()["code"] == "no_owner"
    AISystem.objects.filter(pk=system.pk).update(stage="retired")
    assert paul.decide().json()["code"] == "system_retired"
    assert paul.look()["moves"] == ["return", "reject"]
    assert paul.decide(outcome="rejected", valid_until=None).status_code == 200


@pytest.mark.django_db(transaction=True)
def test_two_approvers_at_the_same_moment() -> None:
    org = create_organisation("Northwind", person("Ada"))
    owner = join(org, "Olga", Role.CONTRIBUTOR)
    desk = Desk(owner, start_review(owner, make(owner, owner).pk).pk)
    desk.write()
    desk.submit()
    rita = Desk(join(org, "Rita", Role.REVIEWER), desk.seen["id"])
    rita.classify()
    start = threading.Barrier(2)
    outcomes: list[str] = []

    def decide(actor: Membership, outcome: str) -> None:
        start.wait()
        try:
            decide_review(
                actor,
                Review.objects.get().pk,
                based_on=rita.seen["revision"],
                outcome=outcome,
                reason="x",
                valid_until=timezone.now().date() if outcome == "approved" else None,
                conditions=[],
            )
            outcomes.append("decided")
        except Outdated:
            outcomes.append("outdated")
        finally:
            connection.close()

    threads = [
        threading.Thread(target=decide, args=(join(org, name, Role.APPROVER), outcome))
        for name, outcome in (("Paul", "approved"), ("Pia", "rejected"))
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
    assert sorted(outcomes) == ["decided", "outdated"]
    assert Decision.objects.count() == 1


@pytest.mark.parametrize(
    ("days", "latest", "expected"),
    [(0, 1, "approved"), (-1, 1, "expired"), (5, 2, "changed"), (-1, 2, "expired")],
)
def test_what_an_approval_is_worth_today(days: int, latest: int, expected: str) -> None:
    decision = Decision(
        valid_until=timezone.now().date() + timedelta(days=days),
        basis={"description": {"number": 1}},
    )
    assert standing(decision, latest) == expected


def test_another_organisation_finds_no_record(paul: Desk) -> None:
    paul.decide()
    other = create_organisation("Contoso", person("Eve"))
    client = client_of(join(other, "Pete", Role.APPROVER))
    address = f"organisations/{other.pk}/reviews/{paul.seen['id']}/decision"
    assert send(client, "get", address).status_code == 404


# --- what the database refuses by itself


def test_the_database_refuses_a_decision_about_ones_own_system(
    desk: Desk, paul: Desk, owner: Membership
) -> None:
    approver = Membership.objects.get(user__name="Paul").user
    good = {
        "organisation": owner.organisation,
        "review_id": desk.seen["id"],
        "submission": Step.objects.get(),
        "outcome": "approved",
        "valid_until": timezone.now().date(),
        "decided_by": approver,
        "submitted_by": owner.user,
        "owner": owner.user,
        "basis": {},
        "digest": "",
    }
    ada = Membership.objects.get(user__name="Ada").user
    for wrong, name in (
        ({"decided_by": owner.user, "owner": ada}, "decision_not_by_submitter"),
        ({"decided_by": ada, "owner": ada}, "decision_not_by_owner"),
        ({"valid_until": None}, "decision_outcome_valid"),
        ({"owner": None}, "decision_outcome_valid"),
        ({"outcome": "rejected"}, "decision_outcome_valid"),
    ):
        with pytest.raises(IntegrityError, match=name), transaction.atomic():
            Decision.objects.create(**{**good, **wrong})

    # A submission of another review.
    second = make(owner, owner)
    review = start_review(owner, second.pk)
    with pytest.raises(IntegrityError, match="decision_submission_same_review"):
        with transaction.atomic():
            Decision.objects.create(**{**good, "review_id": review.pk})


def test_not_even_the_owner_of_the_table_can_change_a_decision(paul: Desk) -> None:
    paul.decide()
    for statement in ("UPDATE reviews_decision SET outcome = 'x'", "DELETE FROM reviews_decision"):
        with pytest.raises(ProgrammingError, match="final"):
            with transaction.atomic(), connection.cursor() as cursor:
                cursor.execute(statement)
    # Somebody who switches the trigger off is noticed by the fingerprint.
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("ALTER TABLE reviews_decision DISABLE TRIGGER decision_no_change")
        cursor.execute("""UPDATE reviews_decision SET basis = basis || '{"reason": "Other"}'""")
    assert record(paul)["intact"] is False


def test_the_fingerprint_does_not_depend_on_the_order() -> None:
    assert digest({"a": "ü", "b": 1}) == digest({"b": 1, "a": "ü"}) != digest({"a": "u", "b": 1})
