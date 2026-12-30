"""Data access for loans: the only module that queries them."""

from typing import Any

from django.db.models import Count, Q, QuerySet, Sum

from .models import Loan


def of(member: Any) -> QuerySet[Loan]:
    return Loan.objects.filter(member=member).select_related("tool")


def every() -> QuerySet[Loan]:
    return Loan.objects.all()


def is_at_home(tool: Any) -> bool:
    return Loan.objects.filter(returned_on__isnull=True).filter(tool=tool).exists()


def count_at_home(member: Any) -> int:
    return Loan.objects.filter(returned_on__isnull=True).filter(member=member).count()


def create(**data: Any) -> Loan:
    return Loan.objects.create(**data)


def summary(member: Any) -> dict[str, Any]:
    return Loan.objects.filter(member=member).aggregate(
        loans=Count("id"), at_home=Count("id", filter=Q(returned_on__isnull=True)), cents=Sum("price_cents", default=0)
    )
