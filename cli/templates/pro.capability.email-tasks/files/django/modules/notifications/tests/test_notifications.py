from django.core import mail

from modules.notifications.tasks import send_email_task


def test_send_email_task_sends_one_message() -> None:
    assert send_email_task.run("Hello", "Body", "someone@example.com") == 1
    assert mail.outbox[-1].subject == "Hello"
    assert mail.outbox[-1].to == ["someone@example.com"]
