from typing import ClassVar

from django.conf import settings
from django.db import models

from apps.registry.models import AISystem, SystemVersion
from apps.tenancy.models import TenantOwned


class State(models.TextChoices):
    """Where the paperwork is. It says nothing about whether the system may be used."""

    DRAFT = "draft", "Draft"
    IN_REVIEW = "in_review", "In review"
    CHANGES_REQUESTED = "changes_requested", "Changes requested"
    WITHDRAWN = "withdrawn", "Withdrawn"


WRITING = (State.DRAFT, State.CHANGES_REQUESTED)
OPEN = (*WRITING, State.IN_REVIEW)


class Severity(models.TextChoices):
    """How bad it would be for the person. Our own scale, not one from a law."""

    MINOR = "minor", "Minor"
    SERIOUS = "serious", "Serious"
    SEVERE = "severe", "Severe"


# The questions of the assessment. Their wording is on the site. A saved answer belongs to its
# question for good, so a question that means something else gets a new name here.
ANSWERS = ("need", "oversight", "limits", "informed")


class Review(TenantOwned):
    """One examination of a system, with the assessment that its owner writes for it."""

    system = models.ForeignKey(
        AISystem, on_delete=models.PROTECT, related_name="reviews", db_constraint=False
    )
    state = models.CharField(max_length=20, choices=State.choices, default=State.DRAFT)
    # Goes up with every change, also of a risk, so that nobody acts on a page that is out of date.
    revision = models.PositiveIntegerField(default=1)
    started_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    need = models.TextField(max_length=2000, blank=True)
    oversight = models.TextField(max_length=2000, blank=True)
    limits = models.TextField(max_length=2000, blank=True)
    informed = models.TextField(max_length=2000, blank=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["organisation", "id"], name="review_org_id"),
            models.UniqueConstraint(
                fields=["system"], condition=models.Q(state__in=OPEN), name="review_one_open"
            ),
            models.CheckConstraint(
                condition=models.Q(state__in=State.values), name="review_state_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.system_id} {self.state}"


class Risk(TenantOwned):
    """What could go wrong, for whom, and what is done about it."""

    review = models.ForeignKey(
        Review, on_delete=models.CASCADE, related_name="risks", db_constraint=False
    )
    harm = models.TextField(max_length=1000)
    who = models.CharField(max_length=300)
    severity = models.CharField(max_length=20, choices=Severity.choices)
    # Empty means that nothing is done yet, and the site says so.
    treatment = models.TextField(max_length=1000, blank=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.CheckConstraint(
                condition=models.Q(severity__in=Severity.values), name="risk_severity_valid"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.review_id} {self.severity}"


class Kind(models.TextChoices):
    SUBMITTED = "submitted", "Submitted"
    RETURNED = "returned", "Returned"
    WITHDRAWN = "withdrawn", "Withdrawn"


class Step(TenantOwned):
    """One move in a review. The database refuses to change or delete it.

    A submission keeps a copy of the whole assessment. The assessment can be edited after it came
    back, and without the copy nobody could see what the reviewer had read.
    """

    review = models.ForeignKey(
        Review, on_delete=models.PROTECT, related_name="steps", db_constraint=False
    )
    number = models.PositiveIntegerField()
    kind = models.CharField(max_length=20, choices=Kind.choices)
    by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    # The description of the system that this was about.
    version = models.ForeignKey(
        SystemVersion, on_delete=models.PROTECT, related_name="+", db_constraint=False
    )
    note = models.TextField(max_length=2000, blank=True)
    content = models.JSONField(null=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.UniqueConstraint(fields=["review", "number"], name="step_number_once"),
            models.CheckConstraint(condition=models.Q(kind__in=Kind.values), name="step_known"),
            models.CheckConstraint(
                condition=models.Q(kind=Kind.SUBMITTED, content__isnull=False)
                | (~models.Q(kind=Kind.SUBMITTED) & models.Q(content__isnull=True)),
                name="step_submission_has_content",
            ),
            models.CheckConstraint(
                condition=~models.Q(kind=Kind.RETURNED, note=""), name="step_return_has_reason"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.review_id} {self.number} {self.kind}"
