from rest_framework import serializers

from .models import Loan


class LoanSerializer(serializers.ModelSerializer):
    tool = serializers.CharField(source="tool.name")

    class Meta:
        model = Loan
        fields = ["id", "tool", "starts_on", "due_on", "returned_on", "price_cents", "late_cents"]


class BorrowSerializer(serializers.Serializer):
    tool = serializers.IntegerField()
    starts_on = serializers.DateField()
    days = serializers.IntegerField(min_value=1)


class ReturnSerializer(serializers.Serializer):
    today = serializers.DateField()
