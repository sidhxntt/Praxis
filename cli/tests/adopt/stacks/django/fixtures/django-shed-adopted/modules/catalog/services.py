"""The rules of the catalog. Views call these; these call the repository."""

from typing import Any

from django.db.models import QuerySet
from rest_framework.exceptions import ValidationError

from . import repositories
from .models import Tool


def tools() -> QuerySet[Tool]:
    return repositories.every()


def tools_on_offer(tools: QuerySet[Tool], query: Any) -> QuerySet[Tool]:
    return repositories.on_offer(tools, query.get("q"))


def tool_to_lend(tool_id: int) -> Tool | None:
    return repositories.to_lend(tool_id)


def retire(tool: Tool) -> Tool:
    if repositories.is_lent(tool):
        raise ValidationError({"detail": "Someone has this tool at home."})
    tool.retired = True
    tool.save(update_fields=["retired", "changed"])
    return tool


# @praxis:service
