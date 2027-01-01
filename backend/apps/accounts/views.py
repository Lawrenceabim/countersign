from typing import cast

from django.contrib.auth import logout
from django.core.exceptions import ValidationError as InvalidPassword
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, Throttled, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.errors import Problem

from .models import User
from .serializers import (
    EndedSerializer,
    PasswordChangeSerializer,
    PasswordResetSerializer,
    ResetPreviewSerializer,
    ResetTokenSerializer,
    SessionSerializer,
    SignedInSerializer,
    SignInSerializer,
    UserSerializer,
)
from .services import (
    ResetLinkGone,
    TooManyAttempts,
    WrongPassword,
    change_password,
    find_reset,
    open_demo,
    reset_password,
    sign_in,
)
from .sessions import end_sessions


@method_decorator([never_cache, ensure_csrf_cookie], name="dispatch")
class SessionView(APIView):
    """The visitor's own session: who am I, sign in, sign out."""

    permission_classes = (AllowAny,)
    open_to_demo = True

    @extend_schema(responses=SessionSerializer)
    def get(self, request: Request) -> Response:
        """Always 200. It also hands out the CSRF token that sign-in needs."""
        user = UserSerializer(request.user).data if request.user.is_authenticated else None
        return Response({"user": user})

    @extend_schema(request=SignInSerializer, responses=SignedInSerializer)
    def post(self, request: Request) -> Response:
        form = SignInSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            user = sign_in(request._request, **form.validated_data)
        except TooManyAttempts as error:
            raise Throttled(wait=error.seconds) from None
        except WrongPassword:
            raise Problem("wrong_password", "The email address or password is wrong.") from None
        return Response({"user": UserSerializer(user).data})

    @extend_schema(responses={204: None})
    def delete(self, request: Request) -> Response:
        logout(request._request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DemoView(APIView):
    """Look around in an invented organisation, without an account."""

    permission_classes = (AllowAny,)
    open_to_demo = True

    @extend_schema(request=None, responses=SignedInSerializer)
    def post(self, request: Request) -> Response:
        if request.user.is_authenticated and not request.user.is_demo:
            raise Problem("signed_in", "You are signed in. Sign out first to see the demo.")
        try:
            user = open_demo(request._request)
        except User.DoesNotExist:
            raise NotFound from None
        except TooManyAttempts as error:
            raise Throttled(wait=error.seconds) from None
        return Response({"user": UserSerializer(user).data})


class OtherSessionsView(APIView):
    """Sign out everywhere else, for example after losing a laptop."""

    @extend_schema(responses={200: EndedSerializer})
    def delete(self, request: Request) -> Response:
        keep = request._request.session.session_key
        return Response({"ended": end_sessions(cast(User, request.user), keep=keep)})


class PasswordView(APIView):
    @extend_schema(request=PasswordChangeSerializer, responses={204: None})
    def put(self, request: Request) -> Response:
        form = PasswordChangeSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            change_password(
                request._request,
                cast(User, request.user),
                current=form.validated_data["current_password"],
                new=form.validated_data["new_password"],
            )
        except TooManyAttempts as error:
            raise Throttled(wait=error.seconds) from None
        except WrongPassword:
            raise ValidationError({"current_password": ["This password is wrong."]}) from None
        except InvalidPassword as error:
            raise ValidationError({"new_password": error.messages}) from None
        return Response(status=status.HTTP_204_NO_CONTENT)


_LINK_GONE = "This link has expired or was already used. Ask for a new one."


@method_decorator(never_cache, name="dispatch")
class ResetPreviewView(APIView):
    """Whose password a link resets. The token travels in the body, so no log records it."""

    permission_classes = (AllowAny,)
    open_to_demo = True

    @extend_schema(request=ResetTokenSerializer, responses=ResetPreviewSerializer)
    def post(self, request: Request) -> Response:
        form = ResetTokenSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            reset = find_reset(form.validated_data["token"])
        except ResetLinkGone:
            raise NotFound(_LINK_GONE) from None
        return Response({"email": reset.user.email})


@method_decorator(never_cache, name="dispatch")
class PasswordResetView(APIView):
    permission_classes = (AllowAny,)
    open_to_demo = True

    @extend_schema(request=PasswordResetSerializer, responses={204: None})
    def post(self, request: Request) -> Response:
        form = PasswordResetSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            reset_password(request._request, **form.validated_data)
        except ResetLinkGone:
            raise NotFound(_LINK_GONE) from None
        except InvalidPassword as error:
            raise ValidationError({"password": error.messages}) from None
        return Response(status=status.HTTP_204_NO_CONTENT)
