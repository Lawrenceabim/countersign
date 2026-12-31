import uuid
from typing import ClassVar

from django.conf import settings
from django.db import models
from django.db.models.functions import Now

from apps.tenancy.models import Organisation


class AuditEvent(models.Model):
    """One thing that somebody did. The database refuses to change or delete it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organisation = models.ForeignKey(Organisation, on_delete=models.PROTECT, related_name="+")
    # The database's clock, so that several servers can't disagree about the order.
    created_at = models.DateTimeField(db_default=Now(), editable=False)
    # Empty when somebody used a command on the server and not the site.
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name="+"
    )
    event = models.CharField(max_length=60)
    # The record named by the first word of `event`. Not a foreign key, because the event has to
    # outlive the record.
    record_id = models.UUIDField()
    # The member that the event is about, if it is about one.
    person = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name="+"
    )
    # {"roles": [before, after]}
    changes = models.JSONField(default=dict)
    request_id = models.UUIDField(null=True)

    class Meta:
        indexes: ClassVar[list[models.Index]] = [
            models.Index(fields=["organisation", "-created_at", "-id"], name="audit_newest_first"),
        ]

    def __str__(self) -> str:
        return f"{self.event} {self.record_id}"
