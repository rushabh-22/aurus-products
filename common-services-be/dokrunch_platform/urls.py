from django.contrib import admin
from django.urls import include, path
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    return Response({"status": "ok", "service": "dokrunch-platform-backend"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api-auth/", include("rest_framework.urls", namespace="rest_framework")),
    path("health/", health, name="health"),
    path("api/auth/", include("accounts.platform_urls")),
    path("api/legacy-auth/", include("accounts.legacy_urls")),
    path("api/core/", include("core.compat_urls")),
    path("api/companies/", include("companies.urls")),
    path("api/workspaces/", include("workspaces.urls")),
    path("api/products/", include("products.urls")),
    path("api/platform-admin/", include("platform_admin.urls")),
    path("api/notifications/", include("notifications.urls")),
    path("api/documents/", include("documents.urls")),
    path("api/billing/", include("billing.urls")),
]
