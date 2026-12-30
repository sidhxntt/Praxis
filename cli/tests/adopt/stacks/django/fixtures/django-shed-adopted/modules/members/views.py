"""Transport only: parse and validate with the serializers, call the service, map the result."""

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from . import serializers, services


class SignupView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="signUp",
        tags=["members"],
        request=serializers.SignupSerializer,
        responses={201: serializers.MemberSerializer},
    )
    def post(self, request: Request) -> Response:
        body = serializers.SignupSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        user = services.sign_up(body.validated_data)
        return Response(serializers.MemberSerializer(user).data, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="logIn",
        tags=["members"],
        request=serializers.LoginSerializer,
        responses={200: serializers.SessionSerializer},
    )
    def post(self, request: Request) -> Response:
        body = serializers.LoginSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        token, user = services.sign_in(request, body.validated_data["email"], body.validated_data["password"])
        return Response({"token": token.key, "member": serializers.MemberSerializer(user).data})


class MeView(APIView):
    @extend_schema(operation_id="getMe", tags=["members"], responses={200: serializers.MemberSerializer})
    def get(self, request: Request) -> Response:
        return Response(serializers.MemberSerializer(request.user).data)


# @praxis:endpoints
