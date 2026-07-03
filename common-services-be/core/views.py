from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework import status
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
# from django.core.cache import cache
from django.conf import settings
import time
import uuid
import httpx
from .models import UploadedFile, ProcessingTask, DocumentCategory, DocumentType, UnsupportedDocumentTicket, ExtractionLog
from loan_application.models import LoanApplication
from .serializers import UploadedFileSerializer, ExtractedDataSerializer
from loan_application.tasks.orchestrator import poll_processing_task
from loan_application.tasks.validate_results import validate_results
from loan_application.tasks.loan_processing import process_loan_data
from pricing.usage import (
    DocumentCreditCalculationError,
    PlanUsageLimitError,
    calculate_document_credit_cost,
    consume_document_credits_for_user,
    enforce_storage_limit_for_loan,
    enforce_document_credit_limit_for_user,
    record_uploaded_file_storage,
    release_uploaded_file_storage,
    resolve_client_id_for_file,
    sync_usage_for_client_id,
)
from accounts.notification_service import has_cross_document_discrepancy

import logging

logger = logging.getLogger('core')


def _get_notification_recipient(uploaded_file):
    if uploaded_file.loan_application and uploaded_file.loan_application.user:
        return uploaded_file.loan_application.user
    return uploaded_file.host


def _build_notification_context_for_file(uploaded_file, notes=None, extra=None):
    loan_application = uploaded_file.loan_application
    borrower_name = getattr(loan_application, 'name', '') if loan_application else ''
    loan_id = getattr(loan_application, 'loan_id', '') if loan_application else ''
    context = {
        'document_name': uploaded_file.name,
        'document_type': uploaded_file.document_type.name if uploaded_file.document_type else '',
        'loan_id': loan_id,
        'borrower_name': borrower_name,
    }
    if notes:
        context['reason'] = notes
    if extra:
        context.update({key: value for key, value in extra.items() if value is not None})
    return context


def _trigger_event_for_file(uploaded_file, event_code, context=None):
    recipient = _get_notification_recipient(uploaded_file)
    if not recipient:
        return
    from accounts.notification_service import trigger_event
    trigger_event(event_code, recipient, context=context or {})


def _trigger_docs_rollup_event(uploaded_file, notes=None):
    loan_application = uploaded_file.loan_application
    if not loan_application:
        if uploaded_file.validated_status == 'rejected':
            _trigger_event_for_file(
                uploaded_file,
                'docs_missing',
                context=_build_notification_context_for_file(uploaded_file, notes=notes),
            )
        elif uploaded_file.validated_status == 'approved':
            _trigger_event_for_file(
                uploaded_file,
                'docs_completed',
                context=_build_notification_context_for_file(
                    uploaded_file,
                    extra={'approved_count': 1, 'total_count': 1},
                ),
            )
        return

    files_qs = UploadedFile.objects.filter(loan_application=loan_application)
    if not files_qs.exists():
        return

    statuses = list(files_qs.values_list('validated_status', flat=True))
    has_rejected = any(value == 'rejected' for value in statuses)
    all_approved = all(value == 'approved' for value in statuses)
    approved_count = sum(1 for value in statuses if value == 'approved')
    total_count = len(statuses)

    if has_rejected:
        _trigger_event_for_file(
            uploaded_file,
            'docs_missing',
            context=_build_notification_context_for_file(uploaded_file, notes=notes),
        )
    elif all_approved:
        _trigger_event_for_file(
            uploaded_file,
            'docs_completed',
            context=_build_notification_context_for_file(
                uploaded_file,
                extra={'approved_count': approved_count, 'total_count': total_count},
            ),
        )

def _normalize_doc_type_label(value):
    if not value or not isinstance(value, str):
        return ''
    normalized = value.strip().lower()
    normalized = normalized.replace('-', ' ').replace('_', ' ').replace("'", '')
    return ' '.join(normalized.split())


def _get_document_type_for_label(label):
    if not label:
        return None
    direct = DocumentType.objects.filter(name__iexact=label).first()
    if direct:
        return direct
    normalized_label = _normalize_doc_type_label(label)
    if not normalized_label:
        return None
    for candidate in DocumentType.objects.all():
        if _normalize_doc_type_label(candidate.name) == normalized_label:
            return candidate
    return None


