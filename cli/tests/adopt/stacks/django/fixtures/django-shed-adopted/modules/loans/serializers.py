from typing import Any

from rest_framework import serializers

from .models import Loan


class LoanSerializer(serializers.ModelSerializer[Loan]):
    tool = serializers.CharField(source="tool.name")

    class Meta:
        model = Loan
        fields = ["id", "tool", "starts_on", "due_on", "returned_on", "price_cents", "late_cents"]


class BorrowSerializer(serializers.Serializer[Any]):
    tool = serializers.IntegerField()
    starts_on = serializers.DateField()
    days = serializers.IntegerField(min_value=1)


class ReturnSerializer(serializers.Serializer[Any]):
    today = serializers.DateField()


class SummarySerializer(serializers.Serializer[Any]):
    """A member's loans, counted."""

    loans = serializers.IntegerField()
    at_home = serializers.IntegerField()
    cents = serializers.IntegerField()


# @praxis:schemas
