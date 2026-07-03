from django.urls import path
from . import views

urlpatterns = [
    path('', views.admin_redirect, name="admin-redirect"),
    path('register/', views.register_view, name='register'),
    path('login/', views.login_view, name='login'),
    path('create-user/', views.create_user_by_admin, name='create-user'),
    path('users/', views.list_users, name='list-users'),
    path('users/<int:user_id>/', views.admin_user_detail, name='admin-user-detail'),
    path('users/bulk/', views.bulk_user_action, name='bulk-user-action'),
    path('org-dashboard/', views.organization_dashboard_metrics, name='organization-dashboard-metrics'),
    path('notifications/', views.list_notifications, name='list-notifications'),
    path('notifications/read/', views.mark_notifications_read, name='mark-notifications-read'),
    path('notifications/capabilities/', views.notification_capabilities, name='notification-capabilities'),
    path('notifications/recipients/', views.notification_recipients, name='notification-recipients'),
    path('notifications/send/', views.send_notification, name='send-notification'),
    path('notifications/delete/', views.delete_notifications, name='delete-notification'),
    path('check-auth/', views.check_auth, name='check-auth'),
    path('get-menus-by-role/', views.get_menu_items_by_role, name='get-menus-by-role'),
    path('update-logo/', views.update_client_logo, name='update-logo'),
    path('token/refresh/', views.SafeTokenRefreshView.as_view(), name='token_refresh'),
    path('firebase/', views.firebase_auth_view, name='firebase-auth'),
    path('complete-loan-officer-profile/', views.complete_loan_officer_profile, name='complete_loan_officer_profile'),
    path('loan-officer-profile/', views.get_loan_officer_profile, name='get_loan_officer_profile'),
    path('cortus-verify/', views.provide_user_data_cortus, name='provide-user-data-cortus'),

    # Verification status endpoints
    path('loan-officers/', views.get_all_loan_officers, name='get-all-loan-officers'),
    path('verification-status/<int:user_id>/', views.get_loan_officer_verification_status, name='get-verification-status'),
    path('update-verification-status/<int:user_id>/', views.update_loan_officer_verification, name='update-verification-status'),

    # Client admin user management
    path('client-users/', views.client_users, name='client-users'),
    path('client-users/<int:user_id>/', views.client_user_detail, name='client-user-detail'),
    path('client-metrics/', views.client_metrics, name='client-metrics'),
    path('client-seat-limit/', views.update_client_seat_limit, name='client-seat-limit'),
]
