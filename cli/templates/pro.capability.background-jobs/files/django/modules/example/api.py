"""What other modules may use from example: queueing its task."""

from .tasks import example_task


def queue_example(resource_id: str) -> str:
    """Queues example.process for a resource; returns the task id."""
    return str(example_task.delay(resource_id).id)
