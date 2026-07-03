import uuid
from urllib.parse import urlencode

from django.contrib.auth import get_user_model
from django.conf import settings
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from products.services import ProductAccessError, resolve_workspace_product_access

from .constants import SOURCE_CATALOG, SOURCE_GOOGLE_DRIVE, SOURCE_UPLOAD
from .google_drive import (
    GoogleDriveError,
    build_google_drive_authorize_url,
    download_google_drive_file,
    exchange_google_drive_code,
    fetch_google_account_profile,
    get_google_drive_connection,
    is_google_drive_configured,
    list_google_drive_files,
    load_google_drive_state,
    upsert_google_drive_connection,
)
from .models import DocumentBatch, DocumentType, ProcessingTask, UploadedDocument
from .serializers import (
    AnalysisModelCatalogItemSerializer,
    DocumentBatchSerializer,
    DocumentResetRequestSerializer,
    DocumentResetResultSerializer,
    DocumentTypeCatalogItemSerializer,
    DocumentUploadRequestSerializer,
    GoogleDriveConnectSerializer,
    GoogleDriveFileListSerializer,
    GoogleDriveSyncSerializer,
    ProcessingTaskSerializer,
    SourceSummaryItemSerializer,
    TaskCallbackSerializer,
    TaskFinalizeSerializer,
    UploadedDocumentSerializer,
)
from .services import (
    DocumentProcessingError,
    create_uploaded_document,
    fetch_remote_analysis_models,
    finalize_processing_task,
    finalize_task_from_payload,
    reset_uploaded_documents,
    validate_callback_token,
)
from .source_staging import build_staged_file_url, read_staged_file, stage_source_file


def _serialize_task_result(task):
    return ProcessingTaskSerializer(task).data


def _build_batch_summary(batch):
    queryset = batch.documents.all()
    total = queryset.count()
    pending = queryset.filter(status="pending").count()
    processing = queryset.filter(status="processing").count()
    completed = queryset.filter(status="completed").count()
    quarantined = queryset.filter(status="quarantined").count()
    failed = queryset.filter(status="error").count()
    payload = {
        "batch_id": batch.id,
        "workspace_id": batch.workspace_id,
        "product_slug": batch.product.slug,
        "source_system": batch.source_system,
        "total": total,
        "requested_total": batch.requested_total,
        "pending": pending,
        "processing": processing,
        "completed": completed,
        "failed": failed,
        "quarantined": quarantined,
        "is_terminal": total > 0 and pending == 0 and processing == 0,
        "document_ids": list(queryset.values_list("id", flat=True)),
        "created_at": batch.created_at,
        "updated_at": batch.updated_at,
        "completed_at": batch.completed_at,
    }
    return DocumentBatchSerializer(payload).data


def _guess_remote_file_format(*, file_name="", content_type=""):
    normalized_content_type = str(content_type or "").split(";", 1)[0].strip().lower()
    normalized_name = str(file_name or "").strip().lower()

    if normalized_content_type.startswith("image/") or normalized_name.endswith(
        (".png", ".jpg", ".jpeg", ".bmp", ".webp", ".tif", ".tiff", ".heic", ".heif")
    ):
        return "image"
    if normalized_content_type == "application/pdf" or normalized_name.endswith(".pdf"):
        return "pdf"
    return "file"


def _product_document_queryset(*, user, workspace_id=None, product_slug=None):
    queryset = UploadedDocument.objects.filter(
        workspace__memberships__user=user,
        workspace__memberships__is_active=True,
    ).select_related(
        "document_type",
        "task",
        "task__product",
        "batch",
        "product_record",
        "product_record__product",
    )
    if workspace_id:
        queryset = queryset.filter(workspace_id=workspace_id)
    if product_slug and workspace_id:
        product_access = resolve_workspace_product_access(
            user=user,
            workspace_id=workspace_id,
            product_slug=product_slug,
            require_enabled=True,
            require_live_access=True,
        )
        queryset = queryset.filter(
            Q(product_record__product=product_access.product)
            | Q(task__product=product_access.product)
        )
    elif product_slug:
        queryset = queryset.filter(
            Q(product_record__product__slug=product_slug)
            | Q(task__product__slug=product_slug)
        )
    return queryset.distinct()


