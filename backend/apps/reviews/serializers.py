from typing import Any

from django.core.validators import URLValidator
from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.classification import controls, rules
from apps.classification.controls import Status
from apps.classification.rules import Level
from apps.registry.models import DESCRIPTION, Stage, SystemVersion
from apps.registry.serializers import OwnerSerializer, VersionSerializer
from apps.tenancy.models import Membership

from .models import (
    ANSWERS,
    WRITING,
    Condition,
    Decision,
    Kind,
    Outcome,
    Review,
    Risk,
    Severity,
    State,
    Step,
)
from .services import (
    LONGEST_APPROVAL,
    MOST_CONDITIONS,
    Move,
    Standing,
    confirmed_level,
    digest,
    latest_version,
    may_complete,
    missing,
    moves,
    safeguards,
    standing,
)

LEVELS = [(level.value, level.value) for level in Level]
CONFIRMED = [pair for pair in LEVELS if pair[0] != Level.UNCLEAR]

STATUSES = [(status.value, status.value) for status in Status]

# In these states, a page shows what was sent and not what the rules say today.
AS_SENT = (State.IN_REVIEW, State.DECIDED)

RISK = ("harm", "who", "severity", "treatment")


class AnswersField(serializers.DictField):
    """For each question, by its id, the chosen answers."""

    child = serializers.ListField(child=serializers.CharField(max_length=40), max_length=20)


class RiskSerializer(serializers.ModelSerializer[Risk]):
    class Meta:
        model = Risk
        fields = ("id", *RISK)
        read_only_fields = fields


class SentRiskSerializer(serializers.Serializer[None]):
    harm = serializers.CharField()
    who = serializers.CharField()
    severity = serializers.ChoiceField(choices=Severity.choices)
    treatment = serializers.CharField(allow_blank=True)


class FindingSerializer(serializers.Serializer[None]):
    level = serializers.ChoiceField(choices=LEVELS)
    question = serializers.CharField()
    article = serializers.CharField()
    text = serializers.CharField()


class AnsweredSerializer(serializers.Serializer[None]):
    question = serializers.CharField()
    answer = serializers.CharField(allow_blank=True)


class DutySerializer(serializers.Serializer[None]):
    article = serializers.CharField()
    text = serializers.CharField()
    since = serializers.DateField()


class SuggestionSerializer(serializers.Serializer[None]):
    """What the rules suggest. It names the rules, and the text of the law with its date."""

    rules = serializers.CharField()
    source = serializers.CharField()  # type: ignore[assignment]
    text_of = serializers.DateField()
    level = serializers.ChoiceField(choices=LEVELS)
    findings = FindingSerializer(many=True)
    open = serializers.ListField(child=serializers.CharField())
    notes = serializers.ListField(child=serializers.CharField())
    answers = AnsweredSerializer(many=True)


class ConfirmedSerializer(serializers.Serializer[None]):
    level = serializers.ChoiceField(choices=CONFIRMED)
    reason = serializers.CharField(allow_blank=True)
    by = serializers.CharField()
    at = serializers.DateTimeField()


class ClassificationSerializer(SuggestionSerializer):
    """`duties` belong to the confirmed level, or to the suggested one before that."""

    confirmed = ConfirmedSerializer(allow_null=True)
    duties = DutySerializer(many=True)


class WebAddressField(serializers.CharField):
    """A link that somebody will click. Only the web, and never `javascript:` or a file."""

    def __init__(self, **options: Any) -> None:
        super().__init__(max_length=1000, **options)
        self.validators.append(
            URLValidator(schemes=["http", "https"], message="Use an address with https://.")
        )


class EvidenceSerializer(serializers.Serializer[None]):
    title = serializers.CharField(max_length=200)
    url = WebAddressField()


