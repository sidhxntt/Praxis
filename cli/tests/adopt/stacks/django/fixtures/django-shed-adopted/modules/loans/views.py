"""Transport only: parse and validate with the serializers, call the service, map the result."""

from typing import Any

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.generics import ListAPIView
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from . import serializers, services


class LoansView(ListAPIView):
    serializer_class = serializers.LoanSerializer

    def get_queryset(self) -> Any:
        return services.loans_of(self.request.user)

    @extend_schema(
        operation_id="borrowTool",
        tags=["loans"],
        request=serializers.BorrowSerializer,
        responses={201: serializers.LoanSerializer},
    )
    def post(self, request: Request) -> Response:
        body = serializers.BorrowSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        loan = services.borrow(request.user, data["tool"], data["starts_on"], data["days"])
        return Response(serializers.LoanSerializer(loan).data, status=status.HTTP_201_CREATED)


class LoanView(APIView):
    @extend_schema(operation_id="getLoan", tags=["loans"], responses={200: serializers.LoanSerializer})
    def get(self, request: Request, pk: int) -> Response:
        return Response(serializers.LoanSerializer(services.loan_of(request.user, pk)).data)


class ReturnView(APIView):
    @extend_schema(
        operation_id="returnTool",
        tags=["loans"],
        request=serializers.ReturnSerializer,
        responses={200: serializers.LoanSerializer},
    )
    def post(self, request: Request, pk: int) -> Response:
        loan = services.loan_of(request.user, pk)
        body = serializers.ReturnSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return Response(serializers.LoanSerializer(services.bring_back(loan, body.validated_data["today"])).data)


@extend_schema(operation_id="getLoansSummary", tags=["loans"], responses={200: serializers.SummarySerializer})
@api_view(["GET"])
def summary(request: Request) -> Response:
    return Response(services.summary(request.user))


# @praxis:endpoints
