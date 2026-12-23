"""The composition root of the web process (gunicorn with uvicorn workers, config/gunicorn.py).

The order is the contract:

    settings (typed config) -> platform adapters (config/runtime.py) -> the ASGI app
    -> lifespan startup: start adapters in order, then mark started
    -> on SIGTERM/SIGINT: mark not ready (readiness answers 503 from the signal on), stop
       accepting, drain in-flight requests (graceful timeout), stop workers, stop adapters in
       reverse, exit 0

Capabilities insert code at the @praxis: anchors. Migrations are never applied here: they run
as their own one-shot command (python manage.py migrate).
"""

import asyncio
import logging
import os
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from django.core.asgi import get_asgi_application

# @praxis:imports

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
# Code that needs the settings before the app is built (instrumentation) runs here.
# @praxis:config
django_application = get_asgi_application()

from config.runtime import configure  # noqa: E402  (needs the settings loaded above)
from core.platform.lifecycle import not_ready_on_shutdown_signals  # noqa: E402

log = logging.getLogger("praxis.lifecycle")
platform = configure()

Scope = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[MutableMapping[str, Any]]]
Send = Callable[[MutableMapping[str, Any]], Awaitable[None]]
ASGIApp = Callable[..., Awaitable[None]]

routes: ASGIApp = django_application


async def startup() -> None:
    # The server's signal handlers are in place by now; readiness turns 503 as soon as one fires.
    not_ready_on_shutdown_signals(platform.state, asyncio.get_running_loop())
    await asyncio.to_thread(platform.lifecycle.start)
    # @praxis:startup
    platform.state.started = True
    log.info("started")


async def shutdown() -> None:
    platform.state.shutting_down = True
    # Workers and schedulers stop here, after the last request has drained.
    # @praxis:shutdown
    await asyncio.to_thread(platform.lifecycle.stop)
    log.info("stopped")


async def lifespan(receive: Receive, send: Send) -> None:
    while True:
        message = await receive()
        if message["type"] == "lifespan.startup":
            try:
                await startup()
            except Exception as error:
                log.exception("startup failed")
                await send({"type": "lifespan.startup.failed", "message": str(error)})
                return
            await send({"type": "lifespan.startup.complete"})
        elif message["type"] == "lifespan.shutdown":
            await shutdown()
            await send({"type": "lifespan.shutdown.complete"})
            return


async def application(scope: Scope, receive: Receive, send: Send) -> None:
    if scope["type"] == "lifespan":
        await lifespan(receive, send)
        return
    await routes(scope, receive, send)
