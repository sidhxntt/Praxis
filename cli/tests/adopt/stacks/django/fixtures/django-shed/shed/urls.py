from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def healthz(request):
    return JsonResponse({"up": True})


urlpatterns = [
    path("healthz", healthz),
    path("admin/", admin.site.urls),
    path("api/", include("apps.members.urls")),
    path("api/", include("apps.catalog.urls")),
    path("api/loans/", include("apps.loans.urls", namespace="loans")),
]
