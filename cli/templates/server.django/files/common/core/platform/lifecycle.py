"""The lifecycle registry: adapters start in registration order and stop in reverse.

The composition root (config/runtime.py) registers every adapter once per process. The ASGI
lifespan (config/asgi.py), the WSGI entry point and Celery's worker signals call ``start`` and
``stop``. ``stop`` is memoised, so a second signal never runs it twice, and every adapter's
``stop`` has its own time limit, so one stuck client cannot hold the process.
"""

import asyncio
import functools
import logging
import signal
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass, field
from types import FrameType
from typing import Protocol, TypeVar

log = logging.getLogger("praxis.lifecycle")


class Component(Protocol):
    """An adapter to the outside world. ``start`` connects or checks it; ``stop`` releases it."""

    name: str

    def start(self) -> None: ...

    def stop(self) -> None: ...


C = TypeVar("C", bound=Component)


@dataclass(frozen=True)
class ReadinessCheck:
    """A dependency /api/v1/health/ready asks; ``check`` raises when it is not usable."""

    name: str
    check: Callable[[], None]


@dataclass
class RuntimeState:
    started: bool = False
    shutting_down: bool = False


#: The signals that begin a graceful shutdown (gunicorn sends SIGTERM to every worker).
SHUTDOWN_SIGNALS = (signal.SIGTERM, signal.SIGINT)


def not_ready_on_shutdown_signals(
    state: RuntimeState,
    loop: asyncio.AbstractEventLoop | None = None,
    signals: tuple[signal.Signals, ...] = SHUTDOWN_SIGNALS,
) -> bool:
    """Marks the process shutting down the moment a shutdown signal arrives, before it drains.

    The web server (uvicorn under gunicorn) installs its own signal handlers, which start the
    drain; this wraps them, so readiness answers 503 from the signal on rather than only once
    the last request has finished, and the server's handler still runs. Call it from the main
    thread once the server's handlers are in place (the ASGI lifespan startup); elsewhere it
    does nothing and returns False. The server restores its original handlers when it exits.
    """
    if threading.current_thread() is not threading.main_thread():
        return False
    for number in signals:
        previous = signal.getsignal(number)
        if getattr(previous, "praxis_not_ready", False):
            continue
        signal.signal(number, _not_ready_handler(state, loop, previous))
    return True


def _not_ready_handler(
    state: RuntimeState,
    loop: asyncio.AbstractEventLoop | None,
    previous: Callable[[int, FrameType | None], object] | int | None,
) -> Callable[[int, FrameType | None], None]:
    def handler(number: int, frame: FrameType | None) -> None:
        if not state.shutting_down:
            state.shutting_down = True
            # A signal handler must not write to a log stream itself (it may interrupt a write
            # in progress), so the line is written by the event loop or a thread.
            fields = {"reason": signal.Signals(number).name, "ready": "unavailable"}
            note = functools.partial(log.info, "shutdown started", extra={"structured_fields": fields})
            if loop is not None and not loop.is_closed():
                loop.call_soon_threadsafe(note)
            else:
                threading.Thread(target=note, daemon=True).start()
        if callable(previous):
            previous(number, frame)
        elif previous == signal.SIG_DFL:
            signal.signal(number, signal.SIG_DFL)
            signal.raise_signal(number)

    handler.praxis_not_ready = True  # type: ignore[attr-defined]
    return handler


def run_with_timeout(work: Callable[[], None], timeout_seconds: float, what: str) -> None:
    """Runs ``work`` on a daemon thread and raises TimeoutError when it takes longer."""
    executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="praxis")
    try:
        future = executor.submit(work)
    except RuntimeError:
        # An exiting interpreter (the atexit handler in config/wsgi.py) starts no more threads.
        work()
        return
    try:
        future.result(timeout=timeout_seconds)
    except FutureTimeout as error:
        raise TimeoutError(f"{what} did not finish within {timeout_seconds:g}s") from error
    finally:
        executor.shutdown(wait=False, cancel_futures=True)


class Lifecycle:
    def __init__(self, task_timeout_seconds: float = 5.0) -> None:
        self.task_timeout_seconds = task_timeout_seconds
        self._components: list[Component] = []
        self._started: list[Component] = []
        self._lock = threading.Lock()
        self._stopped = False

    def register(self, component: C) -> C:
        self._components.append(component)
        return component

    @property
    def components(self) -> tuple[Component, ...]:
        return tuple(self._components)

    def start(self) -> None:
        """Starts every adapter in order. On a failure the ones already started are stopped."""
        for component in self._components:
            if component in self._started:
                continue
            try:
                component.start()
            except Exception:
                log.exception("adapter failed to start", extra={"structured_fields": {"adapter": component.name}})
                self.stop()
                raise
            self._started.append(component)
            log.info("adapter started", extra={"structured_fields": {"adapter": component.name}})

    def stop(self) -> bool:
        """Stops the started adapters in reverse order, once. Returns True when all stopped cleanly."""
        with self._lock:
            if self._stopped:
                return True
            self._stopped = True
        clean = True
        for component in reversed(self._started):
            try:
                run_with_timeout(component.stop, self.task_timeout_seconds, f"stopping {component.name}")
                log.info("adapter stopped", extra={"structured_fields": {"adapter": component.name}})
            except Exception:
                clean = False
                log.exception("adapter failed to stop", extra={"structured_fields": {"adapter": component.name}})
        self._started.clear()
        return clean


@dataclass
class Runtime:
    """The process's lifecycle, its readiness checks and its state, filled by config/runtime.py."""

    lifecycle: Lifecycle = field(default_factory=Lifecycle)
    state: RuntimeState = field(default_factory=RuntimeState)
    checks: list[ReadinessCheck] = field(default_factory=list)
    check_timeout_seconds: float = 2.0

    def add_check(self, name: str, check: Callable[[], None]) -> None:
        self.checks.append(ReadinessCheck(name, check))


#: The one runtime of this process. The composition root registers adapters and checks on it;
#: the health views read its state.
runtime = Runtime()
