from typing import Any, ClassVar, cast
from uuid import UUID

from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import ValidationError as InvalidPassword
from django.db import transaction
from django.http import HttpRequest
from django.http.response import HttpResponseBase
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.services import start_session
from apps.core.errors import Problem
from apps.core.request_context import note

from .context import act_for_organisation, act_for_user
from .models import Invitation, Membership
from .permissions import Action, may
from .serializers import (
    AcceptSerializer,
    InvitationSerializer,
    InviteSerializer,
    JoinedSerializer,
    MemberSerializer,
    NewInvitationSerializer,
    OrganisationSerializer,
    PreviewSerializer,
    RolesSerializer,
    TokenSerializer,
)
from .services import (
    InvitationGone,
    Refused,
    SignInFirst,
    accept_invitation,
    change_roles,
    find_invitation,
    invite,
    remove_member,
    withdraw_invitation,
)


class PersonalView(APIView):
    """Runs in one transaction and tells the database who is asking."""

    def dispatch(self, request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponseBase:
        with transaction.atomic():
            response = super().dispatch(request, *args, **kwargs)
            if getattr(response, "exception", False):
                # REST framework has turned an error into an answer. The work is undone anyway.
                transaction.set_rollback(True)
        return response

    def initial(self, request: Request, *args: Any, **kwargs: Any) -> None:
        super().initial(request, *args, **kwargs)
        act_for_user(cast(User, request.user).pk)


class OrganisationsView(PersonalView):
    @extend_schema(responses=OrganisationSerializer(many=True))
    def get(self, request: Request) -> Response:
        """The organisations that this person belongs to."""
        memberships = (
            Membership.objects.filter(user=cast(User, request.user))
            .select_related("organisation")
            .order_by("organisation__name", "id")
        )
        return Response(OrganisationSerializer(memberships, many=True).data)


class OrganisationScopedView(PersonalView):
    """Base for everything inside one organisation. Its address has `organisation_id`.

    Someone who isn't a member gets 404, the same as for an organisation that doesn't exist.
    From there on, the database shows only the rows of this organisation.
    A method that isn't in `actions` is refused, so a forgotten rule can't open anything.
    """

    actions: ClassVar[dict[str, Action]] = {}
    membership: Membership

    def initial(self, request: Request, *args: Any, **kwargs: Any) -> None:
        super().initial(request, *args, **kwargs)
        membership = (
            Membership.objects.filter(
                organisation_id=kwargs["organisation_id"], user=cast(User, request.user)
            )
            .select_related("organisation")
            .first()
        )
        if membership is None:
            raise NotFound
        act_for_organisation(membership.organisation_id)
        note(organisation_id=membership.organisation_id)
        self.membership = membership
        action = self.actions.get(request.method or "")
        if hasattr(self, (request.method or "").lower()) and (
            action is None or not may(action, membership.roles)
        ):
            raise PermissionDenied("Your roles in this organisation don't allow this.")

    def handle_exception(self, exc: Exception) -> Response:
        if isinstance(exc, Refused):
            exc = Problem(exc.code, str(exc))
        elif isinstance(exc, Membership.DoesNotExist | Invitation.DoesNotExist):
            exc = NotFound()
        return super().handle_exception(exc)


class MembersView(OrganisationScopedView):
    actions: ClassVar[dict[str, Action]] = {"GET": Action.VIEW}

    @extend_schema(responses=MemberSerializer(many=True))
    def get(self, request: Request, organisation_id: UUID) -> Response:
        members = (
            Membership.objects.filter(organisation_id=organisation_id)
            .select_related("user")
            .order_by("user__name", "id")
        )
        context = {"membership": self.membership}
        return Response(MemberSerializer(members, many=True, context=context).data)


class MemberView(OrganisationScopedView):
    # Everybody may leave, so `delete` checks the rest itself.
    actions: ClassVar[dict[str, Action]] = {
        "PATCH": Action.MANAGE_MEMBERS,
        "DELETE": Action.VIEW,
    }

    @extend_schema(request=RolesSerializer, responses=MemberSerializer)
    def patch(self, request: Request, organisation_id: UUID, member_id: UUID) -> Response:
        form = RolesSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        member = change_roles(self.membership, member_id, form.validated_data["roles"])
        return Response(MemberSerializer(member, context={"membership": self.membership}).data)

    @extend_schema(responses={204: None})
    def delete(self, request: Request, organisation_id: UUID, member_id: UUID) -> Response:
        leaving = member_id == self.membership.pk
        if not leaving and not may(Action.MANAGE_MEMBERS, self.membership.roles):
            raise PermissionDenied("Only an administrator can remove someone else.")
        remove_member(self.membership, member_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


@method_decorator(never_cache, name="dispatch")
class InvitationsView(OrganisationScopedView):
    actions: ClassVar[dict[str, Action]] = {
        "GET": Action.MANAGE_MEMBERS,
        "POST": Action.MANAGE_MEMBERS,
    }

    @extend_schema(responses=InvitationSerializer(many=True))
    def get(self, request: Request, organisation_id: UUID) -> Response:
        invitations = Invitation.objects.filter(organisation_id=organisation_id).order_by("email")
        return Response(InvitationSerializer(invitations, many=True).data)

    @extend_schema(request=InviteSerializer, responses={201: NewInvitationSerializer})
    def post(self, request: Request, organisation_id: UUID) -> Response:
        """The token is in this answer only. The site turns it into a link."""
        form = InviteSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        invitation, token = invite(self.membership, **form.validated_data)
        body = {**InvitationSerializer(invitation).data, "token": token}
        return Response(body, status=status.HTTP_201_CREATED)


class InvitationView(OrganisationScopedView):
    actions: ClassVar[dict[str, Action]] = {"DELETE": Action.MANAGE_MEMBERS}

    @extend_schema(responses={204: None})
    def delete(self, request: Request, organisation_id: UUID, invitation_id: UUID) -> Response:
        withdraw_invitation(self.membership, invitation_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


_GONE = "This invitation has expired or was already used. Ask for a new one."


@method_decorator(never_cache, name="dispatch")
class InvitationPreviewView(APIView):
    """Open to everyone who has the token. It travels in the body, so no log records it."""

    permission_classes = (AllowAny,)

    @extend_schema(request=TokenSerializer, responses=PreviewSerializer)
    def post(self, request: Request) -> Response:
        form = TokenSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            invitation = find_invitation(form.validated_data["token"])
        except InvitationGone:
            raise NotFound(_GONE) from None
        return Response(
            {
                "organisation": invitation.organisation.name,
                "email": invitation.email,
                "roles": invitation.roles,
                "has_account": User.objects.filter(email=invitation.email).exists(),
            }
        )


@method_decorator(never_cache, name="dispatch")
class InvitationAcceptView(APIView):
    permission_classes = (AllowAny,)

    @extend_schema(request=AcceptSerializer, responses=JoinedSerializer)
    def post(self, request: Request) -> Response:
        form = AcceptSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        user = None if isinstance(request.user, AnonymousUser) else request.user
        if user is None and not form.validated_data["name"].strip():
            raise ValidationError({"name": ["Enter your name."]})
        try:
            member = accept_invitation(user=user, **form.validated_data)
        except InvitationGone:
            raise NotFound(_GONE) from None
        except SignInFirst:
            raise Problem(
                "sign_in_first", "This address already has an account. Sign in to join."
            ) from None
        except Refused as error:
            raise Problem(error.code, str(error)) from None
        except InvalidPassword as error:
            raise ValidationError({"password": error.messages}) from None
        if user is None:
            start_session(request._request, member.user)
        return Response({"organisation_id": member.organisation_id})
