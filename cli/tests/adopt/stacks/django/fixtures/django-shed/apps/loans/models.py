from django.conf import settings
from django.db import models

from apps.catalog.models import Tool
from apps.common.models import Stamped


class Loan(Stamped):
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
    tool = models.ForeignKey(Tool, on_delete=models.PROTECT, related_name="loans")
    starts_on = models.DateField()
    due_on = models.DateField()
    returned_on = models.DateField(null=True, blank=True)
    price_cents = models.PositiveIntegerField()
    late_cents = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-id"]
        indexes = [models.Index(fields=["member", "returned_on"])]
        constraints = [
            models.UniqueConstraint(
                fields=["tool"], condition=models.Q(returned_on__isnull=True), name="one_open_loan_per_tool"
            ),
        ]
