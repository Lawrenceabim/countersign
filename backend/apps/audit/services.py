"""Writes the audit log.

Call `record` inside the transaction that makes the change. Then either both are saved or neither.
"""

from enum import StrEnum
from typing import Any
from uuid import UUID

from django.db import connection, transaction

from apps.accounts.models import User
from apps.core.request_context import current_request_id
from apps.tenancy.context import act_for_organisation, act_for_user, close_organisation
from apps.tenancy.models import Membership

from .models import AuditEvent


class Event(StrEnum):
    """The first word names the kind of record that `record_id` belongs to.

    Events are stored for good, so never rename or reuse one.
    """

    ORGANISATION_CREATED = "organisation.created"
    INVITATION_CREATED = "invitation.created"
    INVITATION_WITHDRAWN = "invitation.withdrawn"
    MEMBER_JOINED = "member.joined"
    MEMBER_ROLES_CHANGED = "member.roles_changed"
    MEMBER_REMOVED = "member.removed"
    MEMBER_LEFT = "member.left"
    SYSTEM_REGISTERED = "system.registered"
    SYSTEM_CHANGED = "system.changed"
    SYSTEM_OWNER_CHANGED = "system.owner_changed"
    SYSTEM_DESCRIBED = "system.described"
    REVIEW_STARTED = "review.started"
    REVIEW_ASSESSED = "review.assessed"
    REVIEW_RISK_ADDED = "review.risk_added"
    REVIEW_RISK_CHANGED = "review.risk_changed"
    REVIEW_RISK_REMOVED = "review.risk_removed"
    REVIEW_SCREENED = "review.screened"
    REVIEW_SAFEGUARD_SET = "review.safeguard_set"
    REVIEW_CONDITION_DONE = "review.condition_done"
    REVIEW_CLASSIFIED = "review.classified"
    REVIEW_SUBMITTED = "review.submitted"
    REVIEW_RETURNED = "review.returned"
    REVIEW_WITHDRAWN = "review.withdrawn"
    REVIEW_DECIDED = "review.decided"
    ACCOUNT_SIGNED_IN = "account.signed_in"
    ACCOUNT_PASSWORD_CHANGED = "account.password_changed"  # noqa: S105
    ACCOUNT_PASSWORD_RESET = "account.password_reset"  # noqa: S105


def record(
    event: Event,
    *,
    organisation_id: UUID,
    actor_id: UUID | None,
    record_id: UUID,
    person_id: UUID | None = None,
    changes: dict[str, tuple[Any, Any]] | None = None,
) -> None:
    """`changes` holds the value before and after. Never put a secret or evidence in it."""
    if not connection.in_atomic_block:
        raise RuntimeError("Record an event in the transaction that makes the change")
    AuditEvent.objects.create(
        event=event.value,
        organisation_id=organisation_id,
        actor_id=actor_id,
        record_id=record_id,
        person_id=person_id,
        changes=changes or {},
        request_id=current_request_id(),
    )


@transaction.atomic
def record_for_account(event: Event, user: User) -> None:
    """An account can belong to several organisations, and each one has its own log."""
    act_for_user(user.pk)
    mine = Membership.objects.filter(user=user).values_list("organisation_id", flat=True)
    for organisation_id in list(mine):
        act_for_organisation(organisation_id)
        record(event, organisation_id=organisation_id, actor_id=user.pk, record_id=user.pk)
    close_organisation()
