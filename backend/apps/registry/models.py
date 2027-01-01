from typing import ClassVar

from django.conf import settings
from django.db import models

from apps.tenancy.models import Membership, TenantOwned


class Stage(models.TextChoices):
    """Where a system is in its life. People report this. It says nothing about approval."""

    IDEA = "idea", "Idea"
    ACQUIRING = "acquiring", "Building or buying"
    IN_USE = "in_use", "In use"
    RETIRED = "retired", "Retired"


USED = (Stage.IN_USE, Stage.RETIRED)


class AISystem(TenantOwned):
    """What stays the same while its description changes. Retired systems stay in the register."""

    name = models.CharField(max_length=120)
    stage = models.CharField(max_length=20, choices=Stage.choices)
    # The AI Act treats some systems differently if they were in use before a certain date.
    in_use_since = models.DateField(null=True)
    # A member and not an account, so that it always is somebody from this organisation. The
    # migration adds the foreign key, because Django can't make one with two columns.
    owner = models.ForeignKey(
        Membership, on_delete=models.SET_NULL, null=True, related_name="+", db_constraint=False
    )

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["organisation", "id"], name="system_org_id"),
            models.CheckConstraint(
                condition=models.Q(stage__in=Stage.values), name="system_stage_valid"
            ),
            models.CheckConstraint(
                condition=models.Q(in_use_since=None) | models.Q(stage__in=USED),
                name="system_date_needs_use",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class SystemVersion(TenantOwned):
    """One description of a system. The database refuses to change or delete it.

    Everything except the purpose may be empty, which means that nobody has recorded it yet.
    """

    system = models.ForeignKey(
        AISystem, on_delete=models.PROTECT, related_name="versions", db_constraint=False
    )
    number = models.PositiveIntegerField()
    purpose = models.TextField(max_length=2000)
    vendor = models.CharField(max_length=200, blank=True)
    model = models.CharField(max_length=200, blank=True)
    data_used = models.TextField(max_length=1000, blank=True)
    people = models.TextField(max_length=1000, blank=True)
    regions = models.CharField(max_length=300, blank=True)
    reason = models.CharField(max_length=300, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["organisation", "id"], name="version_org_id"),
            models.UniqueConstraint(fields=["system", "number"], name="version_number_once"),
        ]

    def __str__(self) -> str:
        return f"{self.system_id} version {self.number}"


# What a version describes. If one of these changes, a decision may no longer hold.
DESCRIPTION = ("purpose", "vendor", "model", "data_used", "people", "regions")
