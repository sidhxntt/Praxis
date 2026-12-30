"""Borrowing a tool and bringing it back."""

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q, Sum
from rest_framework.exceptions import ValidationError

from apps.catalog.models import Tool
from apps.catalog.pricing import rental_cents

from .models import Loan

MOST_AT_HOME = 3
LONGEST_DAYS = 28


@transaction.atomic
def borrow(member, tool_id, starts_on, days):
    if days > LONGEST_DAYS:
        raise ValidationError({"days": [f"A loan takes {LONGEST_DAYS} days at most."]})
    tool = Tool.objects.select_for_update().filter(pk=tool_id, retired=False).first()
    if tool is None:
        raise ValidationError({"tool": ["There is no such tool."]})
    open_loans = Loan.objects.filter(returned_on__isnull=True)
    if open_loans.filter(tool=tool).exists():
        raise ValidationError({"tool": ["Someone has it at home."]})
    if open_loans.filter(member=member).count() >= MOST_AT_HOME:
        raise ValidationError({"detail": "Bring a tool back first."})
    return Loan.objects.create(
        member=member,
        tool=tool,
        starts_on=starts_on,
        due_on=starts_on + timedelta(days=days),
        price_cents=rental_cents(tool.day_cents, days),
    )


def bring_back(loan, today):
    if loan.returned_on is not None:
        raise ValidationError({"detail": "This tool is back already."})
    late = (today - loan.due_on).days
    loan.returned_on = today
    if late > 0:
        loan.late_cents = late * settings.LATE_FEE_CENTS
    loan.save(update_fields=["returned_on", "late_cents", "changed"])
    return loan


def summary(member):
    return Loan.objects.filter(member=member).aggregate(
        loans=Count("id"), at_home=Count("id", filter=Q(returned_on__isnull=True)), cents=Sum("price_cents", default=0)
    )
