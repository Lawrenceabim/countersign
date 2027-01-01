from django.urls import path

from .views import (
    AssessmentView,
    ClassificationView,
    ConditionDoneView,
    ConditionsView,
    DecisionView,
    QuestionsView,
    ReturnView,
    ReviewsView,
    ReviewView,
    RisksView,
    RiskView,
    SafeguardsView,
    ScreeningView,
    SubmitView,
    SystemReviewsView,
    WithdrawView,
)

_ALL = "organisations/<uuid:organisation_id>/reviews"
_ONE = f"{_ALL}/<uuid:review_id>"
_SYSTEM = "organisations/<uuid:organisation_id>/systems/<uuid:system_id>"

urlpatterns = [
    path(_ALL, ReviewsView.as_view(), name="reviews"),
    path(f"{_SYSTEM}/reviews", SystemReviewsView.as_view(), name="system-reviews"),
    path(_ONE, ReviewView.as_view(), name="review"),
    path(f"{_ONE}/assessment", AssessmentView.as_view(), name="review-assessment"),
    path(
        "organisations/<uuid:organisation_id>/screening-questions",
        QuestionsView.as_view(),
        name="screening-questions",
    ),
    path(f"{_ONE}/screening", ScreeningView.as_view(), name="review-screening"),
    path(f"{_ONE}/classification", ClassificationView.as_view(), name="review-classification"),
    path(f"{_ONE}/safeguards", SafeguardsView.as_view(), name="review-safeguards"),
    path(
        "organisations/<uuid:organisation_id>/conditions",
        ConditionsView.as_view(),
        name="conditions",
    ),
    path(
        "organisations/<uuid:organisation_id>/conditions/<uuid:condition_id>/done",
        ConditionDoneView.as_view(),
        name="condition-done",
    ),
    path(f"{_ONE}/risks", RisksView.as_view(), name="review-risks"),
    path(f"{_ONE}/risks/<uuid:risk_id>", RiskView.as_view(), name="review-risk"),
    path(f"{_ONE}/submit", SubmitView.as_view(), name="review-submit"),
    path(f"{_ONE}/return", ReturnView.as_view(), name="review-return"),
    path(f"{_ONE}/withdraw", WithdrawView.as_view(), name="review-withdraw"),
    path(f"{_ONE}/decision", DecisionView.as_view(), name="review-decision"),
]
