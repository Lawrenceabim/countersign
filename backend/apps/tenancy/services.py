"""Everything that changes who belongs to an organisation.

Each change first locks the organisation. Two administrators who remove each other at the same
moment are handled one after the other, so an organisation can't end up without one.
"""

import hashlib
import secrets
from collections.abc import Collection
from datetime import timedelta
from uuid import UUID

from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User, clean_email
from apps.audit.services import Event, record

from .context import act_for_organisation, show_invitation
from .models import Invitation, Membership, Organisation
from .permissions import Role, roles_problem

INVITATION_LIFE = timedelta(days=7)


class Refused(Exception):
    """A rule forbids this. The message is written for the person who tried."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class InvitationGone(Exception):
    """The link is unknown, used, withdrawn or expired. We don't say which."""


class SignInFirst(Exception):
    """The invited address already has an account, so its owner has to sign in to join."""


def _hash(token: str) -> str:
    # A fast hash is right here: the token is 256 random bits, so there is nothing to guess.
    return hashlib.sha256(token.encode()).hexdigest()


def _lock(organisation_id: UUID) -> Organisation:
    return Organisation.objects.select_for_update().get(pk=organisation_id)


def _checked(roles: Collection[str]) -> list[str]:
    if problem := roles_problem(roles):
        raise Refused("invalid_roles", problem)
    return [role for role in Role.values if role in roles]


def _record_member(
    event: Event,
    actor_id: UUID | None,
    member: Membership,
    before: list[str] | None,
    after: list[str] | None,
) -> None:
    record(
        event,
        organisation_id=member.organisation_id,
        actor_id=actor_id,
        record_id=member.pk,
        person_id=member.user_id,
        changes={"roles": (before, after)},
    )


def _release_systems(actor: Membership, member: Membership) -> None:
    """Someone who is no longer a contributor here can't look after AI systems."""
    # Here and not at the top, because the register builds on this module.
    from apps.registry.services import release_systems

    release_systems(actor.user_id, member)


def _keep_an_admin(member: Membership) -> None:
    others = Membership.objects.filter(
        organisation_id=member.organisation_id, roles__contains=[Role.ADMIN.value]
    ).exclude(pk=member.pk)
    if Role.ADMIN in member.roles and not others.exists():
        raise Refused(
            "last_administrator", "This is the only administrator. Make someone else one first."
        )


def _create(name: str) -> Organisation:
    """Only commands on the server create organisations, so there is no actor."""
    organisation = Organisation(name=name.strip())
    act_for_organisation(organisation.pk)
    organisation.save(force_insert=True)
    record(
        Event.ORGANISATION_CREATED,
        organisation_id=organisation.pk,
        actor_id=None,
        record_id=organisation.pk,
        changes={"name": (None, organisation.name)},
    )
    return organisation


@transaction.atomic
def create_organisation(name: str, admin: User) -> Organisation:
    organisation = _create(name)
    member = Membership.objects.create(
        organisation=organisation, user=admin, roles=[Role.ADMIN.value]
    )
    _record_member(Event.MEMBER_JOINED, None, member, None, member.roles)
    return organisation


@transaction.atomic
def start_organisation(name: str, admin_email: str) -> str:
    """For an administrator without an account. Returns the token with which they join."""
    organisation = _create(name)
    return _invite(organisation.pk, None, clean_email(admin_email), [Role.ADMIN.value])[1]


@transaction.atomic
def change_roles(actor: Membership, member_id: UUID, roles: Collection[str]) -> Membership:
    _lock(actor.organisation_id)
    member = Membership.objects.select_related("user").get(
        organisation_id=actor.organisation_id, pk=member_id
    )
    if member.pk == actor.pk:
        # Otherwise an administrator could make themselves an approver without anyone noticing.
        raise Refused("own_roles", "You can't change your own roles. Ask another administrator.")
    wanted = _checked(roles)
    if Role.ADMIN not in wanted:
        _keep_an_admin(member)
    before = member.roles
    if wanted != before:
        member.roles = wanted
        member.save(update_fields=["roles"])
        _record_member(Event.MEMBER_ROLES_CHANGED, actor.user_id, member, before, wanted)
        if Role.CONTRIBUTOR not in wanted:
            _release_systems(actor, member)
    return member


