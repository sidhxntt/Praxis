"""Transport only: the token endpoints (djangorestframework-simplejwt) and the signed-in user."""

from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt import views as jwt

from . import services
from .serializers import MeSerializer


@extend_schema_view(post=extend_schema(operation_id="authToken", tags=["auth"]))
class TokenView(jwt.TokenObtainPairView):
    """Exchanges a username and password for an access token (15 minutes) and a refresh token (7 days)."""


@extend_schema_view(post=extend_schema(operation_id="authTokenRefresh", tags=["auth"]))
class TokenRefreshView(jwt.TokenRefreshView):
    """Exchanges a refresh token for a new pair; the old refresh token is revoked (single use)."""


@extend_schema_view(post=extend_schema(operation_id="authTokenRevoke", tags=["auth"]))
class TokenRevokeView(jwt.TokenBlacklistView):
    """Revokes a refresh token (sign-out)."""


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id="me", tags=["auth"], responses={200: MeSerializer})
    def get(self, request: Request) -> Response:
        return Response(MeSerializer(services.describe(request.user)).data)
