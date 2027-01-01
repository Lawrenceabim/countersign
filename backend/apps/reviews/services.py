"""Everything that changes a review. Each function locks the system first and then the review."""

import hashlib
import json
from datetime import date, timedelta
from enum import StrEnum
from typing import Any
from uuid import UUID

from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone

from apps.audit.services import Event, record
from apps.classification import rules
from apps.classification.rules import Level
from apps.registry.models import DESCRIPTION, AISystem, Stage, SystemVersion
from apps.registry.services import Outdated, lock_system
from apps.tenancy.models import Membership
from apps.tenancy.permissions import Action, may
from apps.tenancy.services import Refused

from .models import (
    ANSWERS,
    OPEN,
    WRITING,
    Classification,
    Decision,
    Kind,
    Outcome,
    Review,
    Risk,
    State,
    Step,
)

MOST_RISKS = 50
# Without a limit, somebody would approve a system until 2099, and nobody would look at it again.
LONGEST_APPROVAL = timedelta(days=2 * 366)


class Move(StrEnum):
    """What a person can do with a review that exists."""

    EDIT = "edit"
    SUBMIT = "submit"
    RETURN = "return"
    WITHDRAW = "withdraw"
    CLASSIFY = "classify"
    APPROVE = "approve"
    REJECT = "reject"


# For each move: the right it needs, and the states in which it is possible. Nothing else decides.
MOVES: dict[Move, tuple[Action, tuple[State, ...]]] = {
    Move.EDIT: (Action.EDIT_SYSTEM, WRITING),
    Move.SUBMIT: (Action.SUBMIT_REVIEW, WRITING),
    Move.RETURN: (Action.RETURN_REVIEW, (State.IN_REVIEW,)),
    Move.WITHDRAW: (Action.EDIT_SYSTEM, WRITING),
    Move.CLASSIFY: (Action.CONFIRM_CLASSIFICATION, (State.IN_REVIEW,)),
    Move.APPROVE: (Action.DECIDE_REVIEW, (State.IN_REVIEW,)),
    Move.REJECT: (Action.DECIDE_REVIEW, (State.IN_REVIEW,)),
}


def _may(actor: Membership, action: Action, system: AISystem) -> bool:
    return may(action, actor.roles, owns=system.owner_id == actor.pk)


def moves(actor: Membership, review: Review) -> list[Move]:
    return [
        move
        for move, (action, states) in MOVES.items()
        if review.state in states
        and _may(actor, action, review.system)
        and not _obstacle(actor, review, move)
    ]


def _last_step(review: Review) -> Step:
    return review.steps.select_related("by", "version__created_by").order_by("-number")[0]


def _sent(review: Review) -> tuple[Step, dict[str, Any]]:
    """The submission that somebody is judging, and what it said. Only while it is in review."""
    step = _last_step(review)
    return step, step.content or {}


def _obstacle(actor: Membership, review: Review, move: Move) -> Refused | None:
    """Why this person can't judge this review, or why nobody can approve it now."""
    if move not in (Move.CLASSIFY, Move.APPROVE, Move.REJECT):
        return None
    system = review.system
    sent, content = _sent(review)
    if system.owner_id == actor.pk or sent.by_id == actor.user_id:
        return Refused("own_review", "You look after this system or sent it. Someone else decides.")
    if move == Move.REJECT:
        return None
    if "classification" not in content:
        return Refused(
            "not_screened",
            "This was sent before there were questions about the EU AI Act. Ask for changes, so "
            "that the owner answers them.",
        )
    if move == Move.CLASSIFY:
        return None
    if system.stage == Stage.RETIRED:
        return Refused("system_retired", "This system is retired, so there is nothing to approve.")
    if system.owner_id is None:
        return Refused("no_owner", "Nobody looks after this system. It needs an owner first.")
    if latest_version(system).number != sent.version.number:
        return Refused(
            "description_changed",
            "The system was described again after this was sent. Ask for changes, so that the "
            "owner sends the current description.",
        )
    confirmed = confirmed_level(review, sent)
    if confirmed is None:
        return Refused("not_classified", "A reviewer has to confirm the EU AI Act level first.")
    if confirmed.level == Level.PROHIBITED:
        return Refused("prohibited", "A reviewer found that this is a prohibited practice.")
    return None


def confirmed_level(review: Review, sent: Step) -> Classification | None:
    """The newest answer of a reviewer to this submission. An older submission doesn't count."""
    mine = Classification.objects.filter(review=review, submission=sent)
    return mine.select_related("by").order_by("-created_at", "-id").first()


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
    if rules.unanswered(review.screening):
        empty.append("screening")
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
    if obstacle := _obstacle(actor, review, move):
        raise obstacle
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
def answer_screening(
    actor: Membership, review_id: UUID, *, based_on: int, answers: rules.Answers
) -> None:
    """The questions about the EU AI Act."""
    review = _begin(actor, review_id, Move.EDIT, based_on)
    answers = rules.tidy(answers)
    if answers != review.screening:
        _save(review, screening=answers)
        _record(
            Event.REVIEW_SCREENED, actor, review, level=(None, rules.classify(answers).level.value)
        )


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
        # As text, and with the rules that gave it. The rules will change, and this may not.
        "classification": rules.suggestion(review.screening),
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


