"""Everything that changes a review. Each function locks the system first and then the review."""

from enum import StrEnum
from typing import Any
from uuid import UUID

from django.core.exceptions import PermissionDenied
from django.db import transaction

from apps.audit.services import Event, record
from apps.registry.models import AISystem, Stage, SystemVersion
from apps.registry.services import Outdated, lock_system
from apps.tenancy.models import Membership
from apps.tenancy.permissions import Action, may
from apps.tenancy.services import Refused

from .models import ANSWERS, OPEN, WRITING, Kind, Review, Risk, State, Step

MOST_RISKS = 50


class Move(StrEnum):
    """What a person can do with a review that exists."""

    EDIT = "edit"
    SUBMIT = "submit"
    RETURN = "return"
    WITHDRAW = "withdraw"


# For each move: the right it needs, and the states in which it is possible. Nothing else decides.
MOVES: dict[Move, tuple[Action, tuple[State, ...]]] = {
    Move.EDIT: (Action.EDIT_SYSTEM, WRITING),
    Move.SUBMIT: (Action.SUBMIT_REVIEW, WRITING),
    Move.RETURN: (Action.RETURN_REVIEW, (State.IN_REVIEW,)),
    Move.WITHDRAW: (Action.EDIT_SYSTEM, WRITING),
}


def _may(actor: Membership, action: Action, system: AISystem) -> bool:
    return may(action, actor.roles, owns=system.owner_id == actor.pk)


def moves(actor: Membership, review: Review) -> list[Move]:
    return [
        move
        for move, (action, states) in MOVES.items()
        if review.state in states and _may(actor, action, review.system)
    ]


def _has_open_review(system: AISystem) -> bool:
    return Review.objects.filter(system=system, state__in=OPEN).exists()


def may_start(actor: Membership, system: AISystem) -> bool:
    return (
        system.stage != Stage.RETIRED
        and _may(actor, Action.EDIT_SYSTEM, system)
        and not _has_open_review(system)
    )


def missing(review: Review) -> list[str]:
    """What has to be written before the review can be sent."""
    empty = [name for name in ANSWERS if not getattr(review, name)]
    return empty if review.risks.exists() else [*empty, "risks"]


def latest_version(system: AISystem) -> SystemVersion:
    return system.versions.select_related("created_by").order_by("-number")[0]


def _record(
    event: Event, actor: Membership, review: Review, **changes: tuple[Any, Any] | None
) -> None:
    # Which parts, and not their text: the log isn't the place for what somebody wrote.
    name = review.system.name
    record(
        event,
        organisation_id=actor.organisation_id,
        actor_id=actor.user_id,
        record_id=review.pk,
        changes={"name": (name, name), **{key: pair for key, pair in changes.items() if pair}},
    )


def _begin(actor: Membership, review_id: UUID, move: Move, based_on: int) -> Review:
    """Locks the review, and checks that this person can make this move now."""
    mine = Review.objects.filter(organisation_id=actor.organisation_id)
    system = lock_system(actor, mine.get(pk=review_id).system_id)
    review = mine.select_for_update().get(pk=review_id)
    review.system = system
    action, states = MOVES[move]
    if not _may(actor, action, system):
        raise PermissionDenied("You can't do this with this review.")
    if review.revision != based_on:
        raise Outdated
    if review.state not in states:
        raise Refused("wrong_state", "This isn't possible in the current state of the review.")
    return review


def _save(review: Review, **new: Any) -> None:
    for field, value in new.items():
        setattr(review, field, value)
    review.revision += 1
    review.save(update_fields=[*new, "revision"])


def _step(
    actor: Membership,
    review: Review,
    kind: Kind,
    version: SystemVersion,
    note: str = "",
    content: Any = None,
) -> None:
    Step.objects.create(
        organisation_id=actor.organisation_id,
        review=review,
        number=review.steps.count() + 1,
        kind=kind,
        by_id=actor.user_id,
        version=version,
        note=note,
        content=content,
    )


