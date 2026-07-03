from core.models import UploadedFile, ProcessingTask
from celery import shared_task
from celery.exceptions import Retry, MaxRetriesExceededError
from .loan_processing import process_loan_data, loan_data_error
from accounts.notification_service import finalize_upload_batch_notification
from ..models import LoanApplication
from ..utils.identity_matching import (
    normalize_identity_name,
    file_matches_changed_identities,
)

import logging

logger = logging.getLogger('loan_application')

@shared_task(bind=True, max_retries=3)
def reprocess_processing_task(self, processing_task_id):
    """
    Re-run loan data processing for an existing ProcessingTask.
    """
    try:
        processing_task = ProcessingTask.objects.get(id=processing_task_id)
    except ProcessingTask.DoesNotExist:
        logger.error(f"ProcessingTask {processing_task_id} not found for reprocessing")
        return f"ProcessingTask {processing_task_id} not found"

    try:
        process_loan_data(processing_task)
        return f"Reprocessed task {processing_task_id}"
    except Exception as e:
        logger.error(f"Error reprocessing task {processing_task_id}: {e}")
        raise


@shared_task(bind=True, max_retries=3)
def reprocess_identity_changes(self, loan_id, changed_names, file_ids=None):
    """
    Determine which files are impacted by identity changes and reprocess them in the background.
    """
    if not changed_names:
        return "No identity changes to process"

    try:
        loan = LoanApplication.objects.get(id=loan_id)
    except LoanApplication.DoesNotExist:
        logger.error(f"LoanApplication {loan_id} not found for identity reprocessing")
        return f"LoanApplication {loan_id} not found"

    normalized_changed = {
        normalize_identity_name(name)
        for name in changed_names
        if name
    }
    normalized_changed = {name for name in normalized_changed if name}
    if not normalized_changed:
        return "No valid identity changes to process"

    identity_name_by_id = {
        identity.id: normalize_identity_name(identity.name)
        for identity in loan.identities.all()
        if identity.name
    }

    if file_ids:
        normalized_ids = [fid for fid in file_ids if fid]
        uploaded_files = UploadedFile.objects.filter(
            loan_application=loan,
            id__in=normalized_ids,
            task__isnull=False,
            document_type__isnull=False
        ).exclude(
            document_type__name__iexact='other'
        ).select_related(
            'document_type',
            'task',
            'extracted'
        ).prefetch_related('identities')
    else:
        uploaded_files = UploadedFile.objects.filter(
            loan_application=loan,
            task__isnull=False,
            document_type__isnull=False
        ).exclude(
            document_type__name__iexact='other'
        ).select_related(
            'document_type',
            'task',
            'extracted'
        ).prefetch_related('identities')

    queued = 0
    for uploaded_file in uploaded_files:
        try:
            if not file_ids:
                if not file_matches_changed_identities(
                    uploaded_file,
                    normalized_changed,
                    identity_name_by_id
                ):
                    continue

            processing_task = uploaded_file.task
            if not processing_task:
                continue

            processing_task.status = 'completed'
            processing_task.save(update_fields=['status'])
            reprocess_processing_task.delay(processing_task.id)
            queued += 1
        except Exception as e:
            logger.error(f"Failed to queue reprocess for file {uploaded_file.id}: {e}")

    return f"Queued {queued} files for identity reprocessing"

@shared_task(bind=True, max_retries=60)
def poll_processing_task(self, task_id, uploaded_file_id, poll_interval=5):
    """
    Simplified Celery task to poll processing task status.
    """
    try:
        try:
            processing_task = ProcessingTask.objects.get(id=task_id)
        except ProcessingTask.DoesNotExist:
            logger.error(f"ProcessingTask {task_id} not found during polling - stopping polling")
            _update_uploaded_file_status(uploaded_file_id, 'error')
            return f"ProcessingTask {task_id} not found - polling stopped"
        
        # Handle different statuses
        if processing_task.status == 'completed':
            process_loan_data(processing_task)
            return f"Task {task_id} completed and handed over to validation"
            
        elif processing_task.status == 'validating':
            return f"Task {task_id} is validating - polling stopped"
            
        elif processing_task.status == 'validated':
            _update_uploaded_file_status(uploaded_file_id, 'completed')
            return f"Task {task_id} is already validated"
            
        elif processing_task.status == 'failed':
            logger.error(f"Task {task_id} failed, triggering failure tasks")
            error_message = getattr(processing_task, 'error_message', 'Processing failed')
            loan_data_error(processing_task, error_message)
            _update_uploaded_file_status(uploaded_file_id, 'failed')
            return f"Task {task_id} failed"
            
        elif processing_task.status in ['processing', 'pending']:
            # Continue polling by retrying
            if self.request.retries >= self.max_retries:
                _update_uploaded_file_status(uploaded_file_id, 'timeout')
                return f"Task {task_id} polling timed out"
            retry_delay = min(poll_interval * (2 ** self.request.retries), 60)
            logger.debug(f"Task {task_id} still {processing_task.status}, retrying in {retry_delay} seconds")
            self.retry(countdown=retry_delay)
            
        else:
            logger.warning(f"Unknown task status: {processing_task.status} for task {task_id}")
            # Retry for unknown status as well
            self.retry(countdown=poll_interval)
                
    except MaxRetriesExceededError:
        _update_uploaded_file_status(uploaded_file_id, 'timeout')
        return f"Task {task_id} polling timed out"
    except Retry:
        raise
    except Exception as e:
        logger.error(f"Error during polling for task {task_id}: {str(e)}")
        _update_uploaded_file_status(uploaded_file_id, 'error')
        raise


def _update_uploaded_file_status(uploaded_file_id: int, status: str):
    """
    Helper to update UploadedFile status with error handling.
    """
    try:
        uploaded_file = UploadedFile.objects.get(id=uploaded_file_id)
        uploaded_file.status = status
        uploaded_file.save()
        if status in ['completed', 'failed', 'error', 'timeout']:
            finalize_upload_batch_notification(uploaded_file)
        logger.info(f"Updated UploadedFile {uploaded_file_id} status to {status}")
    except UploadedFile.DoesNotExist:
        logger.error(f"UploadedFile {uploaded_file_id} not found when updating status to {status}")


@shared_task
def cleanup_old_polling_tasks():
    """
    Cleanup task to log failed tasks.
    """
    try:
        failed_processing_tasks = ProcessingTask.objects.filter(status='failed')
        failed_uploaded_files = UploadedFile.objects.filter(status__in=['failed', 'error', 'timeout'])
        
        logger.info(f"Found {failed_processing_tasks.count()} failed ProcessingTasks")
        for task in failed_processing_tasks:
            logger.info(f"Failed ProcessingTask ID: {task.id}, Error: {getattr(task, 'error_message', 'No error message')}")
            
        logger.info(f"Found {failed_uploaded_files.count()} failed UploadedFiles")
        for file in failed_uploaded_files:
            logger.info(f"Failed UploadedFile ID: {file.id}, Status: {file.status}")
        
        return f"Logged {failed_processing_tasks.count()} failed processing tasks and {failed_uploaded_files.count()} failed uploaded files"
        
    except Exception as e:
        logger.error(f"Error in cleanup task: {str(e)}")
        raise
