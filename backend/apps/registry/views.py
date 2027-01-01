from typing import ClassVar
from uuid import UUID

from django.db.models import F, OuterRef, Subquery
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.request import Request
from rest_framework.response import Response

from apps.core.errors import Problem
from apps.tenancy.permissions import Action, may
from apps.tenancy.views import OrganisationScopedView

from .models import AISystem, SystemVersion
from .serializers import (
    AssignSerializer,
    DescribeSerializer,
    FactsSerializer,
    RegisterSerializer,
    SystemRowSerializer,
    SystemSerializer,
)
from .services import Outdated, assign_owner, change_system, describe_system, register_system


@method_decorator(never_cache, name="dispatch")
class RegistryView(OrganisationScopedView):
    def system(self, system_id: UUID, action: Action = Action.VIEW) -> AISystem:
        """Finds the system and checks the right, which can depend on who owns it."""
        system = (
            AISystem.objects.filter(organisation_id=self.membership.organisation_id, pk=system_id)
            .select_related("owner__user")
            .first()
        )
        if system is None:
            raise NotFound
        if not may(action, self.membership.roles, owns=system.owner_id == self.membership.pk):
            raise PermissionDenied("You can't do this with this AI system.")
        return system

    def answer(self, system_id: UUID, code: int = status.HTTP_200_OK) -> Response:
        context = {"membership": self.membership}
        return Response(SystemSerializer(self.system(system_id), context=context).data, code)

    def handle_exception(self, exc: Exception) -> Response:
        if isinstance(exc, Outdated):
            exc = Problem(
                "outdated",
                "Somebody saved a newer description while you were writing. Yours isn't saved yet.",
                status.HTTP_409_CONFLICT,
            )
        return super().handle_exception(exc)


class SystemsView(RegistryView):
    actions: ClassVar[dict[str, Action]] = {
        "GET": Action.VIEW,
        "POST": Action.REGISTER_SYSTEM,
    }

    @extend_schema(responses=SystemRowSerializer(many=True))
    def get(self, request: Request, organisation_id: UUID) -> Response:
        latest = SystemVersion.objects.filter(system=OuterRef("pk")).order_by("-number")
        systems = (
            AISystem.objects.filter(organisation_id=organisation_id)
            .select_related("owner__user")
            .annotate(
                vendor=Subquery(latest.values("vendor")[:1]),
                version=Subquery(latest.values("number")[:1]),
            )
            .order_by(F("name").asc(), "id")
        )
        return Response(SystemRowSerializer(systems, many=True).data)

    @extend_schema(request=RegisterSerializer, responses={201: SystemSerializer})
    def post(self, request: Request, organisation_id: UUID) -> Response:
        form = RegisterSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        system = register_system(self.membership, **form.validated_data)
        return self.answer(system.pk, status.HTTP_201_CREATED)


# These check the right themselves, because an owner may do more than their roles say.


class SystemView(RegistryView):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW, "PUT": Action.VIEW}

    @extend_schema(responses=SystemSerializer)
    def get(self, request: Request, organisation_id: UUID, system_id: UUID) -> Response:
        return self.answer(system_id)

    @extend_schema(request=FactsSerializer, responses=SystemSerializer)
    def put(self, request: Request, organisation_id: UUID, system_id: UUID) -> Response:
        self.system(system_id, Action.EDIT_SYSTEM)
        form = FactsSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        change_system(self.membership, system_id, **form.validated_data)
        return self.answer(system_id)


class SystemOwnerView(RegistryView):
    actions: ClassVar[dict[str, Action]] = {"PUT": Action.VIEW}

    @extend_schema(request=AssignSerializer, responses=SystemSerializer)
    def put(self, request: Request, organisation_id: UUID, system_id: UUID) -> Response:
        self.system(system_id, Action.ASSIGN_OWNER)
        form = AssignSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        assign_owner(self.membership, system_id, form.validated_data["owner_id"])
        return self.answer(system_id)


class SystemVersionsView(RegistryView):
    actions: ClassVar[dict[str, Action]] = {"POST": Action.VIEW}

    @extend_schema(request=DescribeSerializer, responses={201: SystemSerializer})
    def post(self, request: Request, organisation_id: UUID, system_id: UUID) -> Response:
        self.system(system_id, Action.EDIT_SYSTEM)
        form = DescribeSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        describe_system(self.membership, system_id, **form.validated_data)
        return self.answer(system_id, status.HTTP_201_CREATED)
