from django.db.models import Q
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .models import Tool
from .permissions import StaffWrites
from .serializers import ToolSerializer


class ToolViewSet(viewsets.ModelViewSet):
    queryset = Tool.objects.all()
    serializer_class = ToolSerializer
    permission_classes = [StaffWrites]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["kind"]

    def get_queryset(self):
        tools = super().get_queryset()
        if self.action == "list":
            tools = tools.filter(retired=False)
            words = self.request.query_params.get("q")
            if words:
                tools = tools.filter(Q(name__icontains=words) | Q(code__iexact=words))
        return tools

    @action(detail=True, methods=["post"])
    def retire(self, request, pk=None):
        tool = self.get_object()
        if tool.loans.filter(returned_on__isnull=True).exists():
            raise ValidationError({"detail": "Someone has this tool at home."})
        tool.retired = True
        tool.save(update_fields=["retired", "changed"])
        return Response(self.get_serializer(tool).data)
