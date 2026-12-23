from collections.abc import Iterator

import pytest

from core.platform.lifecycle import runtime


@pytest.fixture(autouse=True)
def started_runtime() -> Iterator[None]:
    """Tests see a started process with no readiness checks unless they add their own."""
    state, checks = runtime.state, list(runtime.checks)
    runtime.state.started, runtime.state.shutting_down = True, False
    runtime.checks.clear()
    yield
    runtime.checks[:] = checks
    runtime.state.started, runtime.state.shutting_down = state.started, state.shutting_down
