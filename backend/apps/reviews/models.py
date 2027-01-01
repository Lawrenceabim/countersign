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
    DECIDED = "decided", "Decided"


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
    # The answers to the questions in apps/classification/rules.py. The default is in the database
    # too, because the old version of the server still runs while this one is being deployed.
    screening = models.JSONField(default=dict, db_default=models.Value({}, models.JSONField()))
    # For each safeguard, by its id in apps/classification/controls.py: status, note and evidence.
    safeguards = models.JSONField(default=dict, db_default=models.Value({}, models.JSONField()))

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
    DECIDED = "decided", "Decided"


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
            # Lets a decision point at a submission of its own review and at no other.
            models.UniqueConstraint(fields=["organisation", "review", "id"], name="step_org_id"),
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


def _not_by(person: str, name: str) -> models.CheckConstraint:
    """Nobody confirms or decides something about their own system."""
    return models.CheckConstraint(
        condition=models.Q(**{person: None}) | ~models.Q(by=models.F(person)), name=name
    )


class Classification(TenantOwned):
    """A reviewer's answer to the suggested level under the EU AI Act.

    Each one is final. A reviewer who made a mistake adds another, and the newest counts.
    """

    review = models.ForeignKey(
        Review, on_delete=models.PROTECT, related_name="classifications", db_constraint=False
    )
    submission = models.ForeignKey(
        Step, on_delete=models.PROTECT, related_name="+", db_constraint=False
    )
    level = models.CharField(max_length=20)
    suggested = models.CharField(max_length=20)
    reason = models.TextField(max_length=2000, blank=True)
    by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name="+"
    )

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            # "unclear" is a suggestion and never an answer.
            models.CheckConstraint(
                condition=models.Q(
                    level__in=["prohibited", "high", "transparency", "minimal", "outside"]
                ),
                name="classification_level_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(level=models.F("suggested")) | ~models.Q(reason=""),
                name="classification_change_has_reason",
            ),
            _not_by("submitted_by", "classification_not_by_submitter"),
            _not_by("owner", "classification_not_by_owner"),
        ]

    def __str__(self) -> str:
        return f"{self.review_id} {self.level}"


class Outcome(models.TextChoices):
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


class Decision(TenantOwned):
    """The end of a review. The database refuses to change or delete it.

    `basis` is everything that the decision rests on, in words and not in links. So the record can
    be read for years, whatever happens to the system or to the people.
    """

    review = models.OneToOneField(
        Review, on_delete=models.PROTECT, related_name="decision", db_constraint=False
    )
    submission = models.ForeignKey(
        Step, on_delete=models.PROTECT, related_name="+", db_constraint=False
    )
    outcome = models.CharField(max_length=20, choices=Outcome.choices)
    # The last day on which an approval holds.
    valid_until = models.DateField(null=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    # Copied here, so that the database can compare them with the person who decides.
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name="+"
    )
    basis = models.JSONField()
    # SHA-256 of the basis, see `digest` in services.py.
    digest = models.CharField(max_length=64)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            # So that a condition can only point to a decision of its own organisation.
            models.UniqueConstraint(fields=["organisation", "id"], name="decision_org_id"),
            models.CheckConstraint(
                condition=~models.Q(decided_by=models.F("submitted_by")),
                name="decision_not_by_submitter",
            ),
            models.CheckConstraint(
                condition=models.Q(owner=None) | ~models.Q(decided_by=models.F("owner")),
                name="decision_not_by_owner",
            ),
            # An approval always ends, and somebody looks after the system.
            models.CheckConstraint(
                condition=models.Q(
                    outcome=Outcome.APPROVED, valid_until__isnull=False, owner__isnull=False
                )
                | models.Q(outcome=Outcome.REJECTED, valid_until__isnull=True),
                name="decision_outcome_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.review_id} {self.outcome}"


class Condition(TenantOwned):
    """Something that has to happen after an approval. Only `done_*` changes, and only once."""

    decision = models.ForeignKey(
        Decision, on_delete=models.PROTECT, related_name="conditions", db_constraint=False
    )
    # The safeguard that is missing, or empty for a condition about something else.
    control = models.CharField(max_length=40, blank=True)
    text = models.CharField(max_length=500)
    person = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    due = models.DateField()
    done_at = models.DateTimeField(null=True)
    done_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name="+"
    )
    done_note = models.TextField(max_length=2000, blank=True)
    done_url = models.CharField(max_length=1000, blank=True)

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.CheckConstraint(
                condition=models.Q(
                    done_at__isnull=True, done_by__isnull=True, done_note="", done_url=""
                )
                | (
                    models.Q(done_at__isnull=False, done_by__isnull=False) & ~models.Q(done_note="")
                ),
                name="condition_done_is_complete",
            )
        ]

    def __str__(self) -> str:
        return self.text
