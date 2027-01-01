from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import User

from .models import AuditEvent
from .search import MOST_WORDS, Kind


class PersonSerializer(serializers.ModelSerializer[User]):
    class Meta:
        model = User
        fields = ("name", "email")


@extend_schema_field(
    {
        "type": "object",
        "description": "For each field, the value before and after.",
        "additionalProperties": {"type": "array", "minItems": 2, "maxItems": 2, "items": {}},
    }
)
class ChangesField(serializers.JSONField):
    pass


class AuditEventSerializer(serializers.ModelSerializer[AuditEvent]):
    actor = PersonSerializer(allow_null=True)
    person = PersonSerializer(allow_null=True)
    changes = ChangesField()
    request_id = serializers.UUIDField(allow_null=True, read_only=True)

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


class AuditPageSerializer(serializers.Serializer[None]):
    events = AuditEventSerializer(many=True)
    has_older = serializers.BooleanField()


class PageSerializer(serializers.Serializer[None]):
    """Everything except `before` narrows the search. Each word of `q` has to match."""

    before = serializers.UUIDField(required=False)
    q = serializers.CharField(required=False, allow_blank=True, max_length=100)
    kind = serializers.ChoiceField(required=False, choices=Kind.choices)
    since = serializers.DateTimeField(required=False, help_text="From this moment on.")
    until = serializers.DateTimeField(required=False, help_text="Before this moment.")

    def validate_q(self, text: str) -> str:
        if len(text.split()) > MOST_WORDS:
            raise serializers.ValidationError(f"Search for {MOST_WORDS} words at most.")
        return text