class SafeguardSerializer(serializers.Serializer[None]):
    """`helps` names what it helps to address, in our own reading."""

    id = serializers.CharField()
    name = serializers.CharField()
    help = serializers.CharField()
    helps = serializers.ListField(child=serializers.CharField())
    status = serializers.ChoiceField(choices=STATUSES, allow_null=True)
    note = serializers.CharField(allow_blank=True)
    evidence = EvidenceSerializer(many=True)


class SentSerializer(serializers.Serializer[None]):
    """The assessment as it was when somebody sent it. The first ones had only answers and risks."""

    need = serializers.CharField()
    oversight = serializers.CharField()
    limits = serializers.CharField()
    informed = serializers.CharField()
    risks = SentRiskSerializer(many=True)
    classification = SuggestionSerializer(required=False)
    safeguards = SafeguardSerializer(many=True, required=False)


class MoveSerializer(serializers.ModelSerializer[Step]):
    by = serializers.CharField(source="by.name")

    class Meta:
        model = Step
        fields = ("kind", "created_at", "by")


class StepSerializer(MoveSerializer):
    version = serializers.IntegerField(source="version.number")
    content = SentSerializer(allow_null=True)

    class Meta(MoveSerializer.Meta):
        fields = (*MoveSerializer.Meta.fields, "number", "version", "note", "content")  # type: ignore[assignment]


class DecisionSerializer(serializers.ModelSerializer[Decision]):
    """The result of a review, and what it is worth today."""

    version = serializers.IntegerField(source="submission.version.number")
    level = serializers.SerializerMethodField()
    standing = serializers.SerializerMethodField()

    class Meta:
        model = Decision
        fields = ("outcome", "valid_until", "version", "level", "standing")
        read_only_fields = fields

    @extend_schema_field(serializers.ChoiceField(choices=CONFIRMED, allow_null=True))
    def get_level(self, decision: Decision) -> str | None:
        """Under the EU AI Act. Null if nobody confirmed one."""
        found = decision.basis.get("classification")
        return str(found["confirmed"]["level"]) if found else None

    @extend_schema_field(serializers.ChoiceField(choices=[(s.value, s.value) for s in Standing]))
    def get_standing(self, decision: Decision) -> str:
        return standing(decision, latest_version(decision.review.system).number).value


class BasisSystemSerializer(serializers.Serializer[None]):
    name = serializers.CharField()
    stage = serializers.ChoiceField(choices=Stage.choices)
    in_use_since = serializers.DateField(allow_null=True)
    owner = serializers.CharField(allow_null=True)


class BasisDescriptionSerializer(VersionSerializer):
    class Meta(VersionSerializer.Meta):
        fields = ("number", "created_at", "created_by", *DESCRIPTION)  # type: ignore[assignment]
        read_only_fields = fields  # type: ignore[assignment]


class AgreedConditionSerializer(serializers.Serializer[None]):
    text = serializers.CharField()
    person = serializers.CharField()
    due = serializers.DateField()


class BasisSerializer(serializers.Serializer[None]):
    """What `decide_review` froze. Format 1 had no classification, safeguards or conditions."""

    format = serializers.IntegerField()
    organisation = serializers.CharField()
    system = BasisSystemSerializer()
    description = BasisDescriptionSerializer()
    assessment = SentSerializer()
    classification = ClassificationSerializer(allow_null=True, required=False)
    submitted_by = serializers.CharField()
    submitted_at = serializers.DateTimeField()
    outcome = serializers.ChoiceField(choices=Outcome.choices)
    reason = serializers.CharField()
    valid_until = serializers.DateField(allow_null=True)
    conditions = AgreedConditionSerializer(many=True, required=False)
    decided_by = serializers.CharField()
    decided_at = serializers.DateTimeField()


class RecordSerializer(DecisionSerializer):
    basis = serializers.SerializerMethodField()
    intact = serializers.SerializerMethodField()

    class Meta(DecisionSerializer.Meta):
        fields = (*DecisionSerializer.Meta.fields, "basis", "digest", "intact")  # type: ignore[assignment]
        read_only_fields = fields  # type: ignore[assignment]

    @extend_schema_field(BasisSerializer)
    def get_basis(self, decision: Decision) -> Any:
        return decision.basis

    def get_intact(self, decision: Decision) -> bool:
        """Whether the record still has the fingerprint that it got when it was made."""
        return digest(decision.basis) == decision.digest


