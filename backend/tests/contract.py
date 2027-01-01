"""Compares each answer in the tests with the description of the API, in both directions."""

import re
from functools import cache
from typing import Any

from drf_spectacular.generators import SchemaGenerator
from jsonschema import Draft202012Validator


@cache
def description() -> dict[str, Any]:
    schema: dict[str, Any] = SchemaGenerator().get_schema(public=True)  # type: ignore[no-untyped-call]
    for component in schema["components"]["schemas"].values():
        if "properties" in component:
            # Here, a field that nobody described is a mistake too.
            component["additionalProperties"] = False
    return schema


def check(answer: Any) -> None:
    match = answer.wsgi_request.resolver_match
    if match is None:
        return
    path = "/" + re.sub(r"<\w+:(\w+)>", r"{\1}", match.route)
    operation = description()["paths"].get(path, {}).get(answer.wsgi_request.method.lower())
    if operation is None:
        assert answer.status_code >= 400, f"{path} isn't described"
        return
    described = operation["responses"].get(str(answer.status_code))
    if described is None:
        assert answer.status_code >= 400, f"{path} can answer {answer.status_code}, too"
        described = operation["responses"]["default"]
    if "content" not in described:
        assert answer.content == b"", path
        return
    (body,) = described["content"].values()
    validator = Draft202012Validator({**body["schema"], "components": description()["components"]})
    validator.validate(answer.json())
