from typing import Any

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.serializers import LONGEST_PASSWORD

from .models import Invitation, Membership
from .permissions import Action, Role, may

ACTIONS = [(action.value, action.value) for action in Action]


class RolesField(serializers.ListField):
    child = serializers.ChoiceField(choices=Role.choices)

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(max_length=len(Role), **kwargs)


class OrganisationSerializer(serializers.ModelSerializer[Membership]):
    """An organisation as one member sees it."""

    id = serializers.UUIDField(source="organisation_id")
    name = serializers.CharField(source="organisation.name")
    allowed_actions = serializers.SerializerMethodField()

    class Meta:
        model = Membership
        fields = ("id", "name", "roles", "allowed_actions")

    @extend_schema_field(serializers.ListField(child=serializers.ChoiceField(choices=ACTIONS)))
    def get_allowed_actions(self, membership: Membership) -> list[str]:
        """So that the site can hide what would be refused. The API checks again each time."""
        return [action.value for action in Action if may(action, membership.roles)]


class MemberSerializer(serializers.ModelSerializer[Membership]):
    name = serializers.CharField(source="user.name")
    email = serializers.CharField(source="user.email")
    is_you = serializers.SerializerMethodField()

    class Meta:
        model = Membership
        fields = ("id", "name", "email", "roles", "is_you")

    def get_is_you(self, member: Membership) -> bool:
        return bool(member.pk == self.context["membership"].pk)


class InvitationSerializer(serializers.ModelSerializer[Invitation]):
    class Meta:
        model = Invitation
        fields = ("id", "email", "roles", "expires_at")


class NewInvitationSerializer(InvitationSerializer):
    token = serializers.CharField()

    class Meta(InvitationSerializer.Meta):
        fields = (*InvitationSerializer.Meta.fields, "token")  # type: ignore[assignment]


class RolesSerializer(serializers.Serializer[None]):
    roles = RolesField()


class InviteSerializer(serializers.Serializer[None]):
    email = serializers.EmailField(max_length=254)
    roles = RolesField()


class TokenSerializer(serializers.Serializer[None]):
    token = serializers.CharField(max_length=100)


class AcceptSerializer(TokenSerializer):
    name = serializers.CharField(max_length=120, required=False, default="")
    password = serializers.CharField(
        max_length=LONGEST_PASSWORD, trim_whitespace=False, required=False, default=""
    )


class PreviewSerializer(serializers.Serializer[None]):
    organisation = serializers.CharField()
    email = serializers.EmailField()
    roles = RolesField()
    has_account = serializers.BooleanField()


class JoinedSerializer(serializers.Serializer[None]):
    organisation_id = serializers.UUIDField()
