"""The description of the API (OpenAPI), from which the site's types are made.

`python manage.py spectacular --file openapi.yaml --validate --fail-on-warn` writes it. The tests
compare every answer with it, so it can't say something that isn't true.
"""

from typing import Any


def add_problems(result: dict[str, Any], generator: Any, **kwargs: Any) -> dict[str, Any]:
    """Every address can answer with an error, and all errors have the same form."""
    result["components"]["schemas"]["Problem"] = {
        "type": "object",
        "required": ["type", "title", "status", "code", "detail", "request_id"],
        "properties": {
            **{name: {"type": "string"} for name in ("type", "title", "code", "detail")},
            "status": {"type": "integer"},
            "request_id": {"type": ["string", "null"], "format": "uuid"},
            "fields": {
                "type": "object",
                "additionalProperties": {"type": "array", "items": {"type": "string"}},
            },
        },
    }
    problem = {"schema": {"$ref": "#/components/schemas/Problem"}}
    for operations in result["paths"].values():
        for operation in operations.values():
            operation["responses"]["default"] = {
                "description": "An error",
                "content": {"application/problem+json": problem},
            }
    return result
