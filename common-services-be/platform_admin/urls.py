from django.urls import path

from .views import (
    company_approval,
    company_collection,
    company_detail,
    menu_collection,
    menu_detail,
    plan_collection,
    plan_detail,
    plan_versions,
    product_detail,
    role_collection,
    role_detail,
)


urlpatterns = [
    path("products/<slug:product_slug>/", product_detail, name="platform-admin-product-detail"),
    path("products/<slug:product_slug>/roles/", role_collection, name="platform-admin-role-collection"),
    path("products/<slug:product_slug>/roles/<slug:role_code>/", role_detail, name="platform-admin-role-detail"),
    path("products/<slug:product_slug>/menus/", menu_collection, name="platform-admin-menu-collection"),
    path("products/<slug:product_slug>/menus/<slug:menu_code>/", menu_detail, name="platform-admin-menu-detail"),
    path("plans/", plan_collection, name="platform-admin-plan-collection"),
    path("plans/<uuid:plan_id>/versions/", plan_versions, name="platform-admin-plan-versions"),
    path("plans/<uuid:plan_id>/", plan_detail, name="platform-admin-plan-detail"),
    path("companies/", company_collection, name="platform-admin-company-collection"),
    path("companies/<uuid:workspace_id>/", company_detail, name="platform-admin-company-detail"),
    path("companies/<uuid:workspace_id>/approval/", company_approval, name="platform-admin-company-approval"),
]
