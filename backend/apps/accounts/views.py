from typing import cast

from django.contrib.auth import logout
from django.core.exceptions import ValidationError as InvalidPassword
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.exceptions import Throttled, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .serializers import PasswordChangeSerializer, SignInSerializer, UserSerializer
from .services import TooManyAttempts, WrongPassword, change_password, sign_in
from .sessions import end_sessions


@method_decorator([never_cache, ensure_csrf_cookie], name="dispatch")
class SessionView(APIView):
    """The visitor's own session: who am I, sign in, sign out."""

    permission_classes = (AllowAny,)

    def get(self, request: Request) -> Response:
        """Always 200. It also hands out the CSRF token that sign-in needs."""
        user = UserSerializer(request.user).data if request.user.is_authenticated else None
        return Response({"user": user})

    def post(self, request: Request) -> Response:
        form = SignInSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            user = sign_in(request._request, **form.validated_data)
        except TooManyAttempts as error:
            raise Throttled(wait=error.seconds) from None
        except WrongPassword:
            raise ValidationError(
                {"detail": "The email address or password is wrong."}, code="wrong_password"
            ) from None
        return Response({"user": UserSerializer(user).data})

    def delete(self, request: Request) -> Response:
        logout(request._request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class OtherSessionsView(APIView):
    """Sign out everywhere else, for example after losing a laptop."""

    def delete(self, request: Request) -> Response:
        keep = request._request.session.session_key
        return Response({"ended": end_sessions(cast(User, request.user), keep=keep)})


class PasswordView(APIView):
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
