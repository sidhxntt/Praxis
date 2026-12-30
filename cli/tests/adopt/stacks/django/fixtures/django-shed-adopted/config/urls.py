"""The root URL configuration: the one place feature modules are mounted.

The addresses are the ones from before Praxis, with a slash at the end. Each feature's urls.py has
its full paths; the resource generator adds the line for a new module at the routes anchor.
"""

from django.contrib import admin
from django.http import HttpRequest, JsonResponse
from django.urls import include, path

# @praxis:imports


def healthz(request: HttpRequest) -> JsonResponse:
    return JsonResponse({"up": True})


urlpatterns = [
    path("healthz", healthz),
    path("admin/", admin.site.urls),
    # /api/health/{live,ready,startup} (answered by core.http.health.HealthProbeMiddleware first).
    path("", include("core.http.urls")),
    path("", include("modules.members.urls")),
    path("", include("modules.catalog.urls")),
    path("", include("modules.loans.urls", namespace="loans")),
    # @praxis:routes
]