def _resolve_frontend_redirect(origin, product_slug, *, state="connected", message=""):
    base_origin = str(origin or "").strip()
    if not base_origin:
        base_origin = getattr(settings, "PLATFORM_APP_ORIGIN", "").strip()
    path = f"/products/{product_slug}"
    params = {"google_drive": state}
    if message:
        params["google_drive_message"] = message[:180]
    query_string = urlencode(params)
    if base_origin:
        return f"{base_origin.rstrip('/')}{path}?{query_string}"
    return f"{path}?{query_string}"


def _apply_document_filters(queryset, filters):
    record_id = filters.get("record_id")
    if record_id:
        queryset = queryset.filter(product_record_id=record_id)
    batch_id = filters.get("batch_id")
    if batch_id:
        queryset = queryset.filter(upload_batch_id=batch_id)
    status_value = filters.get("status")
    if status_value:
        queryset = queryset.filter(status=status_value)
    source_system = filters.get("source_system")
    if source_system:
        queryset = queryset.filter(source_system=source_system)
    return queryset


def _build_source_summary(*, request, product_access):
    queryset = _product_document_queryset(
        user=request.user,
        workspace_id=product_access.workspace.id,
        product_slug=product_access.product.slug,
    )
    summaries = []
    pending_upload_count = queryset.filter(
        source_system=SOURCE_UPLOAD,
        status__in={"pending", "processing"},
    ).count()
    workspace_name = product_access.workspace.name

    for source in SOURCE_CATALOG:
        key = source["key"]
        label = source["label"]
        configured = False
        available = key == SOURCE_UPLOAD
        pending_count = 0
        source_status = "not_configured"
        account_email = ""
        if key == SOURCE_UPLOAD:
            configured = True
            pending_count = pending_upload_count
            source_status = "active"
        elif key == SOURCE_GOOGLE_DRIVE:
            available = is_google_drive_configured()
            connection = get_google_drive_connection(
                workspace=product_access.workspace,
                product=product_access.product,
            )
            if connection is None:
                source_status = "needs_connection" if available else "not_configured"
            else:
                configured = True
                source_status = "connected" if connection.status == "active" else connection.status
                account_email = connection.external_account_email
                folder_id = str((connection.config or {}).get("folder_id") or "").strip()
                if connection.status == "active" and folder_id:
                    try:
                        listing = list_google_drive_files(
                            connection=connection,
                            product_access=product_access,
                            folder_id=folder_id,
                        )
                        pending_count = listing["file_count"]
                    except GoogleDriveError:
                        source_status = "error"

        summaries.append(
            {
                "key": key,
                "label": label,
                "configured": configured,
                "available": available,
                "status": source_status,
                "pending_count": pending_count,
                "scope": "workspace" if key == SOURCE_GOOGLE_DRIVE else "",
                "scope_label": f"{workspace_name} workspace" if key == SOURCE_GOOGLE_DRIVE else "",
                "workspace_name": workspace_name if key == SOURCE_GOOGLE_DRIVE else "",
                "account_email": account_email,
            }
        )

    return SourceSummaryItemSerializer(summaries, many=True).data


