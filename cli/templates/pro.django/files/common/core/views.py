import logging
from collections.abc import Callable

from django.core.cache import caches
from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

health_log = logging.getLogger("praxis.health")


def _database() -> None:
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        cursor.fetchone()


def _cache() -> None:
    caches["default"].get("praxis:readiness")


READINESS_CHECKS: tuple[tuple[str, Callable[[], None]], ...] = (
    ("database", _database),
    ("cache", _cache),
)


class LiveView(APIView):
    permission_classes = [AllowAny]
    authentication_classes: list[type] = []
    throttle_classes: list[type] = []

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})


class ReadyView(LiveView):
    def get(self, request: Request) -> Response:
        for name, check in READINESS_CHECKS:
            try:
                check()
            except Exception:  # A failed dependency is "not ready", never a server error.
                health_log.warning(
                    "readiness check failed",
                    exc_info=True,
                    extra={"structured_fields": {"check": name}},
                )
                return Response({"status": "unavailable"}, status=503)
        return Response({"status": "ready"})


class StartupView(ReadyView):
    pass
