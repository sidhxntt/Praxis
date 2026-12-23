"""The http layer's own routes: the health probes, described for the OpenAPI document."""

from django.urls import path

from .health import LiveView, ReadyView, StartupView

urlpatterns = [
    path("api/v1/health/live", LiveView.as_view(), name="health-live"),
    path("api/v1/health/ready", ReadyView.as_view(), name="health-ready"),
    path("api/v1/health/startup", StartupView.as_view(), name="health-startup"),
]
