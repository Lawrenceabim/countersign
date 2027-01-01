"""A reviewer's answer to the suggested level, and what depends on it."""

from typing import Any

import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction

from apps.audit.models import AuditEvent
from apps.classification.rules import QUESTIONS, suggestion
from apps.registry.models import AISystem
from apps.registry.services import assign_owner
from apps.reviews.models import Classification, Review, Step
from apps.reviews.services import start_review
from apps.tenancy.models import Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

from .test_registry import make
from .test_reviews import SCREENING, Desk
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
    return Desk(owner, start_review(owner, system.pk).pk)


def ready(desk: Desk, **answers: list[str]) -> None:
    desk.write()
    assert desk.do("put", "screening", answers={**SCREENING, **answers}).status_code == 200
    assert desk.submit().status_code == 200


def at(org: Organisation, name: str, role: Role, desk: Desk) -> Desk:
    return Desk(join(org, name, role), desk.seen["id"])


def test_the_owner_sees_the_suggestion_while_writing(desk: Desk) -> None:
    assert not desk.seen["classification"]
    desk.do("put", "screening", answers={"is_ai": ["yes"], "profiling": ["yes"]})
    # No area was chosen, so the question about profiling doesn't matter yet.
    assert desk.seen["screening"] == {"is_ai": ["yes"]}
    assert desk.seen["classification"]["level"] == "unclear"
    assert "screening" in desk.seen["missing"]
    desk.do("put", "screening", answers=SCREENING)
    found = desk.seen["classification"]
    assert (found["level"], found["confirmed"]) == ("high", None)
    assert "screening" not in desk.seen["missing"]
    events = AuditEvent.objects.filter(event="review.screened").order_by("created_at")
    assert [event.changes["level"] for event in events] == [[None, "unclear"], [None, "high"]]


@pytest.mark.parametrize("wrong", [{"x": ["yes"]}, {"is_ai": ["maybe"]}, {"is_ai": "yes"}, []])
def test_impossible_answers_are_refused(desk: Desk, wrong: Any) -> None:
    answer = desk.do("put", "screening", answers=wrong)
    assert (answer.status_code, answer.json()["code"]) == (400, "invalid")


def test_nobody_approves_before_a_reviewer_confirmed(org: Organisation, desk: Desk) -> None:
    ready(desk)
    paul = at(org, "Paul", Role.APPROVER, desk)
    assert paul.decide().json()["code"] == "not_classified"
    # Rejecting is always possible. The record then says that nobody confirmed a level.
    assert paul.seen["moves"] == ["return", "reject"]
    assert paul.decide(outcome="rejected", valid_until=None).status_code == 200
    assert paul.seen["decision"]["level"] is None


def test_another_level_needs_a_reason(org: Organisation, desk: Desk) -> None:
    ready(desk, practice=["unknown"])
    rita = at(org, "Rita", Role.REVIEWER, desk)
    assert rita.seen["classification"]["level"] == "unclear"
    assert rita.classify("unclear").json()["code"] == "invalid"
    assert rita.classify("high", " ").json()["code"] == "reason_missing"
    assert rita.classify("high", "The vendor ruled the practices out.").status_code == 200
    found = rita.seen["classification"]
    assert (found["level"], found["confirmed"]["level"], found["confirmed"]["by"]) == (
        "unclear",
        "high",
        "Rita",
    )
    event = AuditEvent.objects.get(event="review.classified")
    assert event.changes["level"] == ["unclear", "high"]
    assert "vendor" not in str(event.changes)


def test_a_prohibited_practice_blocks_until_a_reviewer_clears_it(
    org: Organisation, desk: Desk
) -> None:
    ready(desk, practice=["emotions"])
    rita, paul = at(org, "Rita", Role.REVIEWER, desk), at(org, "Paul", Role.APPROVER, desk)
    assert rita.classify("prohibited").status_code == 200
    paul.look()
    assert paul.decide().json()["code"] == "prohibited"
    assert "approve" not in paul.seen["moves"]

    # Rita was wrong. The newest answer counts, and the first one stays.
    assert rita.classify("high", "It reads tiredness of drivers, for safety.").status_code == 200
    assert paul.decide().json()["code"] == "outdated"
    paul.look()
    assert paul.decide().status_code == 200
    assert Classification.objects.count() == 2


