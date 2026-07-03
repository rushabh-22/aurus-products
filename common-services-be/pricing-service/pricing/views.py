from rest_framework import viewsets, status, permissions
from rest_framework.permissions import BasePermission
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from django.db.models import Count, Sum, Q, F
from django.utils import timezone
from datetime import datetime, timedelta
from decimal import Decimal

from .models import (
    PricingPlan, Customer, Subscription, Invoice, 
    PricingSettings, AuditLog
)
from .serializers import (
    PricingPlanSerializer, CustomerSerializer, SubscriptionSerializer,
    InvoiceSerializer, PricingSettingsSerializer, AuditLogSerializer,
    PricingDashboardSerializer, PlanComparisonSerializer,
    CustomerAnalyticsSerializer, DetailedPricingPlanSerializer,
    DetailedCustomerSerializer, DetailedSubscriptionSerializer
)


class IsDokrunchAdminPermission(BasePermission):
    message = "Only dokrunch_admin users can modify pricing data."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and hasattr(request.user, 'roles')
            and request.user.roles.filter(name='dokrunch_admin').exists()
        )


class PricingPlanViewSet(viewsets.ModelViewSet):
    """ViewSet for managing pricing plans"""
    queryset = PricingPlan.objects.all()
    serializer_class = PricingPlanSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return DetailedPricingPlanSerializer
        return PricingPlanSerializer
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active pricing plans"""
        plans = self.queryset.filter(is_active=True)
        serializer = self.get_serializer(plans, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def featured(self, request):
        """Get featured pricing plans"""
        plans = self.queryset.filter(is_featured=True, is_active=True)
        serializer = self.get_serializer(plans, many=True)
        return Response(serializer.data)


class CustomerViewSet(viewsets.ModelViewSet):
    """ViewSet for managing customers"""
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return DetailedCustomerSerializer
        return CustomerSerializer
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active customers"""
        customers = self.queryset.filter(status='active')
        serializer = self.get_serializer(customers, many=True)
        return Response(serializer.data)


class SubscriptionViewSet(viewsets.ModelViewSet):
    """ViewSet for managing subscriptions"""
    queryset = Subscription.objects.all()
    serializer_class = SubscriptionSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return DetailedSubscriptionSerializer
        return SubscriptionSerializer
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active subscriptions"""
        subscriptions = self.queryset.filter(status='active')
        serializer = self.get_serializer(subscriptions, many=True)
        return Response(serializer.data)


class InvoiceViewSet(viewsets.ModelViewSet):
    """ViewSet for managing invoices"""
    queryset = Invoice.objects.all()
    serializer_class = InvoiceSerializer
    permission_classes = [permissions.IsAuthenticated]
    
    @action(detail=False, methods=['get'])
    def pending(self, request):
        """Get all pending invoices"""
        invoices = self.queryset.filter(status__in=['draft', 'sent'])
        serializer = self.get_serializer(invoices, many=True)
        return Response(serializer.data)


class PricingSettingsViewSet(viewsets.ModelViewSet):
    """ViewSet for managing pricing settings"""
    queryset = PricingSettings.objects.all()
    serializer_class = PricingSettingsSerializer
    permission_classes = [permissions.IsAuthenticated, IsDokrunchAdminPermission]
    
    def get_queryset(self):
        # Ensure only one settings instance exists
        if not PricingSettings.objects.exists():
            PricingSettings.objects.create()
        return PricingSettings.objects.all()

    def perform_create(self, serializer):
        serializer.save(updated_by=self.request.user)

    def perform_update(self, serializer):
        serializer.save(updated_by=self.request.user)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """ViewSet for viewing audit logs"""
    queryset = AuditLog.objects.all()
    serializer_class = AuditLogSerializer
    permission_classes = [permissions.IsAuthenticated]


class PricingDashboardViewSet(viewsets.ViewSet):
    """ViewSet for pricing dashboard data"""
    permission_classes = [permissions.IsAuthenticated]
    
    def list(self, request):
        """Get dashboard data"""
        # Calculate basic metrics
        total_customers = Customer.objects.count()
        active_subscriptions = Subscription.objects.filter(status='active').count()
        
        # Calculate revenue
        total_revenue = Invoice.objects.filter(status='paid').aggregate(
            total=Sum('total_amount')
        )['total'] or Decimal('0.00')
        
        dashboard_data = {
            'total_customers': total_customers,
            'active_subscriptions': active_subscriptions,
            'total_revenue': total_revenue,
            'monthly_revenue': Decimal('0.00'),
            'pending_invoices': 0,
            'overdue_invoices': 0,
            'trial_subscriptions': 0,
            'popular_plan': 'None',
            'revenue_by_plan': {},
            'monthly_revenue_trend': [],
        }
        
        serializer = PricingDashboardSerializer(dashboard_data)
        return Response(serializer.data)


def _build_cycle_discount_label(cycle_label, percent, custom_label):
    if isinstance(custom_label, str) and custom_label.strip():
        return custom_label.strip()
    if isinstance(percent, (int, float)) and percent > 0:
        return f"{cycle_label} ({percent}% off)"
    if percent is not None:
        try:
            percent_value = float(percent)
            if percent_value > 0:
                return f"{cycle_label} ({percent_value}% off)"
        except (TypeError, ValueError):
            pass
    return cycle_label


def _get_pricing_settings():
    instance = PricingSettings.objects.first()
    if instance is None:
        instance = PricingSettings.objects.create()
    return instance


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def subscription_billing(request):
    """Get pricing plan data used by frontend subscription management modal."""
    pricing_settings = _get_pricing_settings()
    plans = PricingPlan.objects.filter(is_active=True).order_by("base_price", "name")
    serialized_plans = PricingPlanSerializer(plans, many=True)

    payload = {
        "plans": serialized_plans.data,
        "managePlan": {
            "headerTitle": pricing_settings.manage_plan_header_title
            or "Manage your subscription",
            "headerSubtitle": pricing_settings.manage_plan_header_subtitle,
            "cycleDiscounts": {
                "monthly": {
                    "percent": pricing_settings.manage_plan_monthly_discount_percent,
                    "label": _build_cycle_discount_label(
                        "Monthly",
                        pricing_settings.manage_plan_monthly_discount_percent,
                        pricing_settings.manage_plan_monthly_discount_label
                    ),
                },
                "annual": {
                    "percent": pricing_settings.manage_plan_yearly_discount_percent,
                    "label": _build_cycle_discount_label(
                        "Annual",
                        pricing_settings.manage_plan_yearly_discount_percent,
                        pricing_settings.manage_plan_yearly_discount_label
                    ),
                },
            },
        },
    }

    return Response(payload)
