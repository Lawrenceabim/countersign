from django.urls import path

from .views import AuditEventsView

urlpatterns = [
    path(
        "organisations/<uuid:organisation_id>/audit-events",
        AuditEventsView.as_view(),
        name="audit-events",
    ),
]
