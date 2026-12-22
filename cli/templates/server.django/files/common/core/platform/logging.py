"""Structured JSON logging. Every line carries the request ID of the request being served.

The request-id middleware (core.http.middleware) sets ``request_id_var`` for the request;
``JsonFormatter`` adds it, with any ``structured_fields`` passed through ``extra``, to every
line. Sensitive keys are redacted wherever they appear.
"""

import json
import logging
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

request_id_var: ContextVar[str | None] = ContextVar("praxis_request_id", default=None)

SENSITIVE_KEYS = frozenset(
    {
        "authorization",
        "cookie",
        "set-cookie",
        "password",
        "token",
        "access",
        "refresh",
        "secret",
        "api_key",
        "x-api-key",
    }
)
REDACTED = "[redacted]"


def redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: REDACTED if str(key).lower() in SENSITIVE_KEYS else redact(item) for key, item in value.items()}
    if isinstance(value, list):
        return [redact(item) for item in value]
    return value


class JsonFormatter(logging.Formatter):
    def __init__(self, service: str = "api") -> None:
        super().__init__()
        self.service = service

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "service": self.service,
            "message": record.getMessage(),
        }
        request_id = request_id_var.get()
        if request_id is not None:
            payload["request_id"] = request_id
        if structured_fields := getattr(record, "structured_fields", None):
            payload.update(redact(structured_fields))
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, separators=(",", ":"), default=str)


def logging_settings(level: str, service: str) -> dict[str, Any]:
    """The LOGGING setting: one JSON handler on stdout for every logger."""
    return {
        "version": 1,
        "disable_existing_loggers": False,
        "formatters": {"json": {"()": "core.platform.logging.JsonFormatter", "service": service}},
        "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "json"}},
        "root": {"handlers": ["console"], "level": level},
        "loggers": {
            # The access log (core.http.middleware) replaces Django's own request lines.
            "django.server": {"level": "WARNING"},
            "django.request": {"level": "ERROR"},
        },
    }
