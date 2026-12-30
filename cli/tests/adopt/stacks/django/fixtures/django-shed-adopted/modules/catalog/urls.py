"""The tools' routes, full paths under /api (config/urls.py includes this)."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

# Its root, /api/, lists the addresses it has.
router = DefaultRouter()
router.register("tools", views.ToolViewSet)

urlpatterns = [
    # @praxis:routes
    path("api/", include(router.urls)),
]
