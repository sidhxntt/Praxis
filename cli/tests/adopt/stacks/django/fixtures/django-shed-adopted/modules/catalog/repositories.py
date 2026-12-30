"""Data access for the tools: the only module that queries them."""

from django.db.models import Q, QuerySet

from .models import Tool


def every() -> QuerySet[Tool]:
    return Tool.objects.all()


def on_offer(tools: QuerySet[Tool], words: str | None) -> QuerySet[Tool]:
    tools = tools.filter(retired=False)
    if words:
        tools = tools.filter(Q(name__icontains=words) | Q(code__iexact=words))
    return tools


def is_lent(tool: Tool) -> bool:
    return tool.loans.filter(returned_on__isnull=True).exists()


def to_lend(tool_id: int) -> Tool | None:
    return Tool.objects.select_for_update().filter(pk=tool_id, retired=False).first()
