from django.contrib.auth import authenticate
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .serializers import LoginSerializer, MemberSerializer, SignupSerializer


class SignupView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        body = SignupSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        user = User.objects.create_user(**body.validated_data)
        return Response(MemberSerializer(user).data, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        body = LoginSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        user = authenticate(request, username=body.validated_data["email"].lower(), password=body.validated_data["password"])
        if user is None:
            raise AuthenticationFailed("Wrong address or password.")
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "member": MemberSerializer(user).data})


class MeView(APIView):
    def get(self, request):
        return Response(MemberSerializer(request.user).data)