@transaction.atomic
def classify_review(
    actor: Membership, review_id: UUID, *, based_on: int, level: str, reason: str
) -> None:
    """A person confirms the suggested level or chooses another one. Rules never decide alone."""
    review = _begin(actor, review_id, Move.CLASSIFY, based_on)
    sent, content = _sent(review)
    suggested = content["classification"]["level"]
    if level != suggested and not reason:
        raise Refused("reason_missing", "Say why you chose another level than the suggested one.")
    owner = review.system.owner
    Classification.objects.create(
        organisation_id=actor.organisation_id,
        review=review,
        submission=sent,
        level=level,
        suggested=suggested,
        reason=reason,
        by_id=actor.user_id,
        submitted_by_id=sent.by_id,
        owner_id=owner.user_id if owner else None,
    )
    _save(review)
    _record(Event.REVIEW_CLASSIFIED, actor, review, level=(suggested, level))


def _confirmed(review: Review, sent: Step) -> dict[str, Any] | None:
    """What the decision rests on: the suggestion, the answer of the reviewer and the duties."""
    found = confirmed_level(review, sent)
    if not found or not sent.content:
        return None
    return {
        **sent.content["classification"],
        "confirmed": {
            "level": found.level,
            "reason": found.reason,
            "by": found.by.name,
            "at": found.created_at.isoformat(),
        },
        "duties": rules.duty_list(review.screening, found.level),
    }


def digest(basis: dict[str, Any]) -> str:
    """The fingerprint of a basis. The same content always gives the same one."""
    text = json.dumps(basis, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode()).hexdigest()


@transaction.atomic
def decide_review(
    actor: Membership,
    review_id: UUID,
    *,
    based_on: int,
    outcome: str,
    reason: str,
    valid_until: date | None,
) -> None:
    approved = outcome == Outcome.APPROVED
    review = _begin(actor, review_id, Move.APPROVE if approved else Move.REJECT, based_on)
    system = review.system
    sent, content = _sent(review)
    version = sent.version
    now = timezone.now()
    basis = {
        # Goes up if the form of the basis changes, so that old records stay readable.
        "format": 2,
        "organisation": actor.organisation.name,
        "system": {
            "name": system.name,
            "stage": system.stage,
            "in_use_since": system.in_use_since and system.in_use_since.isoformat(),
            "owner": system.owner and system.owner.user.name,
        },
        "description": {
            "number": version.number,
            "created_at": version.created_at.isoformat(),
            "created_by": version.created_by.name,
            **{part: getattr(version, part) for part in DESCRIPTION},
        },
        "assessment": {key: content[key] for key in (*ANSWERS, "risks")},
        # None if a system was rejected before a reviewer looked at this.
        "classification": _confirmed(review, sent),
        "submitted_by": sent.by.name,
        "submitted_at": sent.created_at.isoformat(),
        "outcome": outcome,
        "reason": reason,
        "valid_until": valid_until and valid_until.isoformat(),
        "decided_by": actor.user.name,
        "decided_at": now.isoformat(),
    }
    Decision.objects.create(
        organisation_id=actor.organisation_id,
        review=review,
        submission=sent,
        outcome=outcome,
        valid_until=valid_until,
        decided_by_id=actor.user_id,
        submitted_by_id=sent.by_id,
        owner_id=system.owner.user_id if system.owner else None,
        basis=basis,
        digest=digest(basis),
    )
    _step(actor, review, Kind.DECIDED, version)
    _save(review, state=State.DECIDED)
    _record(
        Event.REVIEW_DECIDED,
        actor,
        review,
        outcome=(None, outcome),
        version=(None, version.number),
        valid_until=(None, basis["valid_until"]) if approved else None,
    )


class Standing(StrEnum):
    """What a decision is worth today. Worked out each time, so it can't be out of date."""

    APPROVED = "approved"
    # The approval was about an older description. Somebody has to look at it again.
    CHANGED = "changed"
    EXPIRED = "expired"
    REJECTED = "rejected"


def standing(decision: Decision, latest: int) -> Standing:
    """`latest` is the number of the system's current description."""
    if decision.valid_until is None:
        return Standing.REJECTED
    if decision.valid_until < timezone.now().date():
        return Standing.EXPIRED
    if decision.basis["description"]["number"] != latest:
        return Standing.CHANGED
    return Standing.APPROVED
