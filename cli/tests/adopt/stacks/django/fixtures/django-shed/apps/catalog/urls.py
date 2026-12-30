from rest_framework.routers import DefaultRouter

from .views import ToolViewSet

router = DefaultRouter()
router.register("tools", ToolViewSet)

urlpatterns = router.urls
