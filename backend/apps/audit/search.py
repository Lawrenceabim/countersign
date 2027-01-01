"""Finds entries of the audit log by the words that people see on the page."""

from datetime import datetime

from django.db.models import Func, Q, QuerySet, TextChoices, TextField

from .models import AuditEvent
from .services import Event

MOST_WORDS = 8


class Kind(TextChoices):
    """The first word of an event."""

    SYSTEM = "system", "AI systems"
    REVIEW = "review", "Reviews and decisions"
    MEMBER = "member", "Members"
    INVITATION = "invitation", "Invitations"
    ACCOUNT = "account", "Sign-ins and passwords"
    ORGANISATION = "organisation", "Organisation"


# The site turns each event into a sentence. These are the words of the sentence that aren't part
# of the stored event. A test fails if an event is missing here.
WORDS: dict[Event, str] = {
    Event.ORGANISATION_CREATED: "created the organisation",
    Event.INVITATION_CREATED: "invited replaced the invitation",
    Event.INVITATION_WITHDRAWN: "withdrew the invitation",
    Event.MEMBER_JOINED: "joined as",
    Event.MEMBER_ROLES_CHANGED: "changed roles",
    Event.MEMBER_REMOVED: "removed",
    Event.MEMBER_LEFT: "left",
    Event.SYSTEM_REGISTERED: "registered the ai system looked after by owner",
    Event.SYSTEM_CHANGED: "changed the name stage start of use",
    Event.SYSTEM_OWNER_CHANGED: "made the owner left without an owner",
    Event.SYSTEM_DESCRIBED: "saved version changed description",
    Event.REVIEW_STARTED: "started a review",
    Event.REVIEW_ASSESSED: "wrote in the assessment",
    Event.REVIEW_RISK_ADDED: "added a risk",
    Event.REVIEW_RISK_CHANGED: "changed reworded a risk",
    Event.REVIEW_RISK_REMOVED: "removed a risk",
    Event.REVIEW_SCREENED: "answered the questions about the eu ai act suggested level risk",
    Event.REVIEW_SAFEGUARD_SET: "recorded safeguard as",
    Event.REVIEW_CONDITION_DONE: "recorded a condition as done due",
    Event.REVIEW_CLASSIFIED: "confirmed set the eu ai act level risk suggested",
    Event.REVIEW_SUBMITTED: "sent for review described in version",
    Event.REVIEW_RETURNED: "asked for changes sent back returned",
    Event.REVIEW_WITHDRAWN: "withdrew the review",
    Event.REVIEW_DECIDED: "decision decided until described in version",
    Event.ACCOUNT_SIGNED_IN: "signed in",
    Event.ACCOUNT_PASSWORD_CHANGED: "changed their password",
    Event.ACCOUNT_PASSWORD_RESET: "set a new password with a reset link",
}

# The log stores short names, and the page shows other words for them.
STORED_AS = {
    "administrator": "admin",
    "data": "data_used",
    "affected": "people",
    "needed": "need",
    "control": "oversight",
    "told": "informed",
}


class Values(Func):
    """The stored values as text, without the names of the fields."""

    function = "jsonb_path_query_array"
    template = "%(function)s(%(expressions)s, '$.*')::text"
    output_field = TextField()


def _matches(word: str) -> Q:
    events = [event.value for event, words in WORDS.items() if word in words]
    found = Q(event__in=events) | Q(values__icontains=word)
    if stored := STORED_AS.get(word):
        found |= Q(values__icontains=f'"{stored}"')
    for who in ("actor", "person"):
        found |= Q(**{f"{who}__name__icontains": word}) | Q(**{f"{who}__email__icontains": word})
    return found


def search(
    events: QuerySet[AuditEvent],
    *,
    q: str | None,
    kind: str | None,
    since: datetime | None,
    until: datetime | None,
) -> QuerySet[AuditEvent]:
    """`events` is already limited to one organisation."""
    if kind:
        events = events.filter(event__startswith=f"{kind}.")
    if since:
        events = events.filter(created_at__gte=since)
    if until:
        events = events.filter(created_at__lt=until)
    if q:
        events = events.annotate(values=Values("changes"))
        for word in q.lower().split():
            events = events.filter(_matches(word))
    return events
