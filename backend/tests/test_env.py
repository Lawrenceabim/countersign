import os
import subprocess
import sys

import pytest
from django.core.exceptions import ImproperlyConfigured

from config.env import env_bool, env_int, env_list, env_str


def test_a_missing_or_empty_required_value_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SAMPLE", raising=False)
    with pytest.raises(ImproperlyConfigured, match="SAMPLE"):
        env_str("SAMPLE")

    monkeypatch.setenv("SAMPLE", "")
    with pytest.raises(ImproperlyConfigured, match="SAMPLE"):
        env_str("SAMPLE")


@pytest.mark.parametrize(("raw", "expected"), [("true", True), ("ON", True), ("0", False)])
def test_booleans(monkeypatch: pytest.MonkeyPatch, raw: str, expected: bool) -> None:
    monkeypatch.setenv("SAMPLE", raw)
    assert env_bool("SAMPLE", default=not expected) is expected


def test_a_typo_is_refused_and_not_guessed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SAMPLE", "ture")
    with pytest.raises(ImproperlyConfigured):
        env_bool("SAMPLE", default=False)
    with pytest.raises(ImproperlyConfigured):
        env_int("SAMPLE", default=1)


def test_lists_ignore_spaces_and_empty_items(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SAMPLE", "a, b,,")
    assert env_list("SAMPLE", default="") == ["a", "b"]


def test_production_cookies_are_locked_to_https_and_this_site() -> None:
    """Starts a second Python, because settings are read once."""
    environment = {
        **os.environ,
        "DJANGO_DEBUG": "false",
        "DJANGO_SECRET_KEY": "for-this-test-only",
        "POSTGRES_PASSWORD": "unused",
    }
    script = (
        "from config import settings as s;"
        "print(s.SESSION_COOKIE_SECURE, s.CSRF_COOKIE_SECURE,"
        " s.SESSION_COOKIE_NAME, s.CSRF_COOKIE_NAME)"
    )
    result = subprocess.run(  # noqa: S603 - our own command
        [sys.executable, "-c", script], env=environment, capture_output=True, text=True, check=True
    )
    assert result.stdout.split() == ["True", "True", "__Host-session", "__Host-csrf"]
