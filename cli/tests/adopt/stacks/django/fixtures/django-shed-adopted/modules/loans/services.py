"""Borrowing a tool and bringing it back. Views call these; these call the repository."""

from datetime import date, timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import QuerySet
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from modules.catalog.api import rental_cents, tool_to_lend

from . import repositories
from .models import Loan

MOST_AT_HOME = 3
LONGEST_DAYS = 28


def loans_of(member: Any) -> QuerySet[Loan]:
    return repositories.of(member)


def loan_of(member: Any, pk: int) -> Loan:
    return get_object_or_404(repositories.every(), pk=pk, member=member)


@transaction.atomic
def borrow(member: Any, tool_id: int, starts_on: date, days: int) -> Loan:
    if days > LONGEST_DAYS:
        raise ValidationError({"days": [f"A loan takes {LONGEST_DAYS} days at most."]})
    tool = tool_to_lend(tool_id)
    if tool is None:
        raise ValidationError({"tool": ["There is no such tool."]})
    if repositories.is_at_home(tool):
        raise ValidationError({"tool": ["Someone has it at home."]})
    if repositories.count_at_home(member) >= MOST_AT_HOME:
        raise ValidationError({"detail": "Bring a tool back first."})
    return repositories.create(
        member=member,
        tool=tool,
        starts_on=starts_on,
        due_on=starts_on + timedelta(days=days),
        price_cents=rental_cents(tool.day_cents, days),
    )


def bring_back(loan: Loan, today: date) -> Loan:
    if loan.returned_on is not None:
        raise ValidationError({"detail": "This tool is back already."})
    late = (today - loan.due_on).days
    loan.returned_on = today
    if late > 0:
        loan.late_cents = late * settings.LATE_FEE_CENTS
    loan.save(update_fields=["returned_on", "late_cents", "changed"])
    return loan


def summary(member: Any) -> dict[str, Any]:
    return repositories.summary(member)


# @praxis:service
