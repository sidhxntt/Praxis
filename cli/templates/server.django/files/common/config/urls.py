"""The root URL configuration: the one place feature modules are mounted (spec 5.3).

Every API route is under /api/v1 with no trailing slash. Each feature module's urls.py declares
its full paths (api/v1/orders, api/v1/orders/<id>) and is included here, at the routes anchor,
by its dotted name; the resource generator adds the line for a new module.
"""

from django.urls import include, path

# @praxis:imports

# Django-level errors (outside DRF views) answer with the same error envelope.
handler400 = "core.http.errors.bad_request"
handler403 = "core.http.errors.permission_denied"
handler404 = "core.http.errors.not_found"
handler500 = "core.http.errors.server_error"

urlpatterns = [
    # /api/v1/health/{live,ready,startup} (answered by core.http.health.HealthProbeMiddleware first).
    path("", include("core.http.urls")),
    # @praxis:routes
]
