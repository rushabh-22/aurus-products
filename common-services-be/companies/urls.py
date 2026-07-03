from django.urls import path

from .views import approve_company, company_detail, registration_collection


urlpatterns = [
    path("registrations/", registration_collection, name="company-registration-collection"),
    path("<uuid:workspace_id>/", company_detail, name="company-detail"),
    path("<uuid:workspace_id>/approval/", approve_company, name="company-approval"),
]
