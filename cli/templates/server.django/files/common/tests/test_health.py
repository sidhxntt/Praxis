from django.test import Client

from core.platform.lifecycle import runtime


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


def test_paths_are_strict(client: Client) -> None:
    assert client.get("/api/v1/health/live/").status_code == 404
    assert client.get("/api/v1/health/LIVE").status_code == 404


def test_probes_skip_host_checks_and_rate_limits(client: Client) -> None:
    response = client.get("/api/v1/health/live", HTTP_HOST="pod-10-0-0-1.internal")
    assert response.status_code == 200
