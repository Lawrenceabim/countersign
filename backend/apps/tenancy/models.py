import uuid
from typing import ClassVar

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models.functions import Lower

from .permissions import Role


class Organisation(models.Model):
    """A tenant. Everything a customer stores belongs to exactly one organisation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return self.name


class TenantOwned(models.Model):
    """Base for every table that belongs to an organisation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organisation = models.ForeignKey(Organisation, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True


def _roles_field() -> "ArrayField[list[str], list[str]]":
    return ArrayField(models.CharField(max_length=20, choices=Role.choices))


def _roles_are_valid(name: str) -> models.CheckConstraint:
    """The database repeats the rules of `roles_problem`, in case code forgets to ask."""
    known = models.Q(roles__contained_by=Role.values, roles__len__gte=1)
    alone = ~models.Q(roles__contains=[Role.AUDITOR.value]) | models.Q(roles__len=1)
    return models.CheckConstraint(condition=known & alone, name=name)


class Membership(TenantOwned):
    """Lets a person into an organisation, with one or more roles."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships"
    )
    roles = _roles_field()

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["organisation", "user"], name="membership_once"),
            # Lets later tables point at a member with a foreign key that includes the organisation.
            models.UniqueConstraint(fields=["organisation", "id"], name="membership_org_id"),
            _roles_are_valid("membership_roles_valid"),
        ]

    def __str__(self) -> str:
        return f"{self.user_id} in {self.organisation_id}"


class Invitation(TenantOwned):
    """An offer to join. It is deleted when it is used or withdrawn.

    Only a hash of the link's secret is stored, so a copy of the database can't be used to join.
    """

    email = models.EmailField()
    roles = _roles_field()
    token_hash = models.CharField(max_length=64, unique=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    expires_at = models.DateTimeField()

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["organisation", "email"], name="invitation_once"),
            models.CheckConstraint(
                condition=models.Q(email=Lower("email")), name="invitation_email_lowercase"
            ),
            _roles_are_valid("invitation_roles_valid"),
        ]

    def __str__(self) -> str:
        return f"{self.pk} for {self.organisation_id}"
