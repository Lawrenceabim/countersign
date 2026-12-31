from rest_framework import serializers

from apps.accounts.models import User

from .models import AuditEvent


class PersonSerializer(serializers.ModelSerializer[User]):
    class Meta:
        model = User
        fields = ("name", "email")


class AuditEventSerializer(serializers.ModelSerializer[AuditEvent]):
    actor = PersonSerializer(allow_null=True)
    person = PersonSerializer(allow_null=True)

    class Meta:
        model = AuditEvent
        fields = (
            "id",
            "created_at",
            "event",
            "actor",
            "person",
            "record_id",
            "changes",
            "request_id",
        )


class PageSerializer(serializers.Serializer[None]):
    before = serializers.UUIDField(required=False)
