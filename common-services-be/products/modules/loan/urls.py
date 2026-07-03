from django.urls import path

from .views import loan_application_collection, loan_application_detail


urlpatterns = [
    path("", loan_application_collection, name="loan-application-collection"),
    path("<uuid:application_id>/", loan_application_detail, name="loan-application-detail"),
]
