from django.urls import path
from . import views

urlpatterns = [
    path('register-upload/', views.loan_doc_upload_register, name='register_upload'),
    path('update-upload-batch/', views.update_upload_batch, name='update_upload_batch'),
    path('delete-file/<int:file_id>/', views.delete_file, name='delete_file'),
    path('get-results/', views.get_results, name='get_results'),
    path('list-docs/', views.list_docs, name='list_docs'),
    path('check-status/<int:task_id>/', views.check_status, name='check_status'),
    path('unsupported-documents/', views.create_unsupported_ticket, name='create_unsupported_ticket'),
    path('reprocess-file/', views.reprocess_file, name='reprocess_file'),
    path('update-raw-data/', views.update_raw_data, name='update_raw_data'),
    path('revalidate-file/', views.revalidate_file, name='revalidate_file'),
    path('bulk-delete-files/', views.bulk_delete_files, name='bulk_delete_files'),
    path('update-document-status/', views.update_document_status, name='update_document_status'),
    path('bulk-update-document-status/', views.bulk_update_document_status, name='bulk_update_document_status'),
    path('get-categories/', views.get_categories, name='get_categories'),
    path('assign-category/', views.assign_category, name='assign_category'),
]