@api_view(["POST", "GET"])
@permission_classes([IsAuthenticated])
def upload_collection(request):
    if request.method == "GET":
        workspace_id = request.query_params.get("workspace_id")
        product_slug = request.query_params.get("product_slug") or request.query_params.get("product")
        try:
            queryset = _product_document_queryset(
                user=request.user,
                workspace_id=workspace_id,
                product_slug=product_slug,
            )
        except ProductAccessError as exc:
            return Response({"detail": exc.detail}, status=exc.status_code)
        queryset = _apply_document_filters(queryset, request.query_params)
        return Response(UploadedDocumentSerializer(queryset, many=True).data)

    serializer = DocumentUploadRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        uploaded_document = create_uploaded_document(user=request.user, payload=serializer.validated_data)
    except DocumentProcessingError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    return Response(UploadedDocumentSerializer(uploaded_document).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def reset_upload_collection(request):
    serializer = DocumentResetRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        queryset = _product_document_queryset(
            user=request.user,
            workspace_id=serializer.validated_data["workspace_id"],
            product_slug=serializer.validated_data["product_slug"],
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    queryset = _apply_document_filters(queryset, serializer.validated_data)
    payload = reset_uploaded_documents(
        queryset=queryset,
        product_slug=serializer.validated_data["product_slug"],
    )
    return Response(DocumentResetResultSerializer(payload).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def document_type_catalog(request):
    queryset = DocumentType.objects.prefetch_related("categories").order_by("name")
    payload = [
        {
            "id": item.id,
            "name": item.name,
            "model": item.model,
            "schema": item.schema,
            "categories": [category.name for category in item.categories.all()],
        }
        for item in queryset
    ]
    return Response(DocumentTypeCatalogItemSerializer(payload, many=True).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def analysis_model_catalog(request):
    payload = fetch_remote_analysis_models()
    return Response(AnalysisModelCatalogItemSerializer(payload, many=True).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def batch_detail(request, batch_id):
    batch = get_object_or_404(
        DocumentBatch.objects.select_related("workspace", "product", "product_record"),
        pk=batch_id,
        workspace__memberships__user=request.user,
        workspace__memberships__is_active=True,
    )
    try:
        resolve_workspace_product_access(
            user=request.user,
            workspace_id=batch.workspace_id,
            product_slug=batch.product.slug,
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    return Response(_build_batch_summary(batch))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def source_summary(request):
    workspace_id = request.query_params.get("workspace_id")
    product_slug = request.query_params.get("product_slug") or request.query_params.get("product")
    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=workspace_id,
            product_slug=product_slug,
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    return Response(_build_source_summary(request=request, product_access=product_access))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def google_drive_connect(request):
    serializer = GoogleDriveConnectSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=serializer.validated_data["workspace_id"],
            product_slug=serializer.validated_data["product_slug"],
            require_enabled=True,
            require_live_access=True,
        )
        authorize_url = build_google_drive_authorize_url(
            request,
            workspace_id=product_access.workspace.id,
            product_slug=product_access.product.slug,
            user_id=request.user.id,
            origin=serializer.validated_data.get("origin") or "",
            folder_id=serializer.validated_data.get("folder_id") or "",
        )
    except (ProductAccessError, GoogleDriveError) as exc:
        status_code = getattr(exc, "status_code", 400)
        detail = getattr(exc, "detail", str(exc))
        return Response({"detail": detail}, status=status_code)
    return Response({"authorize_url": authorize_url})


@api_view(["GET"])
@permission_classes([AllowAny])
def google_drive_callback(request):
    raw_state = request.query_params.get("state") or ""
    error_value = request.query_params.get("error") or ""
    try:
        state_payload = load_google_drive_state(raw_state)
    except Exception:
        return Response({"detail": "Invalid Google Drive callback state."}, status=status.HTTP_400_BAD_REQUEST)

    if error_value:
        return redirect(
            _resolve_frontend_redirect(
                state_payload.get("origin") or "",
                state_payload.get("product_slug") or "nexus",
                state="error",
                message=error_value,
            )
        )

    code = request.query_params.get("code") or ""
    user = get_object_or_404(get_user_model(), pk=state_payload["user_id"])
    try:
        product_access = resolve_workspace_product_access(
            user=user,
            workspace_id=state_payload["workspace_id"],
            product_slug=state_payload["product_slug"],
            require_enabled=True,
            require_live_access=True,
        )
        token_data = exchange_google_drive_code(request=request, code=code)
        profile = fetch_google_account_profile(token_data.get("access_token") or "")
        upsert_google_drive_connection(
            workspace=product_access.workspace,
            product=product_access.product,
            user=user,
            token_data=token_data,
            external_account_email=profile.get("email") or "",
            external_account_id=profile.get("id") or "",
            folder_id=state_payload.get("folder_id") or "",
        )
        return redirect(
            _resolve_frontend_redirect(
                state_payload.get("origin") or "",
                state_payload.get("product_slug") or "nexus",
                state="connected",
            )
        )
    except (ProductAccessError, GoogleDriveError) as exc:
        status_text = getattr(exc, "detail", str(exc))
        return redirect(
            _resolve_frontend_redirect(
                state_payload.get("origin") or "",
                state_payload.get("product_slug") or "nexus",
                state="error",
                message=status_text,
            )
        )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def google_drive_files(request):
    serializer = GoogleDriveFileListSerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=serializer.validated_data["workspace_id"],
            product_slug=serializer.validated_data["product_slug"],
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    workspace_name = product_access.workspace.name
    google_drive_available = is_google_drive_configured()
    connection = get_google_drive_connection(
        workspace=product_access.workspace,
        product=product_access.product,
    )
    if connection is None:
        if not google_drive_available:
            return Response(
                {
                    "connection_status": "not_configured",
                    "configured": False,
                    "available": False,
                    "connected": False,
                    "scope": "workspace",
                    "scope_label": f"{workspace_name} workspace",
                    "workspace_name": workspace_name,
                    "folder_id": "",
                    "folder_name": "",
                    "parent_folder_id": "",
                    "folders": [],
                    "file_count": 0,
                    "files": [],
                    "account_email": "",
                    "detail": "Google Drive OAuth is not configured for this environment yet.",
                }
            )
        return Response(
            {
                "connection_status": "needs_connection",
                "configured": False,
                "available": True,
                "connected": False,
                "scope": "workspace",
                "scope_label": f"{workspace_name} workspace",
                "workspace_name": workspace_name,
                "folder_id": serializer.validated_data.get("folder_id") or "",
                "folder_name": "",
                "parent_folder_id": "",
                "folders": [],
                "file_count": 0,
                "files": [],
                "account_email": "",
                "detail": f"No Google Drive account is connected for {workspace_name}. Connect it here so this workspace can sync its own files.",
            }
        )
    try:
        listing = list_google_drive_files(
            connection=connection,
            product_access=product_access,
            folder_id=serializer.validated_data.get("folder_id") or "",
        )
    except GoogleDriveError as exc:
        return Response(
            {
                "connection_status": "error",
                "configured": True,
                "available": google_drive_available,
                "connected": connection.status == "active",
                "scope": "workspace",
                "scope_label": f"{workspace_name} workspace",
                "workspace_name": workspace_name,
                "folder_id": serializer.validated_data.get("folder_id") or "",
                "folder_name": "",
                "parent_folder_id": "",
                "folders": [],
                "file_count": 0,
                "files": [],
                "account_email": connection.external_account_email,
                "detail": exc.detail,
            },
            status=exc.status_code,
        )

    return Response(
        {
            "connection_status": "connected" if connection.status == "active" else connection.status,
            "configured": True,
            "available": google_drive_available,
            "connected": connection.status == "active",
            "scope": "workspace",
            "scope_label": f"{workspace_name} workspace",
            "workspace_name": workspace_name,
            "folder_id": listing["folder_id"],
            "folder_name": listing["folder_name"],
            "parent_folder_id": listing.get("parent_folder_id") or "",
            "folders": listing.get("folders") or [],
            "file_count": listing["file_count"],
            "files": listing["files"],
            "account_email": connection.external_account_email,
            "detail": f"Files will sync from the Google Drive account connected to {workspace_name}.",
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def google_drive_sync(request):
    serializer = GoogleDriveSyncSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        product_access = resolve_workspace_product_access(
            user=request.user,
            workspace_id=serializer.validated_data["workspace_id"],
            product_slug=serializer.validated_data["product_slug"],
            require_enabled=True,
            require_live_access=True,
        )
    except ProductAccessError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    connection = get_google_drive_connection(
        workspace=product_access.workspace,
        product=product_access.product,
    )
    if connection is None:
        return Response({"detail": "Google Drive is not connected for this workspace."}, status=status.HTTP_409_CONFLICT)

    try:
        listing = list_google_drive_files(
            connection=connection,
            product_access=product_access,
            folder_id=serializer.validated_data.get("folder_id") or "",
        )
    except GoogleDriveError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)

    selected_ids = set(serializer.validated_data.get("file_ids") or [])
    files_to_sync = [
        item
        for item in listing["files"]
        if not selected_ids or item["id"] in selected_ids
    ]
    if not files_to_sync:
        return Response({"detail": "No eligible Google Drive files were selected."}, status=status.HTTP_400_BAD_REQUEST)

    batch_id = str(serializer.validated_data.get("upload_batch_id") or uuid.uuid4().hex)
    uploaded_documents = []
    for item in files_to_sync:
        try:
            file_bytes, content_type = download_google_drive_file(connection=connection, file_id=item["id"])
            staged_id = stage_source_file(
                file_name=item["name"],
                content_bytes=file_bytes,
                content_type=content_type,
            )
            uploaded_document = create_uploaded_document(
                user=request.user,
                payload={
                    "workspace_id": str(product_access.workspace.id),
                    "product_slug": product_access.product.slug,
                    "record_id": serializer.validated_data.get("record_id"),
                    "title": serializer.validated_data.get("title") or listing["folder_name"] or "Google Drive Sync",
                    "name": item["name"],
                    "file_url": build_staged_file_url(request, staged_id),
                    "source_file_url": item.get("web_view_link") or "",
                    "file_size_bytes": item.get("size") or 0,
                    "file_format": _guess_remote_file_format(
                        file_name=item.get("name") or "",
                        content_type=content_type or item.get("mime_type") or "",
                    ),
                    "document_type": serializer.validated_data.get("document_type") or "",
                    "azure_model_id": serializer.validated_data.get("azure_model_id") or "",
                    "azure_model_label": serializer.validated_data.get("azure_model_label") or "",
                    "source_system": SOURCE_GOOGLE_DRIVE,
                    "external_source_id": item["id"],
                    "source_metadata": {
                        "folder_id": listing["folder_id"],
                        "folder_name": listing["folder_name"],
                        "mime_type": item.get("mime_type") or "",
                        "web_view_link": item.get("web_view_link") or "",
                    },
                    "upload_batch_id": batch_id,
                    "upload_batch_size": len(files_to_sync),
                },
            )
        except (DocumentProcessingError, GoogleDriveError) as exc:
            return Response({"detail": getattr(exc, "detail", str(exc))}, status=getattr(exc, "status_code", 400))
        uploaded_documents.append(uploaded_document)

    connection.last_synced_at = timezone.now()
    connection.save(update_fields=["last_synced_at", "updated_at"])
    batch = uploaded_documents[0].batch
    return Response(
        {
            "batch": _build_batch_summary(batch),
            "queued_count": len(uploaded_documents),
            "document_ids": [str(item.id) for item in uploaded_documents],
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def staged_source_file_detail(request, staged_id):
    try:
        metadata, file_bytes = read_staged_file(staged_id)
    except FileNotFoundError:
        return Response({"detail": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    response = HttpResponse(file_bytes, content_type=metadata.get("content_type") or "application/octet-stream")
    response["Content-Disposition"] = f'inline; filename="{metadata.get("file_name") or "document.bin"}"'
    response["Cache-Control"] = "private, max-age=3600"
    return response


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def task_detail(request, task_id):
    task = get_object_or_404(
        ProcessingTask.objects.select_related("workspace", "product", "product_record"),
        pk=task_id,
        workspace__memberships__user=request.user,
        workspace__memberships__is_active=True,
    )
    return Response(ProcessingTaskSerializer(task).data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def complete_task(request, task_id):
    serializer = TaskFinalizeSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    task = get_object_or_404(
        ProcessingTask.objects.select_related("uploaded_document", "workspace", "product_record", "product"),
        pk=task_id,
        workspace__memberships__user=request.user,
        workspace__memberships__is_active=True,
    )
    task = finalize_processing_task(
        task,
        status_value=serializer.validated_data["status"],
        doc_type=serializer.validated_data.get("doc_type") or "",
        model_id=serializer.validated_data.get("model_id") or "",
        extracted_data=serializer.validated_data.get("validated_data")
        if "validated_data" in serializer.validated_data
        else (serializer.validated_data.get("extracted_data") or {}),
        raw_result_data=serializer.validated_data.get("raw_result_data"),
        validated_status=serializer.validated_data.get("validated_status") or "",
        validation_errors=serializer.validated_data.get("validation_errors") or [],
        processing_time=serializer.validated_data.get("processing_time"),
        error_message=serializer.validated_data.get("error_message") or "",
        remote_status=serializer.validated_data.get("remote_status") or "",
    )
    return Response(_serialize_task_result(task))


@api_view(["POST"])
@permission_classes([AllowAny])
def callback_task(request, task_id):
    serializer = TaskCallbackSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    task = get_object_or_404(
        ProcessingTask.objects.select_related("uploaded_document", "workspace", "product_record", "product"),
        pk=task_id,
    )
    callback_token = serializer.validated_data.get("callback_token") or request.headers.get("X-Callback-Token") or ""
    try:
        validate_callback_token(task, callback_token)
        task = finalize_task_from_payload(task, serializer.validated_data)
    except DocumentProcessingError as exc:
        return Response({"detail": exc.detail}, status=exc.status_code)
    return Response(_serialize_task_result(task), status=status.HTTP_200_OK)
