from collections.abc import Callable
from dataclasses import asdict
from typing import Any, ClassVar
from uuid import UUID

from django.db.models import Prefetch, QuerySet
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.request import Request
from rest_framework.response import Response

from apps.classification.rules import QUESTIONS
from apps.core.errors import Problem
from apps.registry.models import AISystem
from apps.registry.services import Outdated
from apps.tenancy.permissions import Action
from apps.tenancy.views import OrganisationScopedView

from .models import Condition, Decision, Review, Risk, Step
from .serializers import (
    AssessmentSerializer,
    BasedOnSerializer,
    ClassifySerializer,
    CompleteSerializer,
    ConditionSerializer,
    DecideSerializer,
    QuestionSerializer,
    RecordSerializer,
    ReturnSerializer,
    ReviewListSerializer,
    ReviewRowSerializer,
    ReviewSerializer,
    ScreeningSerializer,
    SetSafeguardSerializer,
    SetSafeguardsSerializer,
    SubmitSerializer,
    WithdrawSerializer,
    WriteRiskSerializer,
)
from .services import (
    add_risk,
    answer_screening,
    change_risk,
    classify_review,
    complete_condition,
    decide_review,
    may_start,
    remove_risk,
    return_review,
    set_safeguard,
    set_safeguards,
    start_review,
    submit_review,
    withdraw_review,
    write_assessment,
)

NOT_THERE = (
    Review.DoesNotExist,
    Risk.DoesNotExist,
    Decision.DoesNotExist,
    Condition.DoesNotExist,
    AISystem.DoesNotExist,
)


@method_decorator(never_cache, name="dispatch")
class ReviewsBase(OrganisationScopedView):
    """The services check the right, because it depends on the owner and on the state."""

    def rows(self) -> QuerySet[Review]:
        # Without the copies of the assessments, which can be long.
        steps = Step.objects.defer("content").select_related("by").order_by("number")
        return (
            Review.objects.filter(organisation_id=self.membership.organisation_id)
            .select_related("system", "started_by", "decision__submission__version")
            .prefetch_related(Prefetch("steps", steps), "decision__conditions")
            .order_by("-created_at", "id")
        )

    def answer(self, review_id: UUID, code: int = status.HTTP_200_OK) -> Response:
        review = Review.objects.select_related("system__owner__user", "started_by").get(
            organisation_id=self.membership.organisation_id, pk=review_id
        )
        context = {"membership": self.membership}
        return Response(ReviewSerializer(review, context=context).data, code)

    def change(
        self,
        service: Callable[..., None],
        form: BasedOnSerializer,
        review_id: UUID,
        *ids: UUID,
        code: int = status.HTTP_200_OK,
    ) -> Response:
        form.is_valid(raise_exception=True)
        service(self.membership, review_id, *ids, **form.validated_data)
        return self.answer(review_id, code)

    def handle_exception(self, exc: Exception) -> Response:
        if isinstance(exc, Outdated):
            exc = Problem(
                "outdated",
                "Somebody changed this while it was on your screen. Nothing of yours is saved yet.",
                status.HTTP_409_CONFLICT,
            )
        elif isinstance(exc, NOT_THERE):
            exc = NotFound()
        return super().handle_exception(exc)


class ReviewsView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW}

    @extend_schema(responses=ReviewRowSerializer(many=True))
    def get(self, request: Request, organisation_id: UUID) -> Response:
        """Every review in the organisation, newest first."""
        return Response(ReviewRowSerializer(self.rows(), many=True).data)


class SystemReviewsView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW, "POST": Action.VIEW}

    @extend_schema(responses=ReviewListSerializer)
    def get(self, request: Request, organisation_id: UUID, system_id: UUID) -> Response:
        """The reviews of one system, newest first, and whether this person can start another."""
        system = AISystem.objects.get(organisation_id=organisation_id, pk=system_id)
        found = {
            "reviews": self.rows().filter(system=system),
            "may_start": may_start(self.membership, system),
        }
        return Response(ReviewListSerializer(found).data)

    @extend_schema(request=None, responses={201: ReviewSerializer})
    def post(self, request: Request, organisation_id: UUID, system_id: UUID) -> Response:
        review = start_review(self.membership, system_id)
        return self.answer(review.pk, status.HTTP_201_CREATED)


