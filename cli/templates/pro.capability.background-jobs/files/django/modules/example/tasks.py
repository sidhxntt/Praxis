"""Background tasks this feature owns. `praxiflow add job example <name>` adds one here."""

import logging

from celery import shared_task

log = logging.getLogger("praxis.jobs")

RETRY = {
    "autoretry_for": (Exception,),
    "retry_backoff": True,
    "retry_backoff_max": 300,
    "retry_jitter": True,
    "max_retries": 5,
    "acks_late": True,
}


@shared_task(name="example.process", **RETRY)  # type: ignore[misc]
def example_task(resource_id: str) -> dict[str, str]:
    """Idempotent example: replace with an upsert keyed by resource_id."""
    log.info("example processed", extra={"structured_fields": {"resource_id": resource_id}})
    return {"resource_id": resource_id, "status": "processed"}


# @praxis:jobs