class ConditionSerializer(serializers.ModelSerializer[Condition]):
    """What has to happen after an approval, and what somebody recorded about it."""

    review_id = serializers.UUIDField(source="decision.review_id")
    system_name = serializers.CharField(source="decision.review.system.name")
    person = serializers.CharField(source="person.name")
    done_by = serializers.CharField(source="done_by.name", default=None, allow_null=True)
    may_complete = serializers.SerializerMethodField()

    class Meta:
        model = Condition
        fields = (
            "id",
            "review_id",
            "system_name",
            "text",
            "person",
            "due",
            "done_at",
            "done_by",
            "done_note",
            "done_url",
            "may_complete",
        )
        read_only_fields = fields

    def get_may_complete(self, condition: Condition) -> bool:
        """Whether the person who asks can record it as done."""
        return may_complete(self.context["membership"], condition)


class ReviewRowSerializer(serializers.ModelSerializer[Review]):
    """A review in a list."""

    system_name = serializers.CharField(source="system.name")
    started_by = serializers.CharField(source="started_by.name")
    last_step = serializers.SerializerMethodField()
    decision = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = (
            "id",
            "system_id",
            "system_name",
            "state",
            "created_at",
            "started_by",
            "last_step",
            "decision",
        )
        read_only_fields = fields

    @extend_schema_field(MoveSerializer(allow_null=True))
    def get_last_step(self, review: Review) -> Any:
        """Null while nobody has sent it."""
        steps = list(review.steps.all())
        return MoveSerializer(steps[-1]).data if steps else None

    @extend_schema_field(DecisionSerializer(allow_null=True))
    def get_decision(self, review: Review) -> Any:
        return _decision(review)


class ReviewListSerializer(serializers.Serializer[Any]):
    reviews = ReviewRowSerializer(many=True)
    may_start = serializers.BooleanField()


def _decision(review: Review) -> Any:
    found = getattr(review, "decision", None)
    return found and DecisionSerializer(found).data