class ReviewView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW}

    @extend_schema(responses=ReviewSerializer)
    def get(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.answer(review_id)


class AssessmentView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"PUT": Action.VIEW}

    @extend_schema(request=AssessmentSerializer, responses=ReviewSerializer)
    def put(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(write_assessment, AssessmentSerializer(data=request.data), review_id)


class QuestionsView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW}

    @extend_schema(responses=QuestionSerializer(many=True))
    def get(self, request: Request, organisation_id: UUID) -> Response:
        """The questions about the EU AI Act. They are the same for everyone."""
        return Response([asdict(question) for question in QUESTIONS])


class ScreeningView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"PUT": Action.VIEW}

    @extend_schema(request=ScreeningSerializer, responses=ReviewSerializer)
    def put(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(answer_screening, ScreeningSerializer(data=request.data), review_id)


class ClassificationView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.CONFIRM_CLASSIFICATION}

    @extend_schema(request=ClassifySerializer, responses=ReviewSerializer)
    def post(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(classify_review, ClassifySerializer(data=request.data), review_id)


class SafeguardsView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"PUT": Action.VIEW, "PATCH": Action.VIEW}

    @extend_schema(request=SetSafeguardSerializer, responses=ReviewSerializer)
    def put(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        """Says what is known about one safeguard."""
        return self.change(set_safeguard, SetSafeguardSerializer(data=request.data), review_id)

    @extend_schema(request=SetSafeguardsSerializer, responses=ReviewSerializer)
    def patch(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        """Says how several safeguards stand. Their evidence stays as it is."""
        return self.change(set_safeguards, SetSafeguardsSerializer(data=request.data), review_id)


class ConditionsView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW}

    @extend_schema(responses=ConditionSerializer(many=True))
    def get(self, request: Request, organisation_id: UUID) -> Response:
        """The open conditions of all approvals, the most urgent first."""
        found = Condition.objects.filter(organisation_id=organisation_id, done_at=None)
        rows = found.select_related("person", "decision__review__system").order_by("due", "id")
        context = {"membership": self.membership}
        return Response(ConditionSerializer(rows, many=True, context=context).data)


class ConditionDoneView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.VIEW}

    @extend_schema(request=CompleteSerializer, responses=ReviewSerializer)
    def post(self, request: Request, organisation_id: UUID, condition_id: UUID) -> Response:
        """Records that a condition is met. It answers with the review."""
        form = CompleteSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        done = complete_condition(self.membership, condition_id, **form.validated_data)
        return self.answer(done.decision.review_id)


class RisksView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.VIEW}

    @extend_schema(request=WriteRiskSerializer, responses={201: ReviewSerializer})
    def post(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        form = WriteRiskSerializer(data=request.data)
        return self.change(add_risk, form, review_id, code=status.HTTP_201_CREATED)


class RiskView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"PUT": Action.VIEW, "DELETE": Action.VIEW}

    @extend_schema(request=WriteRiskSerializer, responses=ReviewSerializer)
    def put(self, request: Request, organisation_id: UUID, review_id: UUID, risk_id: UUID) -> Any:
        return self.change(change_risk, WriteRiskSerializer(data=request.data), review_id, risk_id)

    @extend_schema(parameters=[BasedOnSerializer], responses={200: ReviewSerializer})
    def delete(
        self, request: Request, organisation_id: UUID, review_id: UUID, risk_id: UUID
    ) -> Response:
        form = BasedOnSerializer(data=request.query_params)
        return self.change(remove_risk, form, review_id, risk_id)


class SubmitView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.VIEW}

    @extend_schema(request=SubmitSerializer, responses=ReviewSerializer)
    def post(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(submit_review, SubmitSerializer(data=request.data), review_id)


class ReturnView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.RETURN_REVIEW}

    @extend_schema(request=ReturnSerializer, responses=ReviewSerializer)
    def post(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(return_review, ReturnSerializer(data=request.data), review_id)


class WithdrawView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.VIEW}

    @extend_schema(request=WithdrawSerializer, responses=ReviewSerializer)
    def post(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(withdraw_review, WithdrawSerializer(data=request.data), review_id)


class DecisionView(ReviewsBase):
    actions: ClassVar[dict[str, Action]] = {
        "GET": Action.VIEW,
        "POST": Action.DECIDE_REVIEW,
    }

    @extend_schema(responses=RecordSerializer)
    def get(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        """The decision record: the result, and everything that it was based on."""
        decision = Decision.objects.select_related("review__system", "submission__version").get(
            organisation_id=organisation_id, review_id=review_id
        )
        return Response(RecordSerializer(decision).data)

    @extend_schema(request=DecideSerializer, responses=ReviewSerializer)
    def post(self, request: Request, organisation_id: UUID, review_id: UUID) -> Response:
        return self.change(decide_review, DecideSerializer(data=request.data), review_id)
