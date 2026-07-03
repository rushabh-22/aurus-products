from django.urls import path

from .platform_views import (
    SafePlatformTokenRefreshView,
    google_login_view,
    login_view,
    menus_view,
    preferences_view,
    register_view,
    session_view,
    switch_context_view,
    update_product_landing_preference_view,
    update_default_context_view,
)


urlpatterns = [
    path("register/", register_view, name="platform-register"),
    path("login/", login_view, name="platform-login"),
    path("google/", google_login_view, name="platform-google-login"),
    path("token/refresh/", SafePlatformTokenRefreshView.as_view(), name="platform-token-refresh"),
    path("session/", session_view, name="platform-session"),
    path("menus/", menus_view, name="platform-menus"),
    path("preferences/", preferences_view, name="platform-preferences"),
    path("context/switch/", switch_context_view, name="platform-context-switch"),
    path(
        "preferences/default-context/",
        update_default_context_view,
        name="platform-default-context",
    ),
    path(
        "preferences/product-landing/",
        update_product_landing_preference_view,
        name="platform-product-landing-preference",
    ),
]
