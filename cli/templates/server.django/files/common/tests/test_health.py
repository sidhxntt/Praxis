import signal
from concurrent.futures import ThreadPoolExecutor
from types import FrameType

import pytest
from django.test import Client

from core.platform.lifecycle import not_ready_on_shutdown_signals, run_with_timeout, runtime


def failing() -> None:
    raise RuntimeError("down")


def test_live_is_ok_with_the_exact_body(client: Client) -> None:
    response = client.get("/api/v1/health/live")
    assert response.status_code == 200
    assert response.content == b'{"status":"ok"}'
    assert response["Content-Type"] == "application/json; charset=utf-8"
    assert response["Cache-Control"] == "no-store"


def test_ready_and_startup_once_started(client: Client) -> None:
    assert client.get("/api/v1/health/ready").content == b'{"status":"ready"}'
    assert client.get("/api/v1/health/startup").content == b'{"status":"ready"}'


def test_ready_is_unavailable_when_a_check_fails(client: Client) -> None:
    runtime.add_check("broken", failing)
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.content == b'{"status":"unavailable"}'
    assert client.get("/api/v1/health/live").status_code == 200


def test_not_ready_before_startup_or_while_shutting_down(client: Client) -> None:
    runtime.state.started = False
    assert client.get("/api/v1/health/ready").status_code == 503
    assert client.get("/api/v1/health/startup").status_code == 503
    runtime.state.started, runtime.state.shutting_down = True, True
    assert client.get("/api/v1/health/ready").status_code == 503


def test_ready_turns_unavailable_when_sigterm_arrives_before_the_server_drains(client: Client) -> None:
    received: list[int] = []

    def server_handler(number: int, frame: FrameType | None) -> None:
        # The web server's own handler (uvicorn's starts the drain); readiness has already turned.
        received.append(number)
        assert client.get("/api/v1/health/ready").status_code == 503

    original = signal.signal(signal.SIGTERM, server_handler)
    try:
        assert not_ready_on_shutdown_signals(runtime.state, signals=(signal.SIGTERM,))
        # Installing twice does not wrap twice.
        assert not_ready_on_shutdown_signals(runtime.state, signals=(signal.SIGTERM,))
        assert client.get("/api/v1/health/ready").status_code == 200
        signal.raise_signal(signal.SIGTERM)
        assert received == [signal.SIGTERM]
        response = client.get("/api/v1/health/ready")
        assert (response.status_code, response.content) == (503, b'{"status":"unavailable"}')
        assert client.get("/api/v1/health/live").status_code == 200
    finally:
        signal.signal(signal.SIGTERM, original)


def test_adapters_stop_when_python_starts_no_more_threads(monkeypatch: pytest.MonkeyPatch) -> None:
    def submit(*_: object) -> None:
        raise RuntimeError("cannot schedule new futures after interpreter shutdown")

    monkeypatch.setattr(ThreadPoolExecutor, "submit", submit)
    stopped: list[bool] = []
    run_with_timeout(lambda: stopped.append(True), 1, "stopping")
    assert stopped == [True]


def test_paths_are_strict(client: Client) -> None:
    assert client.get("/api/v1/health/live/").status_code == 404
    assert client.get("/api/v1/health/LIVE").status_code == 404


def test_probes_skip_host_checks_and_rate_limits(client: Client) -> None:
    response = client.get("/api/v1/health/live", HTTP_HOST="pod-10-0-0-1.internal")
    assert response.status_code == 200
