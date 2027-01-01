from typing import Any

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.registry.models import SystemVersion
from apps.registry.serializers import OwnerSerializer, VersionSerializer
from apps.tenancy.models import Membership

from .models import ANSWERS, WRITING, Review, Risk, Severity, Step
from .services import Move, latest_version, missing, moves

RISK = ("harm", "who", "severity", "treatment")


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


class SentSerializer(serializers.Serializer[None]):
    """The assessment as it was when somebody sent it."""

    need = serializers.CharField()
    oversight = serializers.CharField()
    limits = serializers.CharField()
    informed = serializers.CharField()
    risks = SentRiskSerializer(many=True)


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


class ReviewRowSerializer(serializers.ModelSerializer[Review]):
    """A review in a list."""

    system_name = serializers.CharField(source="system.name")
    started_by = serializers.CharField(source="started_by.name")
    last_step = serializers.SerializerMethodField()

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
        )
        read_only_fields = fields

    @extend_schema_field(MoveSerializer(allow_null=True))
    def get_last_step(self, review: Review) -> Any:
        """Null while nobody has sent it."""
        steps = list(review.steps.all())
        return MoveSerializer(steps[-1]).data if steps else None


class ReviewListSerializer(serializers.Serializer[Any]):
    reviews = ReviewRowSerializer(many=True)
    may_start = serializers.BooleanField()


class ReviewSerializer(serializers.ModelSerializer[Review]):
    system_name = serializers.CharField(source="system.name")
    owner = OwnerSerializer(source="system.owner", allow_null=True)
    started_by = serializers.CharField(source="started_by.name")
    description = serializers.SerializerMethodField()
    latest_version = serializers.SerializerMethodField()
    risks = serializers.SerializerMethodField()
    steps = serializers.SerializerMethodField()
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

    @extend_schema_field(
        serializers.ListField(
            child=serializers.ChoiceField(choices=[(name, name) for name in (*ANSWERS, "risks")])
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


class BasedOnSerializer(serializers.Serializer[Any]):
    """`based_on` is the revision that was on the person's screen."""

    based_on = serializers.IntegerField(min_value=1)


class AssessmentSerializer(BasedOnSerializer):
    need = serializers.CharField(max_length=2000, allow_blank=True)
    oversight = serializers.CharField(max_length=2000, allow_blank=True)
    limits = serializers.CharField(max_length=2000, allow_blank=True)
    informed = serializers.CharField(max_length=2000, allow_blank=True)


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
