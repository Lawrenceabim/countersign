import json
import os
import re
import subprocess
import sys
from pathlib import Path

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


def settings_with(expression: str, **environment: str) -> str:
    """Starts a second Python without debug mode, because settings are read once."""
    values = {
        **{name: value for name, value in os.environ.items() if not name.startswith("DJANGO_")},
        "DJANGO_SECRET_KEY": "for-this-test-only",
        "POSTGRES_PASSWORD": "unused",
        **environment,
    }
    result = subprocess.run(  # noqa: S603 - our own command
        [sys.executable, "-c", f"from config import settings as s; print({expression})"],
        env=values,
        capture_output=True,
        text=True,
        check=True,
    )
    return result.stdout.strip()


def test_production_cookies_are_locked_to_https_and_this_site() -> None:
    names = (
        "s.SESSION_COOKIE_SECURE, s.CSRF_COOKIE_SECURE, s.SESSION_COOKIE_NAME, s.CSRF_COOKIE_NAME"
    )
    assert settings_with(names) == "True True __Host-session __Host-csrf"


def test_production_checks_who_the_database_is() -> None:
    assert settings_with("s.DATABASES['default']['OPTIONS']['sslmode']") == "verify-full"


def test_vercel_says_which_address_is_ours() -> None:
    names = "s.ALLOWED_HOSTS, s.TRUSTED_PROXIES"
    assert settings_with(names) == "['localhost', '127.0.0.1'] 0"
    vercel = {"VERCEL": "1", "VERCEL_PROJECT_PRODUCTION_URL": "countersign.vercel.app"}
    assert settings_with(names, **vercel) == "['countersign.vercel.app'] 1"


def test_vercel_and_nginx_send_the_same_security_headers() -> None:
    root = Path(__file__).parents[2]
    vercel = json.loads((root / "vercel.json").read_text())["headers"]
    nginx = (root / "frontend/nginx.conf").read_text()
    assert [rule["source"] for rule in vercel] == ["/(.*)"]
    assert {header["key"]: header["value"] for header in vercel[0]["headers"]} == {
        name: value.strip('"')
        for name, value in re.findall(r"add_header (\S+) (.+) always;", nginx)
    }
