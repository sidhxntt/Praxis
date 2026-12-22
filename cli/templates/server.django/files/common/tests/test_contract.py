"""The OpenAPI contract: every API route is in openapi/openapi.yaml, and every operation there is served.

`pdm run schema-check` proves the committed file is what drf-spectacular generates from the views;
this test proves the router and the file agree path by path and method by method.
"""

import re
from pathlib import Path
from typing import Any

import yaml
from django.conf import settings
from django.urls import URLPattern, URLResolver, get_resolver
from rest_framework.views import APIView

SCHEMA = Path(settings.BASE_DIR) / "openapi" / "openapi.yaml"
METHODS = {"get", "post", "put", "patch", "delete"}
CONVERTER = re.compile(r"<(?:\w+:)?(\w+)>")


def served(patterns: list[Any] | None = None, prefix: str = "") -> set[tuple[str, str]]:
    """(path, method) for every DRF view the URLconf mounts under /api/."""
    found: set[tuple[str, str]] = set()
    for pattern in get_resolver().url_patterns if patterns is None else patterns:
        route = prefix + str(pattern.pattern)
        if isinstance(pattern, URLResolver):
            found |= served(pattern.url_patterns, route)
            continue
        if not isinstance(pattern, URLPattern) or not route.startswith("api/"):
            continue
        view = getattr(pattern.callback, "cls", None)
        if not (isinstance(view, type) and issubclass(view, APIView)):
            continue
        actions = getattr(pattern.callback, "actions", None)
        methods = set(actions) if isinstance(actions, dict) else {name for name in METHODS if hasattr(view, name)}
        openapi_path = "/" + CONVERTER.sub(r"{\1}", route.lstrip("^").rstrip("$"))
        found |= {(openapi_path, method) for method in methods & METHODS}
    return found


def documented() -> set[tuple[str, str]]:
    document = yaml.safe_load(SCHEMA.read_text(encoding="utf-8"))
    return {
        (route, method) for route, item in (document.get("paths") or {}).items() for method in item if method in METHODS
    }


def test_every_route_is_documented() -> None:
    missing = sorted(served() - documented())
    assert not missing, f"Routes missing from openapi/openapi.yaml (run `pdm run schema`): {missing}"


def test_every_documented_operation_is_served() -> None:
    unserved = sorted(documented() - served())
    assert not unserved, f"openapi/openapi.yaml documents routes nothing serves: {unserved}"


def test_routes_have_no_trailing_slash() -> None:
    slashed = sorted(route for route, _ in served() if route.endswith("/"))
    assert not slashed, f"API paths end without a slash on every Praxis stack: {slashed}"
