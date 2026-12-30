"""How an error is answered: new features with Praxis's envelope, the ones from before the way they did."""

from typing import Any

from rest_framework.response import Response
from rest_framework.views import exception_handler as old_exception_handler

from core.http.errors import AppError, api_exception_handler

#: The features from before the adoption.
OLD = {"members", "catalog", "loans"}


def exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    package = type(context["view"]).__module__.split(".")
    if isinstance(exc, AppError) or (package[0] in ("modules", "core") and package[1] not in OLD):
        return api_exception_handler(exc, context)
    return old_exception_handler(exc, context)