@transaction.atomic
def start_review(actor: Membership, system_id: UUID) -> Review:
    system = lock_system(actor, system_id)
    if not _may(actor, Action.EDIT_SYSTEM, system):
        raise PermissionDenied("Only the owner or a reviewer can start a review.")
    if system.stage == Stage.RETIRED:
        raise Refused("system_retired", "This system is retired, so there is nothing to review.")
    if _has_open_review(system):
        raise Refused("already_open", "This system already has an open review.")
    review = Review.objects.create(
        organisation_id=actor.organisation_id, system=system, started_by_id=actor.user_id
    )
    _record(Event.REVIEW_STARTED, actor, review)
    return review


@transaction.atomic
def write_assessment(actor: Membership, review_id: UUID, *, based_on: int, **answers: str) -> None:
    review = _begin(actor, review_id, Move.EDIT, based_on)
    changed = [name for name in ANSWERS if getattr(review, name) != answers[name]]
    if changed:
        _save(review, **answers)
        _record(Event.REVIEW_ASSESSED, actor, review, parts=(None, changed))


@transaction.atomic
def add_risk(actor: Membership, review_id: UUID, *, based_on: int, **risk: str) -> None:
    review = _begin(actor, review_id, Move.EDIT, based_on)
    if review.risks.count() >= MOST_RISKS:
        raise Refused("too_many_risks", f"A review can have {MOST_RISKS} risks. Combine some.")
    Risk.objects.create(organisation_id=actor.organisation_id, review=review, **risk)
    _save(review)
    _record(Event.REVIEW_RISK_ADDED, actor, review, severity=(None, risk["severity"]))


@transaction.atomic
def change_risk(
    actor: Membership, review_id: UUID, risk_id: UUID, *, based_on: int, **wanted: str
) -> None:
    review = _begin(actor, review_id, Move.EDIT, based_on)
    risk = review.risks.get(pk=risk_id)
    changed = [name for name, value in wanted.items() if getattr(risk, name) != value]
    if not changed:
        return
    before = risk.severity
    for name, value in wanted.items():
        setattr(risk, name, value)
    risk.save(update_fields=list(wanted))
    _save(review)
    _record(
        Event.REVIEW_RISK_CHANGED,
        actor,
        review,
        parts=(None, changed),
        severity=(before, risk.severity) if "severity" in changed else None,
    )


@transaction.atomic
def remove_risk(actor: Membership, review_id: UUID, risk_id: UUID, *, based_on: int) -> None:
    review = _begin(actor, review_id, Move.EDIT, based_on)
    risk = review.risks.get(pk=risk_id)
    risk.delete()
    _save(review)
    _record(Event.REVIEW_RISK_REMOVED, actor, review, severity=(risk.severity, None))


@transaction.atomic
def submit_review(actor: Membership, review_id: UUID, *, based_on: int, version: int) -> None:
    """`version` is the description that the person saw. They answer for that one, too."""
    review = _begin(actor, review_id, Move.SUBMIT, based_on)
    latest = latest_version(review.system)
    if latest.number != version:
        raise Outdated
    if missing(review):
        raise Refused("incomplete", "Answer every question and add at least one risk first.")
    risks = review.risks.order_by("created_at", "id")
    content = {
        **{name: getattr(review, name) for name in ANSWERS},
        "risks": list(risks.values("harm", "who", "severity", "treatment")),
    }
    _step(actor, review, Kind.SUBMITTED, latest, content=content)
    _save(review, state=State.IN_REVIEW)
    _record(Event.REVIEW_SUBMITTED, actor, review, version=(None, latest.number))


@transaction.atomic
def return_review(actor: Membership, review_id: UUID, *, based_on: int, note: str) -> None:
    review = _begin(actor, review_id, Move.RETURN, based_on)
    sent = review.steps.select_related("version").order_by("-number")[0]
    _step(actor, review, Kind.RETURNED, sent.version, note)
    _save(review, state=State.CHANGES_REQUESTED)
    _record(Event.REVIEW_RETURNED, actor, review)


@transaction.atomic
def withdraw_review(actor: Membership, review_id: UUID, *, based_on: int, note: str) -> None:
    review = _begin(actor, review_id, Move.WITHDRAW, based_on)
    _step(actor, review, Kind.WITHDRAWN, latest_version(review.system), note)
    _save(review, state=State.WITHDRAWN)
    _record(Event.REVIEW_WITHDRAWN, actor, review)
