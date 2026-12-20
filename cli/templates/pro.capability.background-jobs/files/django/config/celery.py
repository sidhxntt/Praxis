import os
import sys

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
app = Celery("{{projectName}}")
app.config_from_object("django.conf:settings", namespace="CELERY")
# On macOS, billiard starts prefork children with "spawn", and Celery's prefork pool then fails
# every task ("not enough values to unpack"). A worker run on a Mac host uses threads; Linux
# containers and servers keep the default prefork pool.
if sys.platform == "darwin":
    app.conf.worker_pool = "threads"
app.autodiscover_tasks()
