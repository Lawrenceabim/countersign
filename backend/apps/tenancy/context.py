"""Tells PostgreSQL for whom the current transaction works.

The row policies compare each row with these settings. They end with the transaction, so a
connection that is used again can never carry one request's organisation into the next.
"""

from uuid import UUID

from django.db import connection

USER = "app.user_id"
ORGANISATION = "app.organisation_id"
INVITATION = "app.invitation_hash"
ALL = (USER, ORGANISATION, INVITATION)


def _set(name: str, value: str) -> None:
    if not connection.in_atomic_block:
        # The setting would be gone at once, and every later query would find nothing.
        raise RuntimeError("This needs a transaction")
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config(%s, %s, true)", [name, value])


def act_for_user(user_id: UUID) -> None:
    """Lets this transaction see which organisations the person belongs to."""
    _set(USER, str(user_id))


def act_for_organisation(organisation_id: UUID) -> None:
    """Opens one organisation. Check first that the person may enter it."""
    _set(ORGANISATION, str(organisation_id))


def close_organisation() -> None:
    _set(ORGANISATION, "")


def show_invitation(token_hash: str) -> None:
    """Lets this transaction see the one invitation whose secret the visitor knows."""
    _set(INVITATION, token_hash)
