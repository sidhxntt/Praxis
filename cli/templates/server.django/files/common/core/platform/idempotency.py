"""The idempotency store, backed by the idempotency_keys table (core/migrations/0001).

Claiming a key is one INSERT ... ON CONFLICT, so two concurrent requests with the same key
cannot both run: the second sees "in_progress" until the first completes, then replays its
response. Expired rows are taken over and purged.
"""

import logging
import threading
from dataclasses import dataclass
from typing import Literal

from django.db import connections

log = logging.getLogger("praxis.idempotency")


@dataclass(frozen=True)
class StoredResponse:
    status: int
    body: bytes
    content_type: str | None


@dataclass(frozen=True)
class Begin:
    kind: Literal["started", "replay", "mismatch", "in_progress"]
    response: StoredResponse | None = None


CLAIM = """
INSERT INTO idempotency_keys (scope, key, fingerprint, status, created_at, locked_until, expires_at)
VALUES (%s, %s, %s, 'in_progress', now(), now() + %s * interval '1 second', now() + %s * interval '1 second')
ON CONFLICT (scope, key) DO UPDATE SET
    fingerprint = EXCLUDED.fingerprint,
    status = 'in_progress',
    response_status = NULL,
    response_body = NULL,
    response_content_type = NULL,
    created_at = EXCLUDED.created_at,
    locked_until = EXCLUDED.locked_until,
    expires_at = EXCLUDED.expires_at
WHERE idempotency_keys.expires_at <= now()
   OR (idempotency_keys.status = 'in_progress'
       AND idempotency_keys.locked_until <= now()
       AND idempotency_keys.fingerprint = EXCLUDED.fingerprint)
RETURNING 1
"""

READ = """
SELECT fingerprint, status, response_status, response_body, response_content_type
FROM idempotency_keys
WHERE scope = %s AND key = %s AND expires_at > now()
"""


class IdempotencyStore:
    def __init__(self, using: str = "default") -> None:
        self.using = using

    def begin(self, scope: str, key: str, fingerprint: str, ttl_seconds: int, lock_seconds: int) -> Begin:
        """Claims the key for this request, or reports what an earlier request with the same key did."""
        # Retried when a conflicting row disappears between the two statements (it expired and was purged).
        for _ in range(3):
            with connections[self.using].cursor() as cursor:
                cursor.execute(CLAIM, [scope, key, fingerprint, lock_seconds, ttl_seconds])
                if cursor.fetchone() is not None:
                    return Begin("started")
                cursor.execute(READ, [scope, key])
                row = cursor.fetchone()
            if row is None:
                continue
            stored_fingerprint, status, response_status, response_body, content_type = row
            if stored_fingerprint != fingerprint:
                return Begin("mismatch")
            if status != "completed" or response_status is None:
                return Begin("in_progress")
            return Begin("replay", StoredResponse(int(response_status), bytes(response_body or b""), content_type))
        return Begin("in_progress")

    def complete(self, scope: str, key: str, fingerprint: str, response: StoredResponse) -> None:
        with connections[self.using].cursor() as cursor:
            cursor.execute(
                "UPDATE idempotency_keys SET status = 'completed', response_status = %s, response_body = %s, "
                "response_content_type = %s, locked_until = NULL "
                "WHERE scope = %s AND key = %s AND fingerprint = %s AND status = 'in_progress'",
                [response.status, response.body, response.content_type, scope, key, fingerprint],
            )

    def release(self, scope: str, key: str, fingerprint: str) -> None:
        """Frees a started key without a response (the request failed with a 5xx), so a retry runs again."""
        with connections[self.using].cursor() as cursor:
            cursor.execute(
                "DELETE FROM idempotency_keys WHERE scope = %s AND key = %s AND fingerprint = %s "
                "AND status = 'in_progress'",
                [scope, key, fingerprint],
            )

    def purge_expired(self) -> int:
        with connections[self.using].cursor() as cursor:
            cursor.execute("DELETE FROM idempotency_keys WHERE expires_at <= now()")
            return int(cursor.rowcount)


class IdempotencyPurger:
    """Deletes expired idempotency records every ``interval_seconds`` while the process runs."""

    name = "idempotency-purger"

    def __init__(self, store: IdempotencyStore, interval_seconds: float = 900.0) -> None:
        self.store = store
        self.interval_seconds = interval_seconds
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="idempotency-purger", daemon=True)
        self._thread.start()

    def _run(self) -> None:
        while not self._stop.wait(self.interval_seconds):
            try:
                count = self.store.purge_expired()
                if count:
                    log.info("expired idempotency keys deleted", extra={"structured_fields": {"count": count}})
            except Exception:
                log.warning("could not delete expired idempotency keys", exc_info=True)
            finally:
                connections.close_all()

    def stop(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=2)
