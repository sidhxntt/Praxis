"""The Celery app: the composition root of the worker and scheduler processes (background-jobs).

`celery -A config worker` runs the tasks the feature modules define in their tasks.py
(autodiscovered from INSTALLED_APPS); `celery -A config beat` sends the scheduled ones. The
broker is Redis (REDIS_URL). The worker starts the platform adapters when it is ready and stops
them, in reverse, when it shuts down.
"""

import os
import sys
from typing import Any

from celery import Celery
from celery.signals import worker_ready, worker_shutdown

# @praxis:imports

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
app = Celery("{{projectName}}")
app.config_from_object("django.conf:settings", namespace="CELERY")
# On macOS, billiard starts prefork children with "spawn", and Celery's prefork pool then fails
# every task ("not enough values to unpack"). A worker run on a Mac host uses threads; Linux
# containers and servers keep the default prefork pool.
if sys.platform == "darwin":
    app.conf.worker_pool = "threads"
app.autodiscover_tasks()


@worker_ready.connect  # type: ignore[misc]
def start_platform(**_: Any) -> None:
    from config.runtime import configure

    platform = configure()
    # @praxis:platform
    platform.lifecycle.start()
    platform.state.started = True


@worker_shutdown.connect  # type: ignore[misc]
def stop_platform(**_: Any) -> None:
    from core.platform.lifecycle import runtime

    runtime.state.shutting_down = True
    runtime.lifecycle.stop()
