"""The loans' routes, full paths under /api (config/urls.py includes this)."""

from django.urls import path

from . import views

app_name = "loans"

urlpatterns = [
    # @praxis:routes
    path("api/loans/", views.LoansView.as_view(), name="list"),
    path("api/loans/summary/", views.summary, name="summary"),
    path("api/loans/<int:pk>/", views.LoanView.as_view(), name="detail"),
    path("api/loans/<int:pk>/return/", views.ReturnView.as_view(), name="return"),
]
