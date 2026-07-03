from django.urls import path

from . import legacy_views as views


urlpatterns = [
    path("register/", views.register_view, name="legacy-register"),
    path("login/", views.login_view, name="legacy-login"),
    path("firebase/", views.firebase_auth_view, name="legacy-firebase-auth"),
    path("token/refresh/", views.SafeLegacyTokenRefreshView.as_view(), name="legacy-token-refresh"),
    path("check-auth/", views.check_auth, name="legacy-check-auth"),
    path("get-menus-by-role/", views.get_menu_items_by_role, name="legacy-get-menus-by-role"),
    path("create-user/", views.create_user_by_admin, name="legacy-create-user"),
    path("users/", views.client_users, name="legacy-users"),
    path("users/<int:user_id>/", views.client_user_detail, name="legacy-user-detail"),
    path("users/bulk/", views.bulk_user_action, name="legacy-bulk-user-action"),
    path("client-users/", views.client_users, name="legacy-client-users"),
    path("client-users/<int:user_id>/", views.client_user_detail, name="legacy-client-user-detail"),
    path("client-metrics/", views.client_metrics, name="legacy-client-metrics"),
    path("client-seat-limit/", views.update_client_seat_limit, name="legacy-client-seat-limit"),
    path("loan-officer-profile/", views.loan_officer_profile, name="legacy-loan-officer-profile"),
    path("complete-loan-officer-profile/", views.complete_loan_officer_profile, name="legacy-complete-loan-officer-profile"),
    path("loan-officers/", views.get_all_loan_officers, name="legacy-loan-officers"),
    path("verification-status/<int:user_id>/", views.get_loan_officer_verification_status, name="legacy-verification-status"),
    path("update-verification-status/<int:user_id>/", views.update_loan_officer_verification, name="legacy-update-verification-status"),
    path("notifications/", views.list_notifications, name="legacy-notifications"),
    path("notifications/read/", views.mark_notifications_read, name="legacy-notifications-read"),
    path("notifications/capabilities/", views.notification_capabilities, name="legacy-notification-capabilities"),
    path("notifications/recipients/", views.notification_recipients, name="legacy-notification-recipients"),
    path("notifications/send/", views.send_notification, name="legacy-send-notification"),
    path("notifications/delete/", views.delete_notifications, name="legacy-delete-notification"),
    path("update-logo/", views.update_client_logo, name="legacy-update-logo"),
    path("org-dashboard/", views.organization_dashboard_metrics, name="legacy-org-dashboard"),
    path("cortus-verify/", views.provide_user_data_cortus, name="legacy-cortus-verify"),
]
