"""Errors have one form. Logs say what happened, and never what people wrote."""

import io
import json
import logging
from collections.abc import Iterator
from typing import Any
from uuid import UUID

import pytest
from django.conf import settings
from django.test import Client

from apps.core.logs import JsonFormatter
from apps.core.request_context import current_context, note
from apps.tenancy.models import Membership
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

from .test_tenancy import PASSWORD, client_of, join, person, send


@pytest.fixture
def log() -> Iterator[io.StringIO]:
    """What the server would write in production."""
    written = io.StringIO()
    handler = logging.StreamHandler(written)
    handler.setFormatter(JsonFormatter())
    logging.getLogger().addHandler(handler)
    yield written
    logging.getLogger().removeHandler(handler)


def lines(log: io.StringIO) -> list[dict[str, Any]]:
    return [json.loads(line) for line in log.getvalue().splitlines()]


def check(answer: Any, status: int, code: str) -> dict[str, Any]:
    body: dict[str, Any] = answer.json()
    assert answer["Content-Type"] == "application/problem+json"
    assert (answer.status_code, body["status"], body["code"]) == (status, status, code)
    assert body["request_id"] == answer["X-Request-ID"]
    assert body["detail"]
    assert body["title"]
    assert body["type"] == "about:blank"
    return body


# --- errors


@pytest.mark.django_db
def test_every_kind_of_error_has_the_same_form() -> None:
    org = create_organisation("Northwind", person("Ada"))
    admin = Membership.objects.get(organisation=org)
    ada, ben = client_of(admin), client_of(join(org, "Ben", Role.CONTRIBUTOR))
    base = f"organisations/{org.pk}"
    myself = f"{base}/members/{admin.pk}"

    check(send(Client(), "get", "organisations"), 401, "not_authenticated")
    check(send(ben, "get", f"{base}/invitations"), 403, "permission_denied")
    check(send(ada, "get", f"organisations/{admin.pk}/members"), 404, "not_found")
    check(ada.get("/api/v1/nothing"), 404, "not_found")
    check(send(ada, "put", "organisations"), 405, "method_not_allowed")
    check(send(ada, "delete", myself), 400, "last_administrator")
    check(send(ada, "patch", myself, {"roles": ["reviewer"]}), 400, "own_roles")
    check(ada.post(f"/api/v1/{base}/invitations", "{", "application/json"), 400, "parse_error")
    check(ada.post(f"/api/v1/{base}/invitations", {}), 415, "unsupported_media_type")
    check(ada.get("/api/v1/organisations", HTTP_HOST="evil.example"), 400, "bad_request")
    check(send(Client(enforce_csrf_checks=True), "delete", "session"), 403, "csrf_failed")


@pytest.mark.django_db
def test_field_errors_are_lists_of_sentences_however_deep_they_were() -> None:
    org = create_organisation("Northwind", person("Ada"))
    ada = client_of(Membership.objects.get(organisation=org))
    body = {"email": "nonsense", "roles": ["reviewer", "king"]}
    answer = check(send(ada, "post", f"organisations/{org.pk}/invitations", body), 400, "invalid")
    assert set(answer["fields"]) == {"email", "roles"}
    for sentences in answer["fields"].values():
        assert sentences
        assert all(isinstance(sentence, str) for sentence in sentences)
    whole = ada.post(f"/api/v1/organisations/{org.pk}/invitations", "[]", "application/json")
    assert "fields" not in check(whole, 400, "invalid")


@pytest.mark.django_db
def test_too_many_attempts_still_say_how_long_to_wait() -> None:
    for _ in range(20):
        answer = send(Client(), "post", "session", {"email": "a@example.com", "password": "x"})
    check(answer, 429, "throttled")
    assert int(answer["Retry-After"]) > 0


def broken_view(monkeypatch: pytest.MonkeyPatch, message: str) -> None:
    def fail(*args: Any) -> None:
        try:
            raise KeyError(message)
        except KeyError as error:
            raise ValueError(message) from error

    monkeypatch.setattr("apps.tenancy.views.OrganisationsView.get", fail)


