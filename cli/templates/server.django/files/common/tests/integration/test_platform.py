"""The platform adapters against a real PostgreSQL (DATABASE_URL): database, idempotency, locks."""

import threading
import time

import pytest
from django.db import connection, connections

from core.platform.database import check_database
from core.platform.idempotency import IdempotencyStore, StoredResponse
from core.platform.locks import LockTimeoutError, lock, try_lock

pytestmark = [pytest.mark.integration, pytest.mark.django_db(transaction=True)]


@pytest.fixture(autouse=True)
def no_keys(transactional_db: None) -> None:
    """The table is no model's, so pytest-django never empties it: --reuse-db would find the last run's keys."""
    with connection.cursor() as cursor:
        cursor.execute("DELETE FROM idempotency_keys")


def test_database_answers_and_has_a_statement_timeout() -> None:
    check_database()
    with connection.cursor() as cursor:
        cursor.execute("SHOW statement_timeout")
        row = cursor.fetchone()
    assert row is not None and row[0] != "0"


def test_idempotency_claim_replay_mismatch_and_release() -> None:
    store = IdempotencyStore()
    assert store.begin("anonymous", "k1", "f1", 60, 30).kind == "started"
    assert store.begin("anonymous", "k1", "f1", 60, 30).kind == "in_progress"
    assert store.begin("anonymous", "k1", "f2", 60, 30).kind == "mismatch"
    store.complete("anonymous", "k1", "f1", StoredResponse(201, b'{"id":1}', "application/json"))
    replay = store.begin("anonymous", "k1", "f1", 60, 30)
    assert replay.kind == "replay"
    assert replay.response == StoredResponse(201, b'{"id":1}', "application/json")
    assert store.begin("someone-else", "k1", "f2", 60, 30).kind == "started"
    store.release("someone-else", "k1", "f2")
    assert store.begin("someone-else", "k1", "f2", 60, 30).kind == "started"


def test_expired_keys_are_taken_over_and_purged() -> None:
    store = IdempotencyStore()
    assert store.begin("anonymous", "old", "f1", 60, 30).kind == "started"
    with connection.cursor() as cursor:
        cursor.execute("UPDATE idempotency_keys SET expires_at = now() - interval '1 second' WHERE key = 'old'")
    assert store.begin("anonymous", "old", "f2", 60, 30).kind == "started"
    with connection.cursor() as cursor:
        cursor.execute("UPDATE idempotency_keys SET expires_at = now() - interval '1 second' WHERE key = 'old'")
    assert store.purge_expired() == 1


def test_try_lock_is_exclusive_across_connections() -> None:
    held = threading.Event()
    release = threading.Event()
    seen: list[bool] = []

    def holder() -> None:
        try:
            with try_lock("tests:exclusive") as acquired:
                seen.append(acquired)
                held.set()
                # Held until the test says so: a slow machine never lets it go early.
                release.wait(120)
        finally:
            connections.close_all()

    thread = threading.Thread(target=holder)
    thread.start()
    try:
        assert held.wait(60)
        with try_lock("tests:exclusive") as acquired:
            assert acquired is False
        # lock() waits for the holder, then gives up: not at once, and with LockTimeoutError.
        started = time.monotonic()
        with pytest.raises(LockTimeoutError), lock("tests:exclusive", wait_ms=500):
            pass
        assert time.monotonic() - started >= 0.45
    finally:
        release.set()
        thread.join(60)
    assert seen == [True]
    with try_lock("tests:exclusive") as acquired:
        assert acquired is True


def test_lock_waits_for_the_holder_to_finish() -> None:
    held = threading.Event()
    waiting = threading.Event()
    releasing: list[float] = []

    def holder() -> None:
        try:
            with try_lock("tests:handover") as acquired:
                assert acquired
                held.set()
                waiting.wait(60)
                time.sleep(0.3)  # lets the waiter reach pg_advisory_xact_lock
                releasing.append(time.monotonic())
        finally:
            connections.close_all()

    thread = threading.Thread(target=holder)
    thread.start()
    try:
        assert held.wait(60)
        waiting.set()
        # The wait is far longer than the hold (and within the 5 s statement timeout), so a loaded
        # machine still gets the lock in time.
        with lock("tests:handover", wait_ms=4_000):
            acquired_at = time.monotonic()
    finally:
        waiting.set()
        thread.join(60)
    # The lock is only ever granted after the holder let it go.
    assert releasing and acquired_at > releasing[0]


def test_idempotency_middleware_with_the_real_store() -> None:
    from django.test import Client, override_settings

    from tests.test_http import EchoView

    EchoView.calls = 0
    client = Client()
    body = {"email": "someone@example.com"}
    with override_settings(ROOT_URLCONF="praxis_test_urls"):
        first = client.post("/api/v1/_test/echo", body, content_type="application/json", HTTP_IDEMPOTENCY_KEY="e2e")
        again = client.post("/api/v1/_test/echo", body, content_type="application/json", HTTP_IDEMPOTENCY_KEY="e2e")
        other = client.post(
            "/api/v1/_test/echo",
            {"email": "x@example.com"},
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY="e2e",
        )
    assert (first.status_code, again.status_code, other.status_code) == (201, 201, 409)
    assert again["Idempotent-Replayed"] == "true"
    assert again.content == first.content
    assert EchoView.calls == 1
