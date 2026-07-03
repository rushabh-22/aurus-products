from django.urls import include, path

from .views import catalog_clients, catalog_menus, list_products


urlpatterns = [
    path("", list_products, name="product-list"),
    path("discover/", list_products, name="product-discover"),
    path("catalog/menus/", catalog_menus, name="product-catalog-menus"),
    path("catalog/clients/", catalog_clients, name="product-catalog-clients"),
    path("loan/", include("products.modules.loan.urls")),
    path("nexus/", include("products.modules.nexus.urls")),
    path("provenza/", include("products.modules.supply.urls")),
    path("supply/", include("products.modules.supply.urls")),
]
