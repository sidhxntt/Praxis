from django.core.validators import MinValueValidator
from django.db import models

from core.platform.stamped import Stamped

from .codes import new_code


class Tool(Stamped):
    class Kind(models.TextChoices):
        HAND = "hand", "Hand tool"
        POWER = "power", "Power tool"
        GARDEN = "garden", "Garden tool"

    code = models.CharField(max_length=12, unique=True, default=new_code, editable=False)
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.HAND)
    day_cents = models.PositiveIntegerField(validators=[MinValueValidator(50)])
    retired = models.BooleanField(default=False)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.CheckConstraint(condition=models.Q(day_cents__gte=50), name="tool_costs_something"),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"
