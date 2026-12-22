"""PostgreSQL advisory locks for jobs and critical sections.

A lock is taken with pg_(try_)advisory_xact_lock inside a transaction and released when that
transaction ends, so a crashed holder never leaves it behind. Names are hashed to the 64-bit
lock key with hashtextextended, so pick distinctive names ("jobs:send-digest").

    with try_lock("jobs:send-digest") as acquired:
        if acquired:
            ...  # only one process runs this at a time

    with lock("orders:renumber", wait_ms=2_000):
        ...  # waits up to 2 s for the holder, then raises LockTimeoutError
"""

from collections.abc import Iterator
from contextlib import contextmanager

from django.db import OperationalError, connections, transaction

DEFAULT_WAIT_MS = 5_000


class LockTimeoutError(Exception):
    def __init__(self, name: str, wait_ms: int) -> None:
        super().__init__(f'could not acquire lock "{name}" within {wait_ms} ms')
        self.lock_name = name


@contextmanager
def try_lock(name: str, using: str = "default") -> Iterator[bool]:
    """Holds the named lock for the block when no other process holds it; yields whether it did."""
    with transaction.atomic(using=using), connections[using].cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_xact_lock(hashtextextended(%s, 0))", [name])
        row = cursor.fetchone()
        yield bool(row and row[0])


@contextmanager
def lock(name: str, wait_ms: int = DEFAULT_WAIT_MS, using: str = "default") -> Iterator[None]:
    """Waits up to ``wait_ms`` for the named lock and holds it for the block."""
    try:
        with transaction.atomic(using=using), connections[using].cursor() as cursor:
            # lock_timeout bounds the wait; set_config(..., true) scopes it to this transaction.
            cursor.execute("SELECT set_config('lock_timeout', %s, true)", [f"{wait_ms}ms"])
            cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", [name])
            yield
    except OperationalError as error:
        if getattr(getattr(error, "__cause__", None), "sqlstate", None) == "55P03" or "lock timeout" in str(error):
            raise LockTimeoutError(name, wait_ms) from error
        raise
