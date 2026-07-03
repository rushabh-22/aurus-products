from pydantic import BaseModel, HttpUrl, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum

# Processing Request Schemas
class ProcessingStatus(str, Enum):
    PENDING = "pending"
    PROCESSING="processing"
    COMPLETED = "completed"
    VALIDATING = "validating"
    VALIDATED = "validated"
    FAILED = "failed"
    

class DocumentProcessRequest(BaseModel):
    file_url: HttpUrl
    user_id: Optional[int] = None
    async_processing: bool = False
    options: Optional[Dict[str, Any]] = None
    document_type: Optional[str] = None
    model_id: Optional[str] = None
    file_format: Optional[str] = None 
    
class DocumentProcessResponse(BaseModel):
    task_id: str
    status: ProcessingStatus
    doc_type: Optional[str] = None
    model_id: Optional[str] = None
    extracted_data: Optional[Dict[str, Any]] = None
    validated_data: Optional[Dict[str, Any]] = None
    raw_result_data: Optional[Dict[str, Any]] = None
    validated_status: Optional[str] = None
    validation_errors: Optional[List[Dict[str, Any]]] = None
    error_message: Optional[str] = None
    processing_time: Optional[float] = None

class TaskStatus(BaseModel):
    task_id: str
    status: ProcessingStatus
    created_at: datetime
    updated_at: Optional[datetime] = None
    result_data: Optional[Dict[str, Any]] = None
    raw_result_data: Optional[Dict[str, Any]] = None
    doc_type: Optional[str] = None
    model_id: Optional[str] = None
    validated_status: Optional[str] = None
    validation_errors: Optional[List[Dict[str, Any]]] = None
    processing_time: Optional[float] = None
    error_message: Optional[str] = None
    
