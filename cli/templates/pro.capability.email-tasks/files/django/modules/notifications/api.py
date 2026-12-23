"""What other modules may use from notifications: queueing an email."""

from .tasks import send_email_task


def queue_email(subject: str, body: str, recipient: str) -> str:
    """Queues the email for the worker; returns the task id. The API never talks SMTP itself."""
    return str(send_email_task.delay(subject, body, recipient).id)
