"""The three probes, identical on every Praxis stack (no trailing slash, case-sensitive):

    GET /api/v1/health/live     200 {"status":"ok"} while the process runs
    GET /api/v1/health/ready    200 {"status":"ready"}, or 503 {"status":"unavailable"} when a
                                dependency check fails, before startup finishes or while
                                shutting down
    GET /api/v1/health/startup  200 {"status":"ready"} once startup has finished, 503 until then

``HealthProbeMiddleware`` is the first middleware (config/settings/base.py), so the probes never
depend on host checks, rate limits, authentication or a module. The views below describe the
same responses for the OpenAPI document.
"""

import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, wait
from typing import Literal

from django.db import connections
from django.http import HttpRequest, HttpResponse
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from core.platform.lifecycle import runtime

log = logging.getLogger("praxis.health")

HEALTH_PATHS = {
    "/api/v1/health/live": "live",
    "/api/v1/health/ready": "ready",
    "/api/v1/health/startup": "startup",
}
Probe = Literal["live", "ready", "startup"]
Status = Literal["ok", "ready", "unavailable"]


def _run_checks() -> bool:
    checks = list(runtime.checks)
    if not checks:
        return True

    def run(check: Callable[[], None]) -> None:
        try:
            check()
        finally:
            connections.close_all()

    executor = ThreadPoolExecutor(max_workers=len(checks), thread_name_prefix="readiness")
    try:
        futures = {executor.submit(run, item.check): item.name for item in checks}
        done, pending = wait(futures, timeout=runtime.check_timeout_seconds)
        healthy = not pending
        for future in pending:
            log.warning("readiness check timed out", extra={"structured_fields": {"check": futures[future]}})
        for future in done:
            error = future.exception()
            if error is not None:
                healthy = False
                log.warning(
                    "readiness check failed",
                    exc_info=error,
                    extra={"structured_fields": {"check": futures[future]}},
                )
        return healthy
    finally:
        executor.shutdown(wait=False, cancel_futures=True)


def probe(kind: Probe) -> tuple[int, Status]:
    state = runtime.state
    if kind == "live":
        return 200, "ok"
    if kind == "startup":
        return (200, "ready") if state.started else (503, "unavailable")
    if not state.started or state.shutting_down or not _run_checks():
        return 503, "unavailable"
    return 200, "ready"


def health_response(kind: Probe) -> HttpResponse:
    status, body = probe(kind)
    response = HttpResponse(
        f'{{"status":"{body}"}}'.encode(), status=status, content_type="application/json; charset=utf-8"
    )
    response["Cache-Control"] = "no-store"
    return response


class HealthProbeMiddleware:
    """Answers the three probes before every other middleware; other paths pass through."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        kind = HEALTH_PATHS.get(request.path_info)
        if kind is not None and request.method in {"GET", "HEAD"}:
            return health_response(kind)  # type: ignore[arg-type]
        return self.get_response(request)


class HealthStatusSerializer(serializers.Serializer[dict[str, str]]):
    """The result of a health probe."""

    status = serializers.ChoiceField(choices=["ok", "ready", "unavailable"])


class _Probe(APIView):
    permission_classes = [AllowAny]
    authentication_classes: list[type] = []
    throttle_classes: list[type] = []
    kind: Probe = "live"

    def get(self, request: Request) -> Response:
        status, body = probe(self.kind)
        return Response({"status": body}, status=status, headers={"Cache-Control": "no-store"})


class LiveView(_Probe):
    kind = "live"

    @extend_schema(operation_id="healthLive", tags=["health"], responses={200: HealthStatusSerializer})
    def get(self, request: Request) -> Response:
        return super().get(request)


class ReadyView(_Probe):
    kind = "ready"

    @extend_schema(
        operation_id="healthReady",
        tags=["health"],
        responses={200: HealthStatusSerializer, 503: HealthStatusSerializer},
    )
    def get(self, request: Request) -> Response:
        return super().get(request)


class StartupView(_Probe):
    kind = "startup"

    @extend_schema(
        operation_id="healthStartup",
        tags=["health"],
        responses={200: HealthStatusSerializer, 503: HealthStatusSerializer},
    )
    def get(self, request: Request) -> Response:
        return super().get(request)
