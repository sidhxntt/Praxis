from typing import Any  # noqa: F401  (praxiflow add endpoint writes serializers with it)

from rest_framework import serializers

from .models import Tool
from .pricing import deposit_cents


class ToolSerializer(serializers.ModelSerializer[Tool]):
    deposit_cents = serializers.SerializerMethodField()

    class Meta:
        model = Tool
        fields = ["id", "code", "name", "kind", "day_cents", "deposit_cents", "retired", "created"]
        read_only_fields = ["retired"]

    def get_deposit_cents(self, tool: Tool) -> int:
        return deposit_cents(tool.day_cents, tool.kind)


# @praxis:schemas
