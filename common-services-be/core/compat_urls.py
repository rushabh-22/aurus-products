from django.urls import path

from . import compat_views as views


urlpatterns = [
    path("get-categories/", views.get_categories, name="compat-get-categories"),
    path("get-loans/", views.get_loans, name="compat-get-loans"),
    path("get-loan/", views.get_loan, name="compat-get-loan"),
    path("save-form-data/", views.save_form_data, name="compat-save-form-data"),
    path("reset-loan-application/", views.reset_loan_application, name="compat-reset-loan-application"),
    path("register-upload/", views.register_upload, name="compat-register-upload"),
    path("check-status/<str:task_id>/", views.check_status, name="compat-check-status"),
    path("get-results/", views.get_results, name="compat-get-results"),
    path("assign-category/", views.assign_category, name="compat-assign-category"),
    path("verify-identities/", views.verify_identities, name="compat-verify-identities"),
    path("update-document-status/", views.update_document_status, name="compat-update-document-status"),
    path("bulk-update-document-status/", views.bulk_update_document_status, name="compat-bulk-update-document-status"),
    path("update-raw-data/", views.update_raw_data, name="compat-update-raw-data"),
    path("delete-file-loan-data/", views.delete_file_loan_data, name="compat-delete-file-loan-data"),
    path("delete-file/<str:file_id>/", views.delete_file, name="compat-delete-file"),
    path("bulk-delete-files/", views.bulk_delete_files, name="compat-bulk-delete-files"),
    path("unsupported-documents/", views.unsupported_documents, name="compat-unsupported-documents"),
]
