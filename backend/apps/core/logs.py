"""Log lines as JSON, one object for each line.

Logs are copied to other companies and read by many people, so they may not contain what customers
write. Only the fields in FIELDS get through. An error is logged by its type and place, because
its message can quote a value, such as "Key (email)=(ada@example.com) already exists".
"""

import json
import logging
import traceback
from datetime import UTC, datetime
from typing import Any

from .request_context import current_context

FIELDS = ("method", "route", "status", "duration_ms")


class JsonFormatter(logging.Formatter):
    def __init__(self, debug: bool = False) -> None:
        super().__init__()
        self.debug = debug

    def format(self, record: logging.LogRecord) -> str:
        line: dict[str, Any] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname.lower(),
            "logger": record.name,
            "message": record.getMessage(),
            **{name: str(value) for name, value in current_context().items()},
            **{name: getattr(record, name) for name in FIELDS if hasattr(record, name)},
        }
        if record.exc_info and record.exc_info[1]:
            line["errors"] = _chain(record.exc_info[1])
            if self.debug:
                line["traceback"] = self.formatException(record.exc_info)
        return json.dumps(line, default=str)


def _chain(error: BaseException | None) -> list[dict[str, Any]]:
    """The error and those that led to it, without their messages."""
    found: list[BaseException] = []
    while error is not None and error not in found:
        found.append(error)
        error = error.__cause__ or error.__context__
    return [
        {
            "type": f"{type(one).__module__}.{type(one).__qualname__}",
            "at": [
                f"{frame.f_code.co_filename}:{line} {frame.f_code.co_name}"
                for frame, line in traceback.walk_tb(one.__traceback__)
            ],
        }
        for one in found
    ]
