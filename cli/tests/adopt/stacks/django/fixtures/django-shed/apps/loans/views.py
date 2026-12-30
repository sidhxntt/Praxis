from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .models import Loan
from .serializers import BorrowSerializer, LoanSerializer, ReturnSerializer


class LoansView(ListAPIView):
    serializer_class = LoanSerializer

    def get_queryset(self):
        return Loan.objects.filter(member=self.request.user).select_related("tool")

    def post(self, request):
        body = BorrowSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        loan = services.borrow(request.user, data["tool"], data["starts_on"], data["days"])
        return Response(LoanSerializer(loan).data, status=status.HTTP_201_CREATED)


class LoanView(APIView):
    def get(self, request, pk):
        loan = get_object_or_404(Loan, pk=pk, member=request.user)
        return Response(LoanSerializer(loan).data)


class ReturnView(APIView):
    def post(self, request, pk):
        loan = get_object_or_404(Loan, pk=pk, member=request.user)
        body = ReturnSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return Response(LoanSerializer(services.bring_back(loan, body.validated_data["today"])).data)


@api_view(["GET"])
def summary(request):
    return Response(services.summary(request.user))
