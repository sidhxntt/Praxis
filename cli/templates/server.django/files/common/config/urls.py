"""The root URL configuration: the one place feature modules are mounted (spec 5.3).

Every API route is under /api/v1 with no trailing slash. Each feature module's urls.py declares
its full paths (api/v1/orders, api/v1/orders/<id>); the resource generator imports it at the
imports anchor and adds its urlpatterns at the routes anchor.
"""

from django.urls import path

from core.http.health import LiveView, ReadyView, StartupView

# @praxis:imports

# Django-level errors (outside DRF views) answer with the same error envelope.
handler400 = "core.http.errors.bad_request"
handler403 = "core.http.errors.permission_denied"
handler404 = "core.http.errors.not_found"
handler500 = "core.http.errors.server_error"

urlpatterns = [
    path("api/v1/health/live", LiveView.as_view(), name="health-live"),
    path("api/v1/health/ready", ReadyView.as_view(), name="health-ready"),
    path("api/v1/health/startup", StartupView.as_view(), name="health-startup"),
    # @praxis:routes
]
