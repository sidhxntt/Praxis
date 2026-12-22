"""The lifecycle registry: adapters start in registration order and stop in reverse.

The composition root (config/runtime.py) registers every adapter once per process. The ASGI
lifespan (config/asgi.py), the WSGI entry point and Celery's worker signals call ``start`` and
``stop``. ``stop`` is memoised, so a second signal never runs it twice, and every adapter's
``stop`` has its own time limit, so one stuck client cannot hold the process.
"""

import logging
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass, field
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


def run_with_timeout(work: Callable[[], None], timeout_seconds: float, what: str) -> None:
    """Runs ``work`` on a daemon thread and raises TimeoutError when it takes longer."""
    executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="praxis")
    future = executor.submit(work)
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
