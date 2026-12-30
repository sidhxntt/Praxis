"""Transport only: parse and validate with the serializers, call the service, map the result."""

from typing import Any

from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView  # noqa: F401  (praxiflow add endpoint writes views with it)

from . import serializers, services
from .permissions import StaffWrites


@extend_schema(tags=["tools"])
class ToolViewSet(viewsets.ModelViewSet):
    queryset = services.tools()
    serializer_class = serializers.ToolSerializer
    permission_classes = [StaffWrites]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["kind"]

    def get_queryset(self) -> Any:
        tools = super().get_queryset()
        if self.action == "list":
            tools = services.tools_on_offer(tools, self.request.query_params)
        return tools

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def retire(self, request: Request, pk: str | None = None) -> Response:
        return Response(self.get_serializer(services.retire(self.get_object())).data)


# @praxis:endpoints
