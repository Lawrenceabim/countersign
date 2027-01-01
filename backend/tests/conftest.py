from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from django.db import connection
from django.test import Client

from apps.core.database import prepare_server_account
from apps.tenancy.context import ALL

from . import contract

ACCOUNT = "countersign_test_app"


@pytest.fixture(scope="session")
def django_db_setup(django_db_setup: None, django_db_blocker: Any) -> None:
    with django_db_blocker.unblock():
        prepare_server_account(ACCOUNT, "only-for-tests")
        with connection.cursor() as cursor:
            # Django empties every table after a test that commits. test_audit.py turns it on again.
            cursor.execute("ALTER TABLE audit_auditevent DISABLE TRIGGER audit_no_truncate")


@contextmanager
def as_server() -> Iterator[None]:
    """Use the restricted account. As the owner, a test would pass with broken policies."""
    with connection.cursor() as cursor:
        # A test is one long transaction, so settings of an earlier request would still be there.
        for name in ALL:
            cursor.execute("SELECT set_config(%s, '', false)", [name])
        cursor.execute(f"SET ROLE {ACCOUNT}")
    try:
        yield
    finally:
        with connection.cursor() as cursor:
            cursor.execute("RESET ROLE")


def without_number(answer: Any) -> Any:
    """An error answer without its request number, to see whether two answers look the same."""
    body = answer.json()
    assert body.pop("request_id") == answer["X-Request-ID"]
    return body


@pytest.fixture(autouse=True)
def requests_use_the_server_account(
    request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch
) -> None:
    if not request.node.get_closest_marker("django_db"):
        return
    real = Client.request

    def restricted(self: Client, **environ: Any) -> Any:
        with as_server():
            answer = real(self, **environ)
        contract.check(answer)
        return answer

    monkeypatch.setattr(Client, "request", restricted)
