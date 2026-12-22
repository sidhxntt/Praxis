"""Gunicorn's configuration (`gunicorn -c config/gunicorn.py config.asgi:application`).

The listen address and timeouts come from the same variables as on every Praxis stack:
PORT (or HTTP_ADDRESS), HTTP_REQUEST_TIMEOUT_MS, HTTP_KEEP_ALIVE_TIMEOUT_MS and
SHUTDOWN_DRAIN_TIMEOUT_MS, the time in-flight requests get after SIGTERM.
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core.config import read_integer, resolve_listen_address  # noqa: E402

_host, _port = resolve_listen_address(os.environ)
bind = f"{_host or '0.0.0.0'}:{_port}"  # noqa: S104  # nosec B104 -- a container listens on every interface
worker_class = "uvicorn_worker.UvicornWorker"
workers = read_integer(os.environ, "WEB_CONCURRENCY", 2, 1, 64)
timeout = max(1, read_integer(os.environ, "HTTP_REQUEST_TIMEOUT_MS", 30_000, 1) // 1000)
keepalive = max(1, read_integer(os.environ, "HTTP_KEEP_ALIVE_TIMEOUT_MS", 5_000, 1) // 1000)
graceful_timeout = max(1, read_integer(os.environ, "SHUTDOWN_DRAIN_TIMEOUT_MS", 10_000, 1) // 1000)
# The access log is the application's own JSON line (core.http.middleware.AccessLogMiddleware).
accesslog = None
errorlog = "-"
