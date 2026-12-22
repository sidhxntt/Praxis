"""The composition root's wiring: which platform adapters this process runs, in start order.

ASGI (config/asgi.py), WSGI (config/wsgi.py) and the Celery worker call ``configure`` once and
then start the lifecycle; adapters stop in reverse order. Capabilities register their adapters
and readiness checks at the platform anchor. Nothing here connects at import time.
"""

from django.conf import settings

from core.platform.database import Database, check_database
from core.platform.idempotency import IdempotencyPurger, IdempotencyStore
from core.platform.lifecycle import Runtime, runtime

# @praxis:imports


def configure(target: Runtime = runtime) -> Runtime:
    """Registers every adapter and readiness check on the process's runtime, once."""
    if target.lifecycle.components:
        return target
    config = settings.APP_CONFIG
    target.lifecycle.task_timeout_seconds = config.shutdown_task_timeout_ms / 1000
    target.check_timeout_seconds = config.health_check_timeout_ms / 1000
    target.lifecycle.register(Database())
    target.add_check("database", check_database)
    target.lifecycle.register(IdempotencyPurger(IdempotencyStore()))
    # @praxis:platform
    return target
