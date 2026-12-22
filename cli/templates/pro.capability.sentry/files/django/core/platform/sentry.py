"""Error reporting (sentry): unhandled exceptions reach Sentry, without credentials or cookies.

config/settings/base.py calls ``configure_sentry`` with SENTRY_DSN; without a DSN nothing is sent.
send_default_pii stays off, and the Authorization and Cookie headers are removed from every event.
"""

from typing import Any

import sentry_sdk
from sentry_sdk.integrations.django import DjangoIntegration

SENSITIVE_HEADERS = frozenset({"authorization", "cookie", "set-cookie", "x-api-key"})


def scrub(event: Any, hint: Any) -> Any:
    request = event.get("request") or {}
    headers = request.get("headers")
    if isinstance(headers, dict):
        request["headers"] = {key: value for key, value in headers.items() if key.lower() not in SENSITIVE_HEADERS}
    request.pop("cookies", None)
    return event


def configure_sentry(dsn: str | None, environment: str, traces_sample_rate: float) -> None:
    if not dsn:
        return
    sentry_sdk.init(
        dsn=dsn,
        environment=environment,
        send_default_pii=False,
        traces_sample_rate=traces_sample_rate,
        integrations=[DjangoIntegration()],
        before_send=scrub,
    )
