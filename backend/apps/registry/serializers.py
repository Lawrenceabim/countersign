from typing import Any

from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.tenancy.models import Membership
from apps.tenancy.permissions import Action, may
from apps.tenancy.serializers import ACTIONS

from .models import DESCRIPTION, USED, AISystem, SystemVersion


class OwnerSerializer(serializers.ModelSerializer[Membership]):
    name = serializers.CharField(source="user.name")

    class Meta:
        model = Membership
        fields = ("id", "name")


class VersionSerializer(serializers.ModelSerializer[SystemVersion]):
    created_by = serializers.CharField(source="created_by.name")

    class Meta:
        model = SystemVersion
        fields = ("number", "created_at", "created_by", "reason", *DESCRIPTION)
        read_only_fields = fields


class SystemRowSerializer(serializers.ModelSerializer[AISystem]):
    """A system in the list."""

    owner = OwnerSerializer(allow_null=True)
    vendor = serializers.CharField()
    version = serializers.IntegerField()

    class Meta:
        model = AISystem
        fields = ("id", "name", "stage", "owner", "vendor", "version")


class SystemSerializer(serializers.ModelSerializer[AISystem]):
    owner = OwnerSerializer(allow_null=True)
    versions = serializers.SerializerMethodField()
    allowed_actions = serializers.SerializerMethodField()

    class Meta:
        model = AISystem
        fields = ("id", "name", "stage", "in_use_since", "owner", "versions", "allowed_actions")
        read_only_fields = fields

    @extend_schema_field(VersionSerializer(many=True))
    def get_versions(self, system: AISystem) -> Any:
        """Newest first, so the first one is the current description."""
        versions = system.versions.select_related("created_by").order_by("-number")
        return VersionSerializer(versions, many=True).data

    @extend_schema_field(serializers.ListField(child=serializers.ChoiceField(choices=ACTIONS)))
    def get_allowed_actions(self, system: AISystem) -> list[str]:
        """What this person may do with this system."""
        member: Membership = self.context["membership"]
        owns = system.owner_id == member.pk
        return [action.value for action in Action if may(action, member.roles, owns=owns)]


class FactsSerializer(serializers.ModelSerializer[AISystem]):
    in_use_since = serializers.DateField(allow_null=True)

    class Meta:
        model = AISystem
        fields = ("name", "stage", "in_use_since")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        since = attrs["in_use_since"]
        if since and attrs["stage"] not in USED:
            raise serializers.ValidationError(
                {"in_use_since": ["Only a system that is or was in use has this date."]}
            )
        # One day more, because it may already be tomorrow where the reader lives.
        if since and (since - timezone.now().date()).days > 1:
            raise serializers.ValidationError({"in_use_since": ["This date is in the future."]})
        return attrs


class RegisterSerializer(FactsSerializer):
    owner_id = serializers.UUIDField(allow_null=True)
    purpose = serializers.CharField(max_length=2000)
    vendor = serializers.CharField(max_length=200, allow_blank=True)
    model = serializers.CharField(max_length=200, allow_blank=True)
    data_used = serializers.CharField(max_length=1000, allow_blank=True)
    people = serializers.CharField(max_length=1000, allow_blank=True)
    regions = serializers.CharField(max_length=300, allow_blank=True)

    class Meta(FactsSerializer.Meta):
        fields = (*FactsSerializer.Meta.fields, "owner_id", *DESCRIPTION)  # type: ignore[assignment]


class DescribeSerializer(serializers.ModelSerializer[SystemVersion]):
    """`based_on` is the version that the person saw while writing."""

    based_on = serializers.IntegerField(min_value=1)

    class Meta:
        model = SystemVersion
        fields = ("based_on", "reason", *DESCRIPTION)
        extra_kwargs = {name: {"required": True} for name in ("reason", *DESCRIPTION)}  # noqa: RUF012


class AssignSerializer(serializers.Serializer[None]):
    """Without a member, the system has no owner."""

    owner_id = serializers.UUIDField(allow_null=True)
