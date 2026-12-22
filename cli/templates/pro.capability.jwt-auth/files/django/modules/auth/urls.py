from django.urls import path

from .views import MeView, TokenRefreshView, TokenRevokeView, TokenView

urlpatterns = [
    path("api/v1/auth/token", TokenView.as_view(), name="auth-token"),
    path("api/v1/auth/token/refresh", TokenRefreshView.as_view(), name="auth-token-refresh"),
    path("api/v1/auth/token/revoke", TokenRevokeView.as_view(), name="auth-token-revoke"),
    path("api/v1/me", MeView.as_view(), name="me"),
]