@pytest.mark.django_db
def test_a_mistake_in_our_code_tells_the_visitor_nothing_and_the_log_where_it_is(
    monkeypatch: pytest.MonkeyPatch, log: io.StringIO
) -> None:
    ada = person("Ada")
    client = client_of(ada)
    client.raise_request_exception = False
    broken_view(monkeypatch, "Key (email)=(secret@example.com)")

    answer = send(client, "get", "organisations")

    body = check(answer, 500, "server_error")
    assert "secret@example.com" not in str(body) + log.getvalue()
    found, summary = lines(log)
    assert [error["type"] for error in found["errors"]] == [
        "builtins.ValueError",
        "builtins.KeyError",
    ]
    assert found["errors"][0]["at"][-1].endswith("fail")
    assert (summary["message"], summary["status"], summary["level"]) == ("request", 500, "error")
    for line in (found, summary):
        assert line["request_id"] == body["request_id"]
        assert line["user_id"] == str(ada.pk)


# --- logs


@pytest.mark.django_db
def test_a_request_is_one_line_with_who_and_where(log: io.StringIO) -> None:
    org = create_organisation("Northwind", person("Ada"))
    admin = Membership.objects.get(organisation=org)
    answer = send(client_of(admin), "get", f"organisations/{org.pk}/members")
    (line,) = lines(log)
    assert line.pop("time").endswith("+00:00")
    assert line.pop("duration_ms") >= 0
    assert line == {
        "level": "info",
        "logger": "apps.core.request_context",
        "message": "request",
        "request_id": answer["X-Request-ID"],
        "user_id": str(admin.user_id),
        "organisation_id": str(org.pk),
        "method": "GET",
        "route": "api/v1/organisations/<uuid:organisation_id>/members",
        "status": 200,
    }


@pytest.mark.django_db
def test_no_log_line_contains_what_people_sent(log: io.StringIO) -> None:
    org = create_organisation("Northwind", person("Ada"))
    sent = {"ada@example.com", "new@example.com", "Nia Okafor", PASSWORD}
    sent |= {"a wrong password", "another long phrase", "pasted-secret", "Northwind"}

    ada = Client()
    account = {"email": "ada@example.com"}
    send(ada, "post", "session", {**account, "password": "a wrong password"})
    assert send(ada, "post", "session", {**account, "password": PASSWORD}).status_code == 200
    body: dict[str, Any] = {"email": "new@example.com", "roles": ["reviewer"]}
    token = send(ada, "post", f"organisations/{org.pk}/invitations", body).json()["token"]
    ada.get(f"/api/v1/organisations/{org.pk}/audit-events?before=pasted-secret")
    ada.get("/api/v1/invitations/pasted-secret")
    body = {"token": token, "name": "Nia Okafor", "password": "another long phrase"}
    nia = Client()
    assert send(nia, "post", "invitations/accept", body).status_code == 200
    sent |= {token} | {one.cookies[settings.SESSION_COOKIE_NAME].value for one in (ada, nia)}

    written = log.getvalue()
    assert len(lines(log)) >= 7
    for secret in sent:
        assert secret not in written


def test_a_field_that_is_not_listed_is_left_out(log: io.StringIO) -> None:
    logging.getLogger("apps.x").warning("saved", extra={"answer": "we use it to rank people"})
    assert "rank people" not in log.getvalue()


@pytest.mark.django_db
def test_health_checks_are_logged_only_when_they_fail(
    client: Client, monkeypatch: pytest.MonkeyPatch, log: io.StringIO
) -> None:
    client.get("/api/v1/health")
    assert lines(log) == []
    monkeypatch.setattr("apps.core.views.database_answers", lambda: False)
    client.get("/api/v1/health")
    assert lines(log)[0]["status"] == 503


@pytest.mark.django_db
def test_nothing_is_remembered_after_a_request(client: Client) -> None:
    client.get("/api/v1/health")
    note(user_id=UUID(int=1))  # outside a request, this does nothing
    assert current_context() == {}