@transaction.atomic
def remove_member(actor: Membership, member_id: UUID) -> None:
    """Their account stays, because it may belong to other organisations too."""
    _lock(actor.organisation_id)
    # Locked, so that nobody gives them a system while they go.
    member = Membership.objects.select_for_update().get(
        organisation_id=actor.organisation_id, pk=member_id
    )
    _keep_an_admin(member)
    event = Event.MEMBER_LEFT if member.user_id == actor.user_id else Event.MEMBER_REMOVED
    _release_systems(actor, member)
    _record_member(event, actor.user_id, member, member.roles, None)
    member.delete()


@transaction.atomic
def invite(actor: Membership, email: str, roles: Collection[str]) -> tuple[Invitation, str]:
    """Returns the invitation and its token, which can't be read again later."""
    _lock(actor.organisation_id)
    email = clean_email(email)
    wanted = _checked(roles)
    if Membership.objects.filter(organisation_id=actor.organisation_id, user__email=email).exists():
        raise Refused("already_member", "This person is already a member.")
    return _invite(actor.organisation_id, actor.user_id, email, wanted)


def _invite(
    organisation_id: UUID, actor_id: UUID | None, email: str, roles: list[str]
) -> tuple[Invitation, str]:
    token = secrets.token_urlsafe(32)
    # A new invitation replaces the old one, whose link then stops working.
    old = Invitation.objects.filter(organisation_id=organisation_id, email=email).first()
    invitation, _ = Invitation.objects.update_or_create(
        organisation_id=organisation_id,
        email=email,
        defaults={
            "roles": roles,
            "token_hash": _hash(token),
            "invited_by_id": actor_id,
            "expires_at": timezone.now() + INVITATION_LIFE,
        },
    )
    record(
        Event.INVITATION_CREATED,
        organisation_id=organisation_id,
        actor_id=actor_id,
        record_id=invitation.pk,
        changes={
            "email": (old and old.email, email),
            "roles": (old and old.roles, roles),
        },
    )
    return invitation, token


@transaction.atomic
def withdraw_invitation(actor: Membership, invitation_id: UUID) -> None:
    _lock(actor.organisation_id)
    invitation = Invitation.objects.get(organisation_id=actor.organisation_id, pk=invitation_id)
    record(
        Event.INVITATION_WITHDRAWN,
        organisation_id=actor.organisation_id,
        actor_id=actor.user_id,
        record_id=invitation.pk,
        changes={"email": (invitation.email, None), "roles": (invitation.roles, None)},
    )
    invitation.delete()


@transaction.atomic
def find_invitation(token: str) -> Invitation:
    token_hash = _hash(token)
    show_invitation(token_hash)
    invitation = (
        Invitation.objects.select_related("organisation")
        .filter(token_hash=token_hash, expires_at__gt=timezone.now())
        .first()
    )
    if invitation is None:
        raise InvitationGone
    return invitation


@transaction.atomic
def accept_invitation(token: str, user: User | None, name: str, password: str) -> Membership:
    """`user` is who is signed in. Without one, this creates the account of the invited person."""
    organisation_id = find_invitation(token).organisation_id
    act_for_organisation(organisation_id)
    _lock(organisation_id)
    invitation = find_invitation(token)  # again, because it may have been used while we waited
    if user is None:
        if User.objects.filter(email=invitation.email).exists():
            raise SignInFirst
        validate_password(password, User(email=invitation.email, name=name))
        user = User.objects.create_user(invitation.email, name, password)
    elif user.email != invitation.email:
        raise Refused(
            "other_address", f"This invitation is for {invitation.email}. Sign out first to use it."
        )
    member = Membership.objects.create(
        organisation_id=invitation.organisation_id, user=user, roles=invitation.roles
    )
    _record_member(Event.MEMBER_JOINED, user.pk, member, None, member.roles)
    invitation.delete()
    return member
