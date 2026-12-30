from django.urls import path

from . import views

app_name = "loans"

urlpatterns = [
    path("", views.LoansView.as_view(), name="list"),
    path("summary/", views.summary, name="summary"),
    path("<int:pk>/", views.LoanView.as_view(), name="detail"),
    path("<int:pk>/return/", views.ReturnView.as_view(), name="return"),
]
