from django.urls import path

from .views import (
    apply_onboarding_plan,
    billing_webhook,
    confirm_demo_checkout_session,
    create_demo_checkout_session,
    list_active_plans,
    list_featured_plans,
    workspace_subscription_detail,
)


urlpatterns = [
    path("plans/active/", list_active_plans, name="billing-plans-active"),
    path("plans/featured/", list_featured_plans, name="billing-plans-featured"),
    path("onboarding/apply-plan/", apply_onboarding_plan, name="billing-apply-onboarding-plan"),
    path("workspaces/<uuid:workspace_id>/subscription/", workspace_subscription_detail, name="billing-workspace-subscription"),
    path("demo-checkout/", create_demo_checkout_session, name="billing-demo-checkout"),
    path("demo-checkout/confirm/", confirm_demo_checkout_session, name="billing-demo-checkout-confirm"),
    path("webhooks/<str:provider>/", billing_webhook, name="billing-webhook"),
]
