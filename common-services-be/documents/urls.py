from django.urls import path

from .views import (
    analysis_model_catalog,
    batch_detail,
    callback_task,
    complete_task,
    document_type_catalog,
    google_drive_callback,
    google_drive_connect,
    google_drive_files,
    google_drive_sync,
    reset_upload_collection,
    source_summary,
    staged_source_file_detail,
    task_detail,
    upload_collection,
)


urlpatterns = [
    path("uploads/", upload_collection, name="document-upload-collection"),
    path("uploads/reset/", reset_upload_collection, name="document-upload-reset"),
    path("document-types/", document_type_catalog, name="document-type-catalog"),
    path("models/", analysis_model_catalog, name="document-analysis-model-catalog"),
    path("batches/<str:batch_id>/", batch_detail, name="document-batch-detail"),
    path("sources/summary/", source_summary, name="document-source-summary"),
    path("sources/google-drive/connect/", google_drive_connect, name="document-source-google-drive-connect"),
    path("sources/google-drive/callback/", google_drive_callback, name="document-source-google-drive-callback"),
    path("sources/google-drive/files/", google_drive_files, name="document-source-google-drive-files"),
    path("sources/google-drive/sync/", google_drive_sync, name="document-source-google-drive-sync"),
    path("staged-files/<str:staged_id>/", staged_source_file_detail, name="document-staged-source-file-detail"),
    path("tasks/<uuid:task_id>/", task_detail, name="document-task-detail"),
    path("tasks/<uuid:task_id>/complete/", complete_task, name="document-task-complete"),
    path("tasks/<uuid:task_id>/callback/", callback_task, name="document-task-callback"),
]
