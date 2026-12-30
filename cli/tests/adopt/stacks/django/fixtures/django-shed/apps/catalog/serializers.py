from rest_framework import serializers

from .models import Tool
from .pricing import deposit_cents


class ToolSerializer(serializers.ModelSerializer):
    deposit_cents = serializers.SerializerMethodField()

    class Meta:
        model = Tool
        fields = ["id", "code", "name", "kind", "day_cents", "deposit_cents", "retired", "created"]
        read_only_fields = ["retired"]

    def get_deposit_cents(self, tool) -> int:
        return deposit_cents(tool.day_cents, tool.kind)