class ReviewSerializer(serializers.ModelSerializer[Review]):
    system_name = serializers.CharField(source="system.name")
    owner = OwnerSerializer(source="system.owner", allow_null=True)
    started_by = serializers.CharField(source="started_by.name")
    description = serializers.SerializerMethodField()
    latest_version = serializers.SerializerMethodField()
    risks = serializers.SerializerMethodField()
    steps = serializers.SerializerMethodField()
    decision = serializers.SerializerMethodField()
    screening = serializers.SerializerMethodField()
    classification = serializers.SerializerMethodField()
    safeguards = serializers.SerializerMethodField()
    conditions = serializers.SerializerMethodField()
    missing = serializers.SerializerMethodField()
    moves = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = (
            "id",
            "system_id",
            "system_name",
            "owner",
            "state",
            "revision",
            "created_at",
            "started_by",
            "description",
            "latest_version",
            *ANSWERS,
            "risks",
            "steps",
            "screening",
            "classification",
            "safeguards",
            "decision",
            "conditions",
            "missing",
            "moves",
        )
        read_only_fields = fields

    @extend_schema_field(VersionSerializer)
    def get_description(self, review: Review) -> Any:
        """The version that the review is about: the latest until somebody sends it."""
        version: SystemVersion
        if review.state in WRITING:
            version = latest_version(review.system)
        else:
            step = review.steps.select_related("version__created_by").order_by("-number")[0]
            version = step.version
        return VersionSerializer(version).data

    def get_latest_version(self, review: Review) -> int:
        """Higher than the version above if somebody has described the system again."""
        return latest_version(review.system).number

    @extend_schema_field(RiskSerializer(many=True))
    def get_risks(self, review: Review) -> Any:
        return RiskSerializer(review.risks.order_by("created_at", "id"), many=True).data

    @extend_schema_field(StepSerializer(many=True))
    def get_steps(self, review: Review) -> Any:
        """Newest first."""
        steps = review.steps.select_related("by", "version").order_by("-number")
        return StepSerializer(steps, many=True).data

    @extend_schema_field(DecisionSerializer(allow_null=True))
    def get_decision(self, review: Review) -> Any:
        return _decision(review)

    @extend_schema_field(AnswersField)
    def get_screening(self, review: Review) -> Any:
        return review.screening

    @extend_schema_field(ClassificationSerializer(allow_null=True))
    def get_classification(self, review: Review) -> Any:
        """Null while nobody has answered a question."""
        if not review.screening:
            return None
        sent = review.steps.filter(kind=Kind.SUBMITTED).order_by("-number").first()
        confirmed = None
        suggestion = rules.suggestion(review.screening)
        if sent and review.state in AS_SENT:
            # As it was sent, also if the rules have changed since.
            suggestion = (sent.content or {}).get("classification", suggestion)
            confirmed = confirmed_level(review, sent)
        level = confirmed.level if confirmed else suggestion["level"]
        return {
            **suggestion,
            "confirmed": confirmed
            and {
                "level": confirmed.level,
                "reason": confirmed.reason,
                "by": confirmed.by.name,
                "at": confirmed.created_at.isoformat(),
            },
            "duties": rules.duty_list(review.screening, level),
        }

    @extend_schema_field(SafeguardSerializer(many=True))
    def get_safeguards(self, review: Review) -> Any:
        """Those that the answers ask for. Empty until somebody has answered a question."""
        if review.state not in AS_SENT:
            return safeguards(review) if review.screening else []
        sent = review.steps.filter(kind=Kind.SUBMITTED).order_by("-number").first()
        return ((sent and sent.content) or {}).get("safeguards", [])

    @extend_schema_field(ConditionSerializer(many=True))
    def get_conditions(self, review: Review) -> Any:
        mine = Condition.objects.filter(decision__review=review)
        found = mine.select_related("person", "done_by", "decision__review__system")
        rows = found.order_by("due", "created_at", "id")
        return ConditionSerializer(rows, many=True, context=self.context).data

    @extend_schema_field(
        serializers.ListField(
            child=serializers.ChoiceField(
                choices=[(name, name) for name in (*ANSWERS, "screening", "safeguards", "risks")]
            )
        )
    )
    def get_missing(self, review: Review) -> list[str]:
        """What has to be written before it can be sent."""
        return missing(review)

    @extend_schema_field(
        serializers.ListField(
            child=serializers.ChoiceField(choices=[(move.value, move.value) for move in Move])
        )
    )
    def get_moves(self, review: Review) -> list[str]:
        """What this person can do with this review now."""
        member: Membership = self.context["membership"]
        return [move.value for move in moves(member, review)]


class OptionSerializer(serializers.Serializer[None]):
    id = serializers.CharField()
    text = serializers.CharField()
    article = serializers.CharField()


class QuestionSerializer(OptionSerializer):
    """Without options it is a yes or no question. "I don't know" is always possible."""

    help = serializers.CharField(allow_blank=True)
    needs = serializers.ChoiceField(choices=[(need.value, need.value) for need in rules.Needs])
    options = OptionSerializer(many=True)


class BasedOnSerializer(serializers.Serializer[Any]):
    """`based_on` is the revision that was on the person's screen."""

    based_on = serializers.IntegerField(min_value=1)


class AssessmentSerializer(BasedOnSerializer):
    need = serializers.CharField(max_length=2000, allow_blank=True)
    oversight = serializers.CharField(max_length=2000, allow_blank=True)
    limits = serializers.CharField(max_length=2000, allow_blank=True)
    informed = serializers.CharField(max_length=2000, allow_blank=True)


