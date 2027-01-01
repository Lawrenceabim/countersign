from pathlib import Path

from django.core.management import call_command

FILE = Path(__file__).parents[1] / "openapi.yaml"


def test_the_file_describes_the_api_as_it_is_now(tmp_path: Path) -> None:
    now = tmp_path / "openapi.yaml"
    call_command("spectacular", file=str(now), validate=True, fail_on_warn=True)
    assert now.read_text() == FILE.read_text(), (
        "Run `manage.py spectacular --file openapi.yaml`, then `npm run types` in frontend/"
    )
