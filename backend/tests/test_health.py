import pytest
from django.db import OperationalError, connection
from django.test import Client

URL = "/api/v1/health"


@pytest.mark.django_db
def test_health_is_ok_when_the_database_answers(client: Client) -> None:
    response = client.get(URL)

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_fails_without_details_when_the_database_is_down(
    client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse() -> None:
        raise OperationalError("connection to host db-internal failed for user secret-name")

    monkeypatch.setattr(connection, "cursor", refuse)

    response = client.get(URL)

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}
    assert b"secret-name" not in response.content


def test_health_cannot_be_written_to(client: Client) -> None:
    assert client.post(URL).status_code == 405
