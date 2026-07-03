from celery.signals import task_success, task_failure, task_revoked, task_retry
from django.core.cache import cache
from celery import states
import logging

logger = logging.getLogger(__name__)

CACHE_TIMEOUT = 3600  # 1 hour

def safe_cache_operation(func, *args, **kwargs):
    """
    Safely execute cache operations with error handling
    """
    try:
        return func(*args, **kwargs)
    except Exception as e:
        logger.error(f"Cache operation failed: {str(e)}")
        return None

def update_task_cache(task_id, status_data, progress_data=None):
    """
    Centralized function to update task cache consistently
    """
    cache_updates = {
        f"task_status_{task_id}": status_data
    }
    
    if progress_data:
        cache_updates[f"task_progress_{task_id}"] = progress_data
    
    safe_cache_operation(cache.set_many, cache_updates, timeout=CACHE_TIMEOUT)

# ===== ANALYZE LOAN DOC TASK SIGNALS =====

@task_success.connect(sender='core.tasks.analyze_loan_doc')
def handle_analyze_loan_doc_success(sender=None, **kwargs):
    """
    Handle successful completion of analyze_loan_doc task
    """
    task_id = kwargs.get('task_id')
    result = kwargs.get('result', {})
    
    if not task_id:
        logger.warning("analyze_loan_doc success signal received without task_id")
        return
    
    # Get current progress info or use defaults
    progress_cache_key = f"task_progress_{task_id}"
    progress_info = safe_cache_operation(
        cache.get, 
        progress_cache_key, 
        {"progress": 100, "step": "Completed"}
    ) or {"progress": 100, "step": "Completed"}
    
    # Prepare status data
    status_data = {
        "status": states.SUCCESS,
        "result": result,
        "progress": progress_info.get("progress", 100),
        "step": progress_info.get("step", "Completed"),
        "file_id": result.get("file_id") if isinstance(result, dict) else None,
        "error": None  # Clear any previous errors
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.info(f"analyze_loan_doc task {task_id} completed successfully")

@task_failure.connect(sender='core.tasks.analyze_loan_doc')
def handle_analyze_loan_doc_failure(sender=None, **kwargs):
    """
    Handle task failure for analyze_loan_doc
    """
    task_id = kwargs.get('task_id')
    exception = kwargs.get('exception')
    traceback = kwargs.get('traceback')
    
    if not task_id:
        logger.warning("analyze_loan_doc failure signal received without task_id")
        return
    
    error_message = str(exception) if exception else "Unknown error occurred"
    
    # Get current progress to preserve step information
    progress_cache_key = f"task_progress_{task_id}"
    progress_info = safe_cache_operation(
        cache.get, 
        progress_cache_key, 
        {"progress": 0, "step": "Failed"}
    ) or {"progress": 0, "step": "Failed"}
    
    status_data = {
        "status": states.FAILURE,
        "error": error_message,
        "progress": progress_info.get("progress", 0),
        "step": f"Failed: {progress_info.get('step', 'Unknown step')}",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.error(f"analyze_loan_doc task {task_id} failed: {error_message}")
    if traceback:
        logger.error(f"analyze_loan_doc task {task_id} traceback: {traceback}")

@task_revoked.connect(sender='core.tasks.analyze_loan_doc')
def handle_analyze_loan_doc_revoked(sender=None, **kwargs):
    """
    Handle task revocation (cancellation) for analyze_loan_doc
    """
    request = kwargs.get('request')
    task_id = request.id if request else kwargs.get('task_id')
    terminated = kwargs.get('terminated', False)
    signum = kwargs.get('signum', None)
    
    if not task_id:
        logger.warning("analyze_loan_doc revoked signal received without task_id")
        return
    
    # Determine cancellation reason
    if terminated:
        reason = f"Task was terminated (signal: {signum})" if signum else "Task was terminated"
    else:
        reason = "Task was cancelled"
    
    status_data = {
        "status": states.REVOKED,
        "error": reason,
        "progress": 0,
        "step": "Cancelled",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.warning(f"analyze_loan_doc task {task_id} revoked: {reason}")

@task_retry.connect(sender='core.tasks.analyze_loan_doc')
def handle_analyze_loan_doc_retry(sender=None, **kwargs):
    """
    Handle task retry for analyze_loan_doc
    """
    task_id = kwargs.get('task_id')
    exception = kwargs.get('exception')
    retry_count = kwargs.get('retries', 0)
    
    if not task_id:
        logger.warning("analyze_loan_doc retry signal received without task_id")
        return
    
    # Get current progress info
    progress_cache_key = f"task_progress_{task_id}"
    progress_info = safe_cache_operation(
        cache.get, 
        progress_cache_key, 
        {"progress": 0, "step": "Retrying"}
    ) or {"progress": 0, "step": "Retrying"}
    
    status_data = {
        "status": states.RETRY,
        "error": f"Retry {retry_count + 1}: {str(exception) if exception else 'Retrying task'}",
        "progress": progress_info.get("progress", 0),
        "step": f"Retrying ({retry_count + 1}): {progress_info.get('step', 'Unknown step')}",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.info(f"analyze_loan_doc task {task_id} retry {retry_count + 1}: {str(exception) if exception else 'Unknown reason'}")

# ===== REVALIDATE RESULTS TASK SIGNALS =====

@task_success.connect(sender='core.tasks.revalidate_results')
def handle_revalidate_results_success(sender=None, **kwargs):
    """
    Handle successful completion of revalidate_results task
    """
    task_id = kwargs.get('task_id')
    result = kwargs.get('result', {})
    
    if not task_id:
        logger.warning("revalidate_results success signal received without task_id")
        return
    
    status_data = {
        "status": states.SUCCESS,
        "result": result,
        "progress": 100,
        "step": "Revalidation completed",
        "file_id": result.get("file_id") if isinstance(result, dict) else None,
        "error": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.info(f"revalidate_results task {task_id} completed successfully")

@task_failure.connect(sender='core.tasks.revalidate_results')
def handle_revalidate_results_failure(sender=None, **kwargs):
    """
    Handle task failure for revalidate_results
    """
    task_id = kwargs.get('task_id')
    exception = kwargs.get('exception')
    traceback = kwargs.get('traceback')
    
    if not task_id:
        logger.warning("revalidate_results failure signal received without task_id")
        return
    
    error_message = str(exception) if exception else "Unknown error occurred"
    
    status_data = {
        "status": states.FAILURE,
        "error": error_message,
        "progress": 0,
        "step": "Revalidation failed",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.error(f"revalidate_results task {task_id} failed: {error_message}")
    if traceback:
        logger.error(f"revalidate_results task {task_id} traceback: {traceback}")

@task_revoked.connect(sender='core.tasks.revalidate_results')
def handle_revalidate_results_revoked(sender=None, **kwargs):
    """
    Handle task revocation (cancellation) for revalidate_results
    """
    request = kwargs.get('request')
    task_id = request.id if request else kwargs.get('task_id')
    terminated = kwargs.get('terminated', False)
    signum = kwargs.get('signum', None)
    
    if not task_id:
        logger.warning("revalidate_results revoked signal received without task_id")
        return
    
    # Determine cancellation reason
    if terminated:
        reason = f"Task was terminated (signal: {signum})" if signum else "Task was terminated"
    else:
        reason = "Task was cancelled"
    
    status_data = {
        "status": states.REVOKED,
        "error": reason,
        "progress": 0,
        "step": "Revalidation cancelled",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.warning(f"revalidate_results task {task_id} revoked: {reason}")

@task_retry.connect(sender='core.tasks.revalidate_results')
def handle_revalidate_results_retry(sender=None, **kwargs):
    """
    Handle task retry for revalidate_results
    """
    task_id = kwargs.get('task_id')
    exception = kwargs.get('exception')
    retry_count = kwargs.get('retries', 0)
    
    if not task_id:
        logger.warning("revalidate_results retry signal received without task_id")
        return
    
    status_data = {
        "status": states.RETRY,
        "error": f"Retry {retry_count + 1}: {str(exception) if exception else 'Retrying revalidation'}",
        "progress": 0,
        "step": f"Retrying revalidation ({retry_count + 1})",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.info(f"revalidate_results task {task_id} retry {retry_count + 1}: {str(exception) if exception else 'Unknown reason'}")

# ===== RE POST PROCESS SINGLE FILE TASK SIGNALS =====

@task_success.connect(sender='core.tasks.re_post_process_single_file')
def handle_re_post_process_success(sender=None, **kwargs):
    """
    Handle successful completion of re_post_process_single_file task
    """
    task_id = kwargs.get('task_id')
    result = kwargs.get('result', {})
    
    if not task_id:
        logger.warning("re_post_process_single_file success signal received without task_id")
        return
    
    # Determine completion message based on result status
    result_status = result.get("status", "processing completed")
    if result_status == "no verified match":
        step_message = "Completed - No verified match"
    else:
        step_message = "Re-processing completed"
    
    status_data = {
        "status": states.SUCCESS,
        "result": result,
        "progress": 100,
        "step": step_message,
        "file_id": result.get("file_id") if isinstance(result, dict) else None,
        "error": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.info(f"re_post_process_single_file task {task_id} completed successfully")

@task_failure.connect(sender='core.tasks.re_post_process_single_file')
def handle_re_post_process_failure(sender=None, **kwargs):
    """
    Handle task failure for re_post_process_single_file
    """
    task_id = kwargs.get('task_id')
    exception = kwargs.get('exception')
    traceback = kwargs.get('traceback')
    
    if not task_id:
        logger.warning("re_post_process_single_file failure signal received without task_id")
        return
    
    error_message = str(exception) if exception else "Unknown error occurred"
    
    status_data = {
        "status": states.FAILURE,
        "error": error_message,
        "progress": 0,
        "step": "Re-processing failed",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.error(f"re_post_process_single_file task {task_id} failed: {error_message}")
    if traceback:
        logger.error(f"re_post_process_single_file task {task_id} traceback: {traceback}")

@task_revoked.connect(sender='core.tasks.re_post_process_single_file')
def handle_re_post_process_revoked(sender=None, **kwargs):
    """
    Handle task revocation (cancellation) for re_post_process_single_file
    """
    request = kwargs.get('request')
    task_id = request.id if request else kwargs.get('task_id')
    terminated = kwargs.get('terminated', False)
    signum = kwargs.get('signum', None)
    
    if not task_id:
        logger.warning("re_post_process_single_file revoked signal received without task_id")
        return
    
    # Determine cancellation reason
    if terminated:
        reason = f"Task was terminated (signal: {signum})" if signum else "Task was terminated"
    else:
        reason = "Task was cancelled"
    
    status_data = {
        "status": states.REVOKED,
        "error": reason,
        "progress": 0,
        "step": "Re-processing cancelled",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.warning(f"re_post_process_single_file task {task_id} revoked: {reason}")

@task_retry.connect(sender='core.tasks.re_post_process_single_file')
def handle_re_post_process_retry(sender=None, **kwargs):
    """
    Handle task retry for re_post_process_single_file
    """
    task_id = kwargs.get('task_id')
    exception = kwargs.get('exception')
    retry_count = kwargs.get('retries', 0)
    
    if not task_id:
        logger.warning("re_post_process_single_file retry signal received without task_id")
        return
    
    status_data = {
        "status": states.RETRY,
        "error": f"Retry {retry_count + 1}: {str(exception) if exception else 'Retrying re-processing'}",
        "progress": 0,
        "step": f"Retrying re-processing ({retry_count + 1})",
        "file_id": None,
        "result": None
    }
    
    # Update cache
    update_task_cache(task_id, status_data)
    
    logger.info(f"re_post_process_single_file task {task_id} retry {retry_count + 1}: {str(exception) if exception else 'Unknown reason'}")

# Optional: Generic signal handlers for any unhandled tasks
# These can be useful for debugging or monitoring

# @task_success.connect
# def handle_generic_task_success(sender=None, **kwargs):
#     """Generic handler for all task successes (for monitoring/debugging)"""
#     task_name = sender or "unknown"
#     task_id = kwargs.get('task_id')
#     if task_name not in ['core.tasks.analyze_loan_doc', 'core.tasks.revalidate_results', 'core.tasks.re_post_process_single_file']:
#         logger.debug(f"Unhandled task success: {task_name} ({task_id})")

# @task_failure.connect  
# def handle_generic_task_failure(sender=None, **kwargs):
#     """Generic handler for all task failures (for monitoring/debugging)"""
#     task_name = sender or "unknown"
#     task_id = kwargs.get('task_id')
#     exception = kwargs.get('exception')
#     if task_name not in ['core.tasks.analyze_loan_doc', 'core.tasks.revalidate_results', 'core.tasks.re_post_process_single_file']:
#         logger.error(f"Unhandled task failure: {task_name} ({task_id}): {str(exception)}")