def _get_processing_task_with_retry(task_id, attempts=3, delay_seconds=0.4):
    for attempt in range(attempts):
        processing_task = ProcessingTask.objects.filter(id=task_id).first()
        if processing_task:
            return processing_task
        if attempt < attempts - 1:
            time.sleep(delay_seconds)
    return None


def _infer_registered_file_format(file_name):
    normalized_name = str(file_name or "").strip().lower()
    if normalized_name.endswith((".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".webp", ".svg", ".heic", ".heif", ".avif")):
        return "image"
    return "file"


def _resolve_upload_batch_metadata(request_batch_id, request_batch_size, default_size):
    normalized_batch_id = str(request_batch_id or '').strip()[:64]
    upload_batch_id = normalized_batch_id or uuid.uuid4().hex

    try:
        parsed_batch_size = int(request_batch_size)
    except (TypeError, ValueError):
        parsed_batch_size = None

    if parsed_batch_size is None or parsed_batch_size < 1:
        parsed_batch_size = default_size

    return upload_batch_id, parsed_batch_size

@transaction.non_atomic_requests
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def loan_doc_upload_register(request):
    """
    Register a document upload for a loan application.
    """
    try:
        name = request.data.get('name')
        file_url = request.data.get('file_url')
        format = request.data.get('type')
        file_size_bytes = request.data.get('file_size_bytes') or 0
        try:
            file_size_bytes = max(int(file_size_bytes), 0)
        except (TypeError, ValueError):
            return Response(
                {'error': 'Invalid file size', 'detail': 'file_size_bytes must be an integer.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        loanObj = LoanApplication.objects.get(loan_id=request.data.get('loanID'))
        enforce_storage_limit_for_loan(loanObj, file_size_bytes)
        credit_usage = calculate_document_credit_cost(
            file_url=file_url,
            file_format=format,
            file_name=name,
        )
        enforce_document_credit_limit_for_user(
            request.user,
            credit_usage["credits"],
            action_label='Document processing',
        )
        
        # Call FastAPI service first to create the ProcessingTask
        fastapi_payload = {
            "file_url": file_url,
            "user_id": request.user.id,
            "async_processing": True,
            "file_format": format,
            "document_type": None,
            "options": {}
        }
        
        with httpx.Client(timeout=60.0) as client:
            headers = {
                'Authorization': f'Bearer {settings.FASTAPI_AUTH_TOKEN}',
                'Content-Type': 'application/json'
            }
            response = client.post(
                f"{settings.FASTAPI_SERVICE_URL}/process",
                json=fastapi_payload,
                headers=headers
            )
            response.raise_for_status()
            
        result = response.json()
        task_ids = result.get('task_ids')
        documents = result.get('documents') or []
        upload_batch_id, upload_batch_size = _resolve_upload_batch_metadata(
            request.data.get('upload_batch_id'),
            request.data.get('upload_batch_size'),
            len(documents) if documents else 1,
        )
        if task_ids:
            file_ids = []
            for idx, task_id in enumerate(task_ids):
                processing_task = _get_processing_task_with_retry(task_id)
                if not processing_task:
                    logger.error(f"ProcessingTask {task_id} not found after FastAPI call")
                    return Response(
                        {'error': 'Processing task creation failed'},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR
                    )

                page_range = None
                if idx < len(documents):
                    page_range = documents[idx].get('page_range')

                suffix = ""
                notes = None
                if page_range:
                    start = page_range.get('start')
                    end = page_range.get('end')
                    if start and end:
                        suffix = f" (pages {start}-{end})"
                        notes = f"Split from merged PDF: pages {start}-{end}"
                    else:
                        notes = "Split from merged PDF"

                with transaction.atomic():
                    uploaded_file = UploadedFile.objects.create(
                        host=request.user,
                        name=f"{name}{suffix}",
                        file=file_url,
                        status='processing',
                        loan_application=loanObj,
                        task=processing_task,
                        notes=notes,
                        upload_batch_id=upload_batch_id,
                        upload_batch_size=upload_batch_size,
                        batch_notified=False,
                    )
                file_ids.append(uploaded_file.id)

                poll_processing_task.apply_async(
                    args=[task_id, uploaded_file.id],
                    countdown=5
                )

            return Response(
                {
                    'task_ids': task_ids,
                    'file_ids': file_ids,
                    'documents': documents,
                    'upload_batch_id': upload_batch_id,
                },
                status=status.HTTP_200_OK
            )

        task_id = result.get('task_id')
        if not task_id:
            logger.error("FastAPI response missing task_id")
            return Response(
                {'error': 'Processing task creation failed'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        # Get the ProcessingTask that FastAPI created (handle eventual consistency)
        processing_task = _get_processing_task_with_retry(task_id)
        if not processing_task:
            logger.error(f"ProcessingTask {task_id} not found after FastAPI call")
            return Response(
                {'error': 'Processing task creation failed'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        
        # Create UploadedFile linked to the ProcessingTask
        with transaction.atomic():
            uploaded_file = UploadedFile.objects.create(
                host=request.user,
                name=name,
                file=file_url,
                file_size_bytes=file_size_bytes,
                status='processing',
                loan_application=loanObj,
                task=processing_task,  # Link to the ProcessingTask
                upload_batch_id=upload_batch_id,
                upload_batch_size=upload_batch_size,
                batch_notified=False,
            )
            record_uploaded_file_storage(uploaded_file)
            consume_document_credits_for_user(
                request.user,
                credit_usage["credits"],
                action_label='Document processing',
            )

        # Start polling using Celery task with a small initial delay
        poll_processing_task.apply_async(
            args=[task_id, uploaded_file.id],
            countdown=5  # Wait 5 seconds before first poll
        )
        
        return Response(
            {
                'task_id': task_id, 
                'file_id': uploaded_file.id,
                'upload_batch_id': upload_batch_id,
            },
            status=status.HTTP_200_OK
        )
        
    except LoanApplication.DoesNotExist:
        return Response(
            {'error': 'Loan application not found'},
            status=status.HTTP_404_NOT_FOUND
        )
    except DocumentCreditCalculationError as exc:
        return Response(
            {'error': 'Unable to determine document credits', 'detail': str(exc)},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    except PlanUsageLimitError as exc:
        return Response(exc.as_response_payload(), status=status.HTTP_403_FORBIDDEN)
    except httpx.HTTPError as e:
        logger.error(f"FastAPI service error: {str(e)}")
        return Response(
            {'error': 'Document processing service unavailable'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    except Exception as e:
        logger.error(f"Unexpected error in loan_doc_upload_register: {str(e)}")
        return Response(
            {'error': 'Internal server error'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_upload_batch(request):
    upload_batch_id = str(request.data.get('upload_batch_id') or '').strip()
    upload_batch_size = request.data.get('upload_batch_size')

    if not upload_batch_id:
        return Response(
            {'error': 'upload_batch_id is required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        upload_batch_size = int(upload_batch_size)
    except (TypeError, ValueError):
        return Response(
            {'error': 'upload_batch_size must be a positive integer'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if upload_batch_size < 1:
        return Response(
            {'error': 'upload_batch_size must be a positive integer'},
            status=status.HTTP_400_BAD_REQUEST
        )

    files_qs = UploadedFile.objects.filter(
        upload_batch_id=upload_batch_id,
    ).filter(
        Q(host=request.user)
        | Q(loan_application__user=request.user)
        | Q(loan_application__user__referred_by=request.user)
    ).distinct()

    files = list(files_qs)
    if not files:
        return Response(
            {'error': 'Upload batch not found'},
            status=status.HTTP_404_NOT_FOUND
        )

    files_qs.update(upload_batch_size=upload_batch_size)
    files[0].upload_batch_size = upload_batch_size

    from accounts.notification_service import finalize_upload_batch_notification
    finalize_upload_batch_notification(files[0])

    return Response(
        {
            'upload_batch_id': upload_batch_id,
            'upload_batch_size': upload_batch_size,
            'updated_files': len(files),
        },
        status=status.HTTP_200_OK
    )

# Handle re-processing for file from processing-history page.
@transaction.non_atomic_requests
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def reprocess_file(request):
    file_id = request.data.get('fileID')
    format = request.data.get('type')
    
    if not file_id:
        return Response({"error": "fileID parameter is required"}, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        uploaded_file = UploadedFile.objects.get(id=file_id)
        # Check if the current user is the owner of the file
        # if uploaded_file.host != request.user:
        #     return Response({"error": "You don't have permission to access this file"}, status=403)    
        credit_usage = calculate_document_credit_cost(
            file_url=uploaded_file.file,
            file_format=_infer_registered_file_format(uploaded_file.name),
            file_name=uploaded_file.name,
        )
        enforce_document_credit_limit_for_user(
            request.user,
            credit_usage["credits"],
            action_label='Document reprocessing',
        )
    
    # Update file status to pending for reprocessing
        with transaction.atomic():
            uploaded_file.status = 'pending'
            uploaded_file.upload_batch_id = uuid.uuid4().hex
            uploaded_file.batch_notified = False
            uploaded_file.save()
        
        # Call FastAPI service - same as initial processing
        fastapi_payload = {
            "file_url": uploaded_file.file,
            "user_id": request.user.id,
            "async_processing": True,
            "file_format": format,
            "document_type": uploaded_file.document_type.name if uploaded_file.document_type else None,
            "options": {}
        }
        
        with httpx.Client(timeout=60.0) as client:
            headers = {
                'Authorization': f'Bearer {settings.FASTAPI_AUTH_TOKEN}',
                'Content-Type': 'application/json'
            }
            response = client.post(
                f"{settings.FASTAPI_SERVICE_URL}/process",
                json=fastapi_payload,
                headers=headers
            )
            response.raise_for_status()
            
        result = response.json()
        task_id = result.get('task_id')
        
        # Get the new ProcessingTask that FastAPI created (handle eventual consistency)
        new_processing_task = _get_processing_task_with_retry(task_id)
        if not new_processing_task:
            logger.error(f"ProcessingTask {task_id} not found after FastAPI call")
            # Revert status change
            uploaded_file.status = 'error'
            uploaded_file.save()
            return Response(
                {'error': 'Processing task creation failed'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        # Update the uploaded_file to link to the new ProcessingTask
        with transaction.atomic():
            consume_document_credits_for_user(
                request.user,
                credit_usage["credits"],
                action_label='Document reprocessing',
            )
            uploaded_file.task = new_processing_task
            uploaded_file.save()
        
        return Response(
            {
                'task_id': task_id, 
                'file_id': uploaded_file.id
            },
            status=status.HTTP_200_OK
        )
        
    except UploadedFile.DoesNotExist:
        return Response(
            {"error": "File not found"}, 
            status=status.HTTP_404_NOT_FOUND
        )
    except DocumentCreditCalculationError as exc:
        if 'uploaded_file' in locals():
            uploaded_file.status = 'error'
            uploaded_file.save(update_fields=['status'])
        return Response(
            {'error': 'Unable to determine document credits', 'detail': str(exc)},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    except PlanUsageLimitError as exc:
        if 'uploaded_file' in locals():
            uploaded_file.status = 'error'
            uploaded_file.save(update_fields=['status'])
        return Response(exc.as_response_payload(), status=status.HTTP_403_FORBIDDEN)
    except httpx.HTTPError as e:
        logger.error(f"FastAPI service error during reprocessing: {str(e)}")
        # Revert status change if FastAPI call failed
        if 'uploaded_file' in locals():
            uploaded_file.status = 'error'
            uploaded_file.save()
        return Response(
            {'error': 'Document processing service unavailable'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    except Exception as e:
        logger.error(f"Unexpected error in reprocess_file: {str(e)}")
        # Revert status change
        if 'uploaded_file' in locals():
            uploaded_file.status = 'error'
            uploaded_file.save()
        return Response(
            {'error': 'Internal server error'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )
    
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_file(request, file_id):
    if not file_id:
        return Response({"error": "fileID parameter is required"}, status=400)
    
    try:
        uploaded_file = UploadedFile.objects.get(id=file_id)
        
        # Delete the actual file from storage
        
        # Delete the database record
        uploaded_file.delete()
        release_uploaded_file_storage(uploaded_file)
        
        return Response({"message": "File deleted successfully"}, status=204)  # 204 No Content for successful DELETE
    
    except UploadedFile.DoesNotExist:
        return Response({"error": "File not found"}, status=404)
    
    except Exception as e:
        return Response({"error": "An error occurred while deleting the file"}, status=500)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def bulk_delete_files(request):
    file_ids = request.data.get('file_ids', [])
    
    if not file_ids:
        return Response({"error": "file_ids parameter is required"}, status=400)
    
    try:
        # Get all files that belong to the user and match the provided IDs
        files_to_delete = UploadedFile.objects.filter(
            id__in=file_ids,
            # host=request.user
        )
        
        # Get count of files that will be deleted
        files_count = files_to_delete.count()
        deleted_files = list(files_to_delete)
        
        if files_count == 0:
            return Response({"error": "No files found to delete"}, status=404)
        
        # Delete the files
        files_to_delete.delete()
        affected_client_ids = {
            resolve_client_id_for_file(file_obj)
            for file_obj in deleted_files
            if resolve_client_id_for_file(file_obj)
        }
        for client_id in affected_client_ids:
            sync_usage_for_client_id(client_id)
        
        return Response({
            "message": f"Successfully deleted {files_count} files",
            "deleted_count": files_count
        }, status=200)
    
    except Exception as e:
        return Response({
            "error": "An error occurred while deleting files",
            "details": str(e)
        }, status=500)

class StatusCheckThrottle(UserRateThrottle):
    rate = '50/minute'  # Adjust as needed

@api_view(['GET'])
@permission_classes([IsAuthenticated])
# @throttle_classes([StatusCheckThrottle])
def check_status(request, task_id):
    """
    Check the validation status of a processing task.
    
    Args:
        task_id: The ID of the processing task to check
        
    Returns:
        JSON response with task status and relevant data
    """
    try:
        # Get the task, ensuring it belongs to the authenticated user (optional security check)
        task = ProcessingTask.objects.get(id=task_id)
        
        # Optional: Ensure user owns this task
        # if task.user != request.user:
        #     return Response(
        #         {'error': 'Task not found'}, 
        #         status=status.HTTP_404_NOT_FOUND
        #     )
        
        # Prepare response data
        response_data = {
            'status': task.status,
        }

        if task.doc_type:
            document_type = _get_document_type_for_label(task.doc_type)
            categories_data = []
            if document_type:
                categories_data = [
                    {'name': category.name, 'icon': category.icon}
                    for category in document_type.category.all()
                ]

            response_data.update({
                'document_type': task.doc_type,
                'document_category': categories_data,
                'unsupported': _normalize_doc_type_label(task.doc_type) == 'other' or len(categories_data) == 0
            })
        
        return Response(response_data, status=status.HTTP_200_OK)
        
    except ProcessingTask.DoesNotExist:
        return Response(
            {'error': 'Task not found'}, 
            status=status.HTTP_404_NOT_FOUND
        )
    except Exception as e:
        return Response(
            {'error': 'Internal server error'}, 
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )    

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_unsupported_ticket(request):
    file_id = request.data.get('file_id')
    reason = request.data.get('reason', '')

    if not file_id:
        return Response({"error": "file_id parameter is required"}, status=status.HTTP_400_BAD_REQUEST)

    uploaded_file = get_object_or_404(UploadedFile, id=file_id)

    has_admin_role = request.user.roles.filter(name__in=['dokrunch_admin', 'client_admin', 'loan_officer']).exists()
    is_file_host = uploaded_file.host == request.user
    is_loan_applicant = uploaded_file.loan_application and uploaded_file.loan_application.user == request.user

    if not (has_admin_role or is_file_host or is_loan_applicant):
        return Response({"error": "You don't have permission to access this file"}, status=status.HTTP_403_FORBIDDEN)

    doc_type = ''
    if uploaded_file.document_type:
        doc_type = uploaded_file.document_type.name
    elif uploaded_file.task and uploaded_file.task.doc_type:
        doc_type = uploaded_file.task.doc_type

    ticket, created = UnsupportedDocumentTicket.objects.get_or_create(
        uploaded_file=uploaded_file,
        created_by=request.user,
        defaults={
            'doc_type': doc_type,
            'reason': reason or ''
        }
    )

    updates = {}
    if doc_type and not ticket.doc_type:
        updates['doc_type'] = doc_type
    if reason and not ticket.reason:
        updates['reason'] = reason
    if updates:
        for key, value in updates.items():
            setattr(ticket, key, value)
        ticket.save(update_fields=list(updates.keys()))

    return Response(
        {
            'ticket_id': ticket.id,
            'created': created,
            'status': ticket.status
        },
        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
    )

# Get results of a specific document uploaded by that user.
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_results(request):
    file_id = request.query_params.get('fileID')
    if not file_id:
        return Response({"error": "fileID parameter is required"}, status=400)

    try:
        uploaded_file = UploadedFile.objects.select_related(
            'document_type',
            'extracted',
            'loan_application'
        ).prefetch_related(
            'logs', 'document_type__category'
        ).get(id=file_id)

        # Ideally, showuld check active role of the user.
        has_admin_role = request.user.roles.filter(name__in=['dokrunch_admin', 'client_admin', 'loan_officer']).exists()
        is_file_host = uploaded_file.host == request.user
        is_loan_applicant = uploaded_file.loan_application and uploaded_file.loan_application.user == request.user
        
        if not (has_admin_role or is_file_host or is_loan_applicant):
            return Response({"error": "You don't have permission to access this file"}, status=403)

        # Since we're already fetching logs with prefetch_related, use the related manager directly
        logs = list(uploaded_file.logs.order_by('-timestamp').values())
        
        extracted_data = None
        if hasattr(uploaded_file, 'extracted') and uploaded_file.extracted:
            extracted_data = ExtractedDataSerializer(uploaded_file.extracted).data
        
        # Safely get document type related data
        document_type_name = None
        categories_data = []
        schema_data = None

        if uploaded_file.document_type:
            document_type_name = uploaded_file.document_type.name
            schema_data = uploaded_file.document_type.schema
            
             # Get all categories for this document type
            categories = uploaded_file.document_type.category.all()
            categories_data = [
                {
                    'name': category.name,
                    'icon': category.icon
                }
                for category in categories
            ]
        
        # Return all file-related fields
        return Response({
            "id": uploaded_file.id,
            "name": uploaded_file.name,
            "category": categories_data,
            "file": uploaded_file.file,
            "uploaded_at": uploaded_file.uploaded_at,
            "updated": uploaded_file.updated,
            "document_type": document_type_name,
            "status": uploaded_file.status,
            "notes": uploaded_file.notes,
            "validated_status": uploaded_file.validated_status,
            "schema": schema_data,
            "extracted_data": extracted_data,
            "extraction_logs": list(logs)
        }, status=status.HTTP_200_OK)
        
    except UploadedFile.DoesNotExist:
        return Response({"error": "File not found"}, status=404)

    except Exception as e:
        return Response({"error": str(e)}, status=500)

# Get all documents uploaded by a user.
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_docs(request):
    user = request.user
    user_roles = set(user.roles.values_list('name', flat=True))
    queryset = UploadedFile.objects.all().prefetch_related('logs')\
        .select_related('document_type', 'extracted', 'loan_application')\
        .prefetch_related('logs', 'document_type__category')

    if 'dokrunch_admin' in user_roles:
        pass
    elif 'client_admin' in user_roles:
        client_id = getattr(user, 'client_id', None)
        if client_id:
            loan_queryset = LoanApplication.objects.filter(
                Q(user__client_id=client_id) |
                Q(user__referred_by__client_id=client_id) |
                Q(created_by__client_id=client_id)
            ).distinct()
            queryset = queryset.filter(
                Q(loan_application__in=loan_queryset) |
                Q(host__client_id=client_id)
            ).distinct()
        else:
            queryset = queryset.filter(
                Q(host=user) |
                Q(loan_application__user=user)
            ).distinct()
    elif 'loan_officer' in user_roles:
        queryset = queryset.filter(
            Q(host=user) |
            Q(loan_application__user__referred_by=user) |
            Q(loan_application__created_by=user)
        ).distinct()
    else:
        queryset = queryset.filter(
            Q(host=user) |
            Q(loan_application__user=user)
        ).distinct()
        
    serializer = UploadedFileSerializer(queryset, many=True)
    return Response(serializer.data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_document_status(request):
    file_id = request.data.get('file_id')
    notes = request.data.get('notes')
    status = request.data.get('status')
    
    if not file_id:
        return Response({"error": "fileID parameter is required"}, status=400)
    
    if not status:
        return Response({"error": "status parameter is required"}, status=400)
    
    if not notes and status == 'rejected':
        return Response({"error": "notes parameter is required when status is rejected"}, status=400)
    
    try:
        uploaded_file = UploadedFile.objects.get(id=file_id)
        uploaded_file.validated_status = status
        uploaded_file.notes = notes
        uploaded_file.save()
        if status in ['approved', 'rejected']:
            _trigger_docs_rollup_event(uploaded_file, notes=notes)
        
        return Response(status=200)
        
    except UploadedFile.DoesNotExist:
        return Response({"error": "File not found"}, status=404)
    
    except Exception as e:
        logger.error(f"Error updating document status for file {file_id}: {str(e)}")
        return Response({"error": "An error occurred while updating document status"}, status=500)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def bulk_update_document_status(request):
    file_ids = request.data.get('file_ids')
    status = request.data.get('status')
    notes = request.data.get('notes')
    
    if not file_ids:
        return Response({"error": "file_ids parameter is required"}, status=400)
    
    if not status:
        return Response({"error": "status parameter is required"}, status=400)
    
    if not notes and status == 'rejected':
        return Response({"error": "notes parameter is required when status is rejected"}, status=400)
    
    try:
        for file_id in file_ids:
            uploaded_file = UploadedFile.objects.get(id=file_id)
            uploaded_file.validated_status = status
            uploaded_file.notes = notes
            uploaded_file.save()
            if status in ['approved', 'rejected']:
                _trigger_docs_rollup_event(uploaded_file, notes=notes)
            
        return Response(status=200)
    
    except Exception as e:
        logger.error(f"Error bulk updating document status for files {file_ids}: {str(e)}")
        return Response({"error": "An error occurred while bulk updating document status"}, status=500)
    

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_raw_data(request):
    file_id = request.data.get('fileID')
    changed_values = request.data.get('changedValues')
    
    if not file_id:
        return Response({"error": "fileID parameter is required"}, status=400)
    
    try:
        uploaded_file = UploadedFile.objects.get(id=file_id)
        
        if not uploaded_file.extracted:
            return Response({"error": "No extracted data found for this file"}, status=400)
        
        # Get the ExtractedData instance directly
        extracted_data_instance = uploaded_file.extracted
        
        # Update the validated_data field with the changed values
        if changed_values:
            extracted_data_instance.validated_data = changed_values
            extracted_data_instance.save()
        
        # Trigger revalidation with already fetched objects
        revalidate_results(uploaded_file, extracted_data_instance)
        
        return Response(status=200)
    
    except UploadedFile.DoesNotExist:
        return Response({"error": "File not found"}, status=404)
    
    except Exception as e:
        logger.error(f"Error updating raw data for file {file_id}: {str(e)}")
        return Response({"error": "An error occurred while updating raw data"}, status=500)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def revalidate_file(request):
    file_id = request.data.get('fileID')
    
    if not file_id:
        return Response({"error": "fileID parameter is required"}, status=400)
    
    try:
        uploaded_file = UploadedFile.objects.get(id=file_id)
        
        if not uploaded_file.extracted:
            return Response({"error": "No extracted data found for this file"}, status=400)
        
        # Get the extracted data instance
        extracted_data_instance = uploaded_file.extracted
        
        # Trigger revalidation with already fetched objects
        revalidate_results(uploaded_file, extracted_data_instance)

        return Response(status=200)

    except UploadedFile.DoesNotExist:
        return Response({"error": "File not found"}, status=404)
    
    except Exception as e:
        logger.error(f"Error revalidating file {file_id}: {str(e)}")
        return Response({"error": "An error occurred while revalidating the file"}, status=500)

def revalidate_results(uploaded_file, extracted_data):
    """
    Revalidate the results of an uploaded file.
    This function is used to re-validate the extracted data against the schema.
    
    Args:
        uploaded_file: UploadedFile instance
        extracted_data: ExtractedData instance
    """
    try:
        # Set status to processing (outside transaction to give immediate feedback)
        uploaded_file.status = 'processing'  
        uploaded_file.save()

        # Use transaction for the main revalidation work
        with transaction.atomic():
            # Re-validate the results
            validation_errors = []
            schema = uploaded_file.document_type.schema
            result = extracted_data.validated_data  # Use the existing validated data
            
            if schema and result:
                result, validation_errors = validate_results(result, schema)
            
            # Update the extracted data with new validation results
            extracted_data.validated_data = result
            extracted_data.validation_errors = validation_errors
            extracted_data.save()

            uploaded_file.status = 'completed'  # Set status to completed after revalidation
            uploaded_file.save()
            _trigger_event_for_file(
                uploaded_file,
                'data_processed',
                context=_build_notification_context_for_file(
                    uploaded_file,
                    extra={'issue_count': len(validation_errors)},
                ),
            )
            if has_cross_document_discrepancy(validation_errors):
                _trigger_event_for_file(
                    uploaded_file,
                    'validation_failed',
                    context=_build_notification_context_for_file(
                        uploaded_file,
                        extra={'issue_count': len(validation_errors)},
                    ),
                )
            else:
                _trigger_event_for_file(
                    uploaded_file,
                    'validation_passed',
                    context=_build_notification_context_for_file(uploaded_file),
                )

        return {"status": "completed", "file_id": uploaded_file.id}
    
    except Exception as e:
        error_msg = str(e)
        
        # Set status to error
        try:
            uploaded_file.status = 'error'
            uploaded_file.save()
        except:
            pass  # Don't let status update failure mask the original error
        
        return {"status": "error", "file_id": uploaded_file.id, "error": error_msg}

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_categories(request):
    try:
        # Get all document categories
        categories = DocumentCategory.objects.all().order_by('name')
        
        # Format the response data
        categories_data = []
        for category in categories:
            categories_data.append({
                'name': category.name,
                'icon': category.icon
            })
        
        return Response({'categories': categories_data}, status=status.HTTP_200_OK)
        
    except Exception as e:
        return Response({
            'error': f'An error occurred: {str(e)}'
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def assign_category(request):
    file_id = request.data.get('file_id')
    category_name = request.data.get('category')
    
    # Validate required fields
    if not file_id:
        return Response({
            'error': 'file_id is required'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    if not category_name:
        return Response({
            'error': 'category is required'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        # Get the file object
        file_obj = get_object_or_404(UploadedFile, id=file_id)
        
        # Optional: Check if user has permission to modify this file
        # You might want to add ownership/permission checks here
        # if file_obj.user != request.user:
        #     return Response({'error': 'Permission denied'}, status=status.HTTP_403_FORBIDDEN)
        
        # Get the document category
        try:
            document_category = DocumentCategory.objects.get(name=category_name)
        except DocumentCategory.DoesNotExist:
            return Response({
                'error': f'Document category "{category_name}" not found'
            }, status=status.HTTP_404_NOT_FOUND)
        
        # Get the first document type associated with this category
        document_type = document_category.document_types.first()
        
        if not document_type:
            return Response({
                'error': f'No document types found for category "{category_name}"'
            }, status=status.HTTP_404_NOT_FOUND)
        
        # Update the file's document type
        file_obj.document_type = document_type
        file_obj.save()
        
        return Response({
            'message': 'Category assigned successfully',
            'file_id': file_id,
            'category': category_name,
            'document_type': document_type.name,
            'success': True
        }, status=status.HTTP_200_OK)
        
    except UploadedFile.DoesNotExist:
        return Response({
            'error': f'File with id {file_id} not found'
        }, status=status.HTTP_404_NOT_FOUND)
    
    except Exception as e:
        return Response({
            'error': f'An error occurred: {str(e)}'
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
