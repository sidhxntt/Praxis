"""The members' routes, full paths under /api (config/urls.py includes this)."""

from django.urls import path

from . import views

urlpatterns = [
    # @praxis:routes
    path("api/signup/", views.SignupView.as_view(), name="signup"),
    path("api/login/", views.LoginView.as_view(), name="login"),
    path("api/me/", views.MeView.as_view(), name="me"),
]
