import uuid
from typing import List, Dict, Any
from fastapi import APIRouter, HTTPException, BackgroundTasks
from app.models.schemas import (
    DocumentProcessRequest,
    DocumentProcessResponse,
    TaskStatus,
    ProcessingStatus
)
from app.services.document_processor import DocumentProcessor
from app.services.document_extraction_azure import azure_client
import logging

logger = logging.getLogger(__name__)

router = APIRouter()
processor = DocumentProcessor()


def _resolve_request_task_id(request: DocumentProcessRequest) -> str:
    options = request.options or {}
    platform_task_id = str(options.get("platform_task_id") or "").strip()
    if platform_task_id:
        return platform_task_id
    return str(uuid.uuid4())

@router.post("/process", response_model=DocumentProcessResponse)
async def process_document(
    request: DocumentProcessRequest,
    background_tasks: BackgroundTasks,
):
    """
    Process a document from URL
    Can be synchronous or asynchronous based on callback_url presence
    """
    task_id = _resolve_request_task_id(request)
    try:
        if request.async_processing:
            background_tasks.add_task(
                processor.process_document_background,
                file_url=str(request.file_url),
                task_id=task_id,
                file_format=request.file_format,
                document_type=request.document_type,
                model_id=request.model_id,
                options=request.options
            )

            return DocumentProcessResponse(
                task_id=task_id,
                status=ProcessingStatus.PENDING
            )

        process_result = await processor.process_document_background(
            file_url=str(request.file_url),
            task_id=task_id,
            file_format=request.file_format,
            document_type=request.document_type,
            model_id=request.model_id,
            options=request.options
        )

        return DocumentProcessResponse(
            task_id=str(process_result.get("task_id") or task_id),
            status=process_result.get("status") or ProcessingStatus.COMPLETED,
            extracted_data=process_result.get("extracted_data"),
            validated_data=process_result.get("validated_data"),
            raw_result_data=process_result.get("raw_result_data"),
            validated_status=process_result.get("validated_status"),
            validation_errors=process_result.get("validation_errors"),
            doc_type=process_result.get("doc_type"),
            model_id=process_result.get("model_id"),
            processing_time=process_result.get("processing_time"),
            error_message=process_result.get("error_message"),
        )
    except Exception as e:
        logger.error(f"Failed to start processing task {task_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/task/{task_id}", response_model=TaskStatus)
async def get_task_status(
    task_id: str,
):
    """Legacy task lookup is not supported in the stateless callback flow."""
    raise HTTPException(
        status_code=501,
        detail="Task lookup is not supported. Use the platform task status exposed by the backend.",
    )

# @router.get("/health")
# async def health_check():
#     """Health check endpoint"""
#     return {"status": "healthy", "service": "document-processor"}

@router.get("/tasks")
async def list_tasks(
    skip: int = 0,
    limit: int = 100,
    status: str = None,
):
    """Legacy task listing is not supported in the stateless callback flow."""
    return []

@router.get("", response_model=List[Dict[str, Any]], include_in_schema=False)
@router.get("/", response_model=List[Dict[str, Any]])
async def list_models():
    """
    Get a list of all available document analysis models.
    
    Returns both prebuilt Azure models and custom trained models.
    """
    try:
        models = azure_client.list_my_models()
        return models
    except Exception as e:
        logger.error(f"Failed to list models: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to retrieve models")
