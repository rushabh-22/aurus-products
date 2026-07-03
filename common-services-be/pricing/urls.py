from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    PricingPlanViewSet, CustomerViewSet, SubscriptionViewSet,
    InvoiceViewSet, PricingSettingsViewSet, AuditLogViewSet,
    PricingDashboardViewSet, subscription_billing, create_demo_checkout_session,
    confirm_demo_checkout_session, apply_onboarding_plan
)

# Create router for ViewSets
router = DefaultRouter()
router.register(r'plans', PricingPlanViewSet)
router.register(r'customers', CustomerViewSet)
router.register(r'subscriptions', SubscriptionViewSet)
router.register(r'invoices', InvoiceViewSet)
router.register(r'settings', PricingSettingsViewSet)
router.register(r'audit-logs', AuditLogViewSet)
router.register(r'dashboard', PricingDashboardViewSet, basename='dashboard')

urlpatterns = [
    # API endpoints
    path('api/', include(router.urls)),
    
    # Dashboard endpoints
    path('dashboard/', PricingDashboardViewSet.as_view({'get': 'list'}), name='pricing-dashboard'),
    path('subscription-billing/', subscription_billing, name='subscription-billing'),
    path('onboarding/apply-plan/', apply_onboarding_plan, name='pricing-onboarding-apply-plan'),
    path('demo-checkout/', create_demo_checkout_session, name='pricing-demo-checkout'),
    path('demo-checkout/confirm/', confirm_demo_checkout_session, name='pricing-demo-checkout-confirm'),
    
    # Plan endpoints
    path('plans/', PricingPlanViewSet.as_view({'get': 'list', 'post': 'create'}), name='pricing-plans'),
    path('plans/<uuid:pk>/', PricingPlanViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'}), name='pricing-plan-detail'),
    path('plans/active/', PricingPlanViewSet.as_view({'get': 'active'}), name='pricing-plans-active'),
    path('plans/featured/', PricingPlanViewSet.as_view({'get': 'featured'}), name='pricing-plans-featured'),
    
    # Customer endpoints
    path('customers/', CustomerViewSet.as_view({'get': 'list', 'post': 'create'}), name='pricing-customers'),
    path('customers/<uuid:pk>/', CustomerViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'}), name='pricing-customer-detail'),
    path('customers/active/', CustomerViewSet.as_view({'get': 'active'}), name='pricing-customers-active'),
    path('customers/analytics/', CustomerViewSet.as_view({'get': 'analytics'}), name='pricing-customers-analytics'),
    
    # Subscription endpoints
    path('subscriptions/', SubscriptionViewSet.as_view({'get': 'list', 'post': 'create'}), name='pricing-subscriptions'),
    path('subscriptions/<uuid:pk>/', SubscriptionViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'}), name='pricing-subscription-detail'),
    path('subscriptions/active/', SubscriptionViewSet.as_view({'get': 'active'}), name='pricing-subscriptions-active'),
    path('subscriptions/<uuid:pk>/cancel/', SubscriptionViewSet.as_view({'post': 'cancel'}), name='pricing-subscription-cancel'),
    
    # Invoice endpoints
    path('invoices/', InvoiceViewSet.as_view({'get': 'list', 'post': 'create'}), name='pricing-invoices'),
    path('invoices/<uuid:pk>/', InvoiceViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'}), name='pricing-invoice-detail'),
    path('invoices/pending/', InvoiceViewSet.as_view({'get': 'pending'}), name='pricing-invoices-pending'),
    path('invoices/overdue/', InvoiceViewSet.as_view({'get': 'overdue'}), name='pricing-invoices-overdue'),
    path('invoices/<uuid:pk>/mark-paid/', InvoiceViewSet.as_view({'post': 'mark_paid'}), name='pricing-invoice-mark-paid'),
    
    # Settings endpoints
    path('settings/', PricingSettingsViewSet.as_view({'get': 'list', 'post': 'create', 'put': 'update', 'patch': 'partial_update'}), name='pricing-settings'),
    
    # Audit log endpoints
    path('audit-logs/', AuditLogViewSet.as_view({'get': 'list'}), name='pricing-audit-logs'),
    path('audit-logs/<uuid:pk>/', AuditLogViewSet.as_view({'get': 'retrieve'}), name='pricing-audit-log-detail'),
    path('audit-logs/recent/', AuditLogViewSet.as_view({'get': 'recent'}), name='pricing-audit-logs-recent'),
]