def test_a_new_submission_needs_a_new_answer(org: Organisation, desk: Desk) -> None:
    ready(desk)
    rita, paul = at(org, "Rita", Role.REVIEWER, desk), at(org, "Paul", Role.APPROVER, desk)
    rita.classify()
    rita.do("post", "return", note="Is it used for credit too?")
    desk.look()
    assert desk.seen["classification"]["confirmed"] is None
    desk.submit()
    paul.look()
    assert paul.decide().json()["code"] == "not_classified"
    rita.look()
    assert rita.classify().status_code == 200
    paul.look()
    assert paul.decide().status_code == 200


@pytest.mark.parametrize("why", ["owner", "sender"])
def test_nobody_confirms_the_level_of_their_own_system(
    org: Organisation, desk: Desk, owner: Membership, system: AISystem, why: str
) -> None:
    other = join(org, "Carl", Role.CONTRIBUTOR, Role.REVIEWER)
    Membership.objects.filter(pk=owner.pk).update(roles=["contributor", "reviewer"])
    ready(desk)
    assign_owner(owner, system.pk, other.pk)
    who = Desk(other, desk.seen["id"]) if why == "owner" else desk
    who.look()
    assert "classify" not in who.seen["moves"]
    assert who.classify().json()["code"] == "own_review"


def test_what_was_sent_before_there_were_questions(org: Organisation, desk: Desk) -> None:
    """Reviews that were open when this was released go back to the owner once."""
    desk.write()
    Review.objects.update(screening={})
    desk.look()
    Review.objects.update(screening=SCREENING)
    desk.submit()
    Review.objects.update(screening={})
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("ALTER TABLE reviews_step DISABLE TRIGGER USER")
        cursor.execute("UPDATE reviews_step SET content = content - 'classification'")
    rita, paul = at(org, "Rita", Role.REVIEWER, desk), at(org, "Paul", Role.APPROVER, desk)
    assert rita.seen["classification"] is None
    assert rita.seen["moves"] == ["return"]
    assert rita.classify().json()["code"] == "not_screened"
    assert paul.decide().json()["code"] == "not_screened"
    assert paul.decide(outcome="rejected", valid_until=None).status_code == 200


def test_the_suggestion_stays_as_it_was_sent(org: Organisation, desk: Desk) -> None:
    ready(desk)
    sent = Step.objects.get().content
    assert sent and sent["classification"] == suggestion(SCREENING)
    Review.objects.update(screening={**SCREENING, "area": ["none"]})
    assert desk.look()["classification"]["level"] == "high"


def test_everybody_gets_the_questions(org: Organisation) -> None:
    client = client_of(join(org, "Odd", Role.AUDITOR))
    found = send(client, "get", f"organisations/{org.pk}/screening-questions").json()
    assert [one["id"] for one in found] == [question.id for question in QUESTIONS]


# --- what the database refuses by itself


def test_the_database_keeps_the_rules_too(org: Organisation, desk: Desk, owner: Membership) -> None:
    ready(desk)
    rita = join(org, "Rita", Role.REVIEWER).user
    good = {
        "organisation": org,
        "review_id": desk.seen["id"],
        "submission": Step.objects.get(),
        "level": "high",
        "suggested": "high",
        "by": rita,
        "submitted_by": owner.user,
        "owner": owner.user,
    }
    ada = Membership.objects.get(user__name="Ada").user
    for wrong, name in (
        ({"level": "unclear", "suggested": "unclear"}, "classification_level_valid"),
        ({"level": "minimal"}, "classification_change_has_reason"),
        ({"by": owner.user, "owner": ada}, "classification_not_by_submitter"),
        ({"by": ada, "owner": ada}, "classification_not_by_owner"),
    ):
        with pytest.raises(IntegrityError, match=name), transaction.atomic():
            Classification.objects.create(**{**good, **wrong})
    review = start_review(owner, make(owner, owner).pk)
    with pytest.raises(IntegrityError, match="classification_submission_same_review"):
        with transaction.atomic():
            Classification.objects.create(**{**good, "review_id": review.pk})

    Classification.objects.create(**good)
    for statement in (
        "UPDATE reviews_classification SET level = 'minimal'",
        "DELETE FROM reviews_classification",
    ):
        with pytest.raises(ProgrammingError, match="final"):
            with transaction.atomic(), connection.cursor() as cursor:
                cursor.execute(statement)
