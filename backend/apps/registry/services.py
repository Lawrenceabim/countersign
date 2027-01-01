"""Everything that changes the register of AI systems."""

from datetime import date
from typing import Any
from uuid import UUID

from django.db import transaction

from apps.audit.services import Event, record
from apps.tenancy.models import Membership
from apps.tenancy.permissions import Role
from apps.tenancy.services import Refused

from .models import DESCRIPTION, AISystem, SystemVersion


class Outdated(Exception):
    """Somebody else saved a newer version while this person was writing."""


def lock_system(actor: Membership, system_id: UUID) -> AISystem:
    # "of self": without it, PostgreSQL would lock the owner's membership too.
    return AISystem.objects.select_for_update(of=("self",)).get(
        organisation_id=actor.organisation_id, pk=system_id
    )


def _owner(actor: Membership, member_id: UUID | None) -> Membership | None:
    if member_id is None:
        return None
    # Locked, so that they can't leave or lose the role before this is saved.
    member = (
        Membership.objects.select_for_update(no_key=True)
        .filter(
            organisation_id=actor.organisation_id, pk=member_id, roles__contains=[Role.CONTRIBUTOR]
        )
        .first()
    )
    if member is None:
        # Nobody else could look after the system, see the table in permissions.py.
        raise Refused("owner_not_contributor", "The owner has to be a member who is a contributor.")
    return member


def _plain(value: Any) -> Any:
    return value.isoformat() if isinstance(value, date) else value


@transaction.atomic
def register_system(
    actor: Membership,
    *,
    name: str,
    stage: str,
    in_use_since: date | None,
    owner_id: UUID | None,
    **description: str,
) -> AISystem:
    owner = _owner(actor, owner_id)
    system = AISystem.objects.create(
        organisation_id=actor.organisation_id,
        name=name,
        stage=stage,
        in_use_since=in_use_since,
        owner=owner,
    )
    SystemVersion.objects.create(
        organisation_id=actor.organisation_id,
        system=system,
        number=1,
        created_by_id=actor.user_id,
        **description,
    )
    record(
        Event.SYSTEM_REGISTERED,
        organisation_id=actor.organisation_id,
        actor_id=actor.user_id,
        record_id=system.pk,
        person_id=owner.user_id if owner else None,
        changes={"name": (None, name), "stage": (None, stage)},
    )
    return system


@transaction.atomic
def change_system(actor: Membership, system_id: UUID, **wanted: Any) -> None:
    """Name, stage and the date of first use. These don't make a new version."""
    system = lock_system(actor, system_id)
    changes = {
        field: (_plain(getattr(system, field)), _plain(value))
        for field, value in wanted.items()
        if getattr(system, field) != value
    }
    if not changes:
        return
    for field, value in wanted.items():
        setattr(system, field, value)
    system.save(update_fields=list(wanted))
    record(
        Event.SYSTEM_CHANGED,
        organisation_id=actor.organisation_id,
        actor_id=actor.user_id,
        record_id=system.pk,
        # With the name, so that the log can be read without looking up each number.
        changes={"name": (system.name, system.name), **changes},
    )


def _hand_over(actor_id: UUID, system: AISystem, owner: Membership | None) -> None:
    before = system.owner
    system.owner = owner
    system.save(update_fields=["owner"])
    record(
        Event.SYSTEM_OWNER_CHANGED,
        organisation_id=system.organisation_id,
        actor_id=actor_id,
        record_id=system.pk,
        person_id=owner.user_id if owner else None,
        changes={
            "name": (system.name, system.name),
            "owner": (before and before.user.name, owner and owner.user.name),
        },
    )


@transaction.atomic
def assign_owner(actor: Membership, system_id: UUID, member_id: UUID | None) -> None:
    # The member first, in the same order as when someone leaves. Otherwise the two could block
    # each other.
    owner = _owner(actor, member_id)
    system = lock_system(actor, system_id)
    if owner != system.owner:
        _hand_over(actor.user_id, system, owner)


def release_systems(actor_id: UUID, member: Membership) -> None:
    """Before a member goes or stops being a contributor.

    Their systems stay and have no owner until someone names a new one.
    """
    mine = AISystem.objects.select_for_update(of=("self",)).filter(
        organisation_id=member.organisation_id, owner=member
    )
    for system in mine.order_by("pk"):
        _hand_over(actor_id, system, None)


@transaction.atomic
def describe_system(
    actor: Membership, system_id: UUID, *, based_on: int, reason: str, **description: str
) -> None:
    """Save a new description. The old one stays as it is."""
    system = lock_system(actor, system_id)
    last = system.versions.order_by("-number")[0]
    if last.number != based_on:
        raise Outdated
    changed = [field for field in DESCRIPTION if getattr(last, field) != description[field]]
    if not changed:
        raise Refused("nothing_changed", "This description is the same as the current one.")
    version = SystemVersion.objects.create(
        organisation_id=actor.organisation_id,
        system=system,
        number=last.number + 1,
        reason=reason,
        created_by_id=actor.user_id,
        **description,
    )
    record(
        Event.SYSTEM_DESCRIBED,
        organisation_id=actor.organisation_id,
        actor_id=actor.user_id,
        record_id=system.pk,
        # Which parts, and not their text, which is in the two versions.
        changes={
            "name": (system.name, system.name),
            "version": (last.number, version.number),
            "parts": (None, changed),
        },
    )
