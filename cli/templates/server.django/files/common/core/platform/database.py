"""The PostgreSQL adapter: Django's DATABASES setting from the typed config, and its lifecycle.

Connections come from psycopg's pool (DATABASE_POOL_MAX), every statement has a time limit
(DATABASE_STATEMENT_TIMEOUT_MS) and connecting gives up after DATABASE_CONNECT_TIMEOUT_MS.
Migrations are applied by `python manage.py migrate` (the Compose migrate service, the
Kubernetes init container, CI), never when the web process starts.
"""

from typing import Any

from django.db import connections

from core.config import DatabaseConfig


def database_settings(config: DatabaseConfig) -> dict[str, Any]:
    connect_timeout = max(1, round(config.connect_timeout_ms / 1000))
    options: dict[str, Any] = {
        **config.options,
        "connect_timeout": connect_timeout,
        "options": f"-c statement_timeout={config.statement_timeout_ms}",
        # psycopg's pool replaces persistent connections; Django refuses CONN_MAX_AGE with it.
        "pool": {"min_size": 1, "max_size": config.pool_max, "timeout": connect_timeout},
    }
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": config.name,
        "USER": config.user,
        "PASSWORD": config.password,
        "HOST": config.host,
        "PORT": str(config.port),
        "OPTIONS": options,
    }


def check_database() -> None:
    """The readiness check: one round trip to PostgreSQL."""
    with connections["default"].cursor() as cursor:
        cursor.execute("SELECT 1")
        cursor.fetchone()


class Database:
    """Checks PostgreSQL at startup and closes the pool at shutdown."""

    name = "database"

    def start(self) -> None:
        check_database()

    def stop(self) -> None:
        connections.close_all()
        close_pool = getattr(connections["default"], "close_pool", None)
        if callable(close_pool):
            close_pool()
