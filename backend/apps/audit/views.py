from typing import ClassVar
from uuid import UUID

from django.db.models import Q
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.request import Request
from rest_framework.response import Response

from apps.tenancy.permissions import Action
from apps.tenancy.views import OrganisationScopedView

from .models import AuditEvent
from .search import search
from .serializers import AuditEventSerializer, AuditPageSerializer, PageSerializer

PAGE = 50


@method_decorator(never_cache, name="dispatch")
class AuditEventsView(OrganisationScopedView):
    """Newest first. `before` is the last event that the reader already has.

    With search words or filters, it looks at the whole log and not only at one page.
    New events arrive at the front all the time, so page numbers would repeat some of them.
    """

    actions: ClassVar[dict[str, Action]] = {"GET": Action.READ_AUDIT_LOG}

    @extend_schema(parameters=[PageSerializer], responses=AuditPageSerializer)
    def get(self, request: Request, organisation_id: UUID) -> Response:
        form = PageSerializer(data=request.query_params)
        form.is_valid(raise_exception=True)
        events = AuditEvent.objects.filter(organisation_id=organisation_id)
        if before := form.validated_data.get("before"):
            last = events.filter(pk=before).first()
            if last is None:
                raise ValidationError({"before": ["This event isn't in the log."]})
            events = events.filter(
                Q(created_at__lt=last.created_at) | Q(created_at=last.created_at, pk__lt=last.pk)
            )
        wanted = {name: form.validated_data.get(name) for name in ("q", "kind", "since", "until")}
        found = list(
            search(events, **wanted)
            .select_related("actor", "person")
            .order_by("-created_at", "-id")[: PAGE + 1]
        )
        page = found[:PAGE]
        return Response(
            {
                "events": AuditEventSerializer(page, many=True).data,
                "has_older": len(found) > PAGE,
            }
        )