class ScreeningSerializer(BasedOnSerializer):
    answers = AnswersField()

    def validate_answers(self, answers: rules.Answers) -> rules.Answers:
        if problem := rules.problem(answers):
            raise serializers.ValidationError(problem)
        return answers


class ClassifySerializer(BasedOnSerializer):
    """The reason is needed if the level isn't the suggested one."""

    level = serializers.ChoiceField(choices=CONFIRMED)
    reason = serializers.CharField(max_length=2000, allow_blank=True)


class SafeguardAnswerSerializer(serializers.Serializer[None]):
    control = serializers.ChoiceField(choices=[(one.id, one.name) for one in controls.CONTROLS])
    status = serializers.ChoiceField(choices=STATUSES)
    note = serializers.CharField(max_length=2000, allow_blank=True)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["status"] == Status.NOT_NEEDED and not attrs["note"]:
            raise serializers.ValidationError({"note": ["Say why it isn't needed."]})
        return attrs


class SetSafeguardSerializer(SafeguardAnswerSerializer, BasedOnSerializer):
    evidence = EvidenceSerializer(many=True, max_length=10)  # type: ignore[call-arg]


class SetSafeguardsSerializer(BasedOnSerializer):
    """Several at once. Each one is named, because there is no status for all of them."""

    safeguards = SafeguardAnswerSerializer(  # type: ignore[call-arg]
        many=True, allow_empty=False, max_length=len(controls.CONTROLS)
    )

    def validate_safeguards(self, value: list[dict[str, str]]) -> list[dict[str, str]]:
        if len({one["control"] for one in value}) < len(value):
            raise serializers.ValidationError("Name each safeguard only once.")
        return value


class WriteConditionSerializer(serializers.Serializer[None]):
    """`control` is the safeguard with the gap, or empty for a condition about something else."""

    control = serializers.CharField(max_length=40, allow_blank=True)
    text = serializers.CharField(max_length=500)
    person_id = serializers.UUIDField()
    due = serializers.DateField()


class CompleteSerializer(serializers.Serializer[None]):
    note = serializers.CharField(max_length=2000)
    url = WebAddressField(allow_blank=True)


class WriteRiskSerializer(BasedOnSerializer):
    harm = serializers.CharField(max_length=1000)
    who = serializers.CharField(max_length=300)
    severity = serializers.ChoiceField(choices=Severity.choices)
    treatment = serializers.CharField(max_length=1000, allow_blank=True)


class SubmitSerializer(BasedOnSerializer):
    """`version` is the description that was on the person's screen."""

    version = serializers.IntegerField(min_value=1)


class ReturnSerializer(BasedOnSerializer):
    note = serializers.CharField(max_length=2000)


class WithdrawSerializer(BasedOnSerializer):
    note = serializers.CharField(max_length=2000, allow_blank=True)


class DecideSerializer(BasedOnSerializer):
    """`valid_until` is the last day of an approval. A rejection has none."""

    outcome = serializers.ChoiceField(choices=Outcome.choices)
    reason = serializers.CharField(max_length=2000)
    valid_until = serializers.DateField(allow_null=True)
    conditions = WriteConditionSerializer(  # type: ignore[call-arg]
        many=True, max_length=MOST_CONDITIONS
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        until, today = attrs["valid_until"], timezone.now().date()
        problem = None
        if attrs["outcome"] == Outcome.REJECTED:
            problem = until and "Only an approval has an end."
        elif until is None:
            problem = "An approval needs an end."
        elif until <= today:
            problem = "Choose a day in the future."
        elif until > today + LONGEST_APPROVAL:
            problem = "An approval can last two years at most."
        if problem:
            raise serializers.ValidationError({"valid_until": [problem]})
        if until is None and attrs["conditions"]:
            raise serializers.ValidationError({"conditions": ["Only an approval has conditions."]})
        if until and any(not today <= one["due"] <= until for one in attrs["conditions"]):
            raise serializers.ValidationError(
                {"conditions": ["Each condition is due from today until the approval ends."]}
            )
        return attrs
