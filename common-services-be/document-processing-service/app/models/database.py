from sqlalchemy import Column, Integer, String, DateTime, Text, JSON
from datetime import datetime
from app.core.database import Base

class ProcessingTask(Base):
    __tablename__ = "processing_tasks"
    
    id = Column(Integer, primary_key=True, index=True)
    file_url = Column(String, nullable=False)
    status = Column(String, default="pending")  # pending, processing, completed, failed
    doc_type = Column(String, nullable=True)  # Document type after classification
    result_data = Column(JSON, nullable=True)
    processing_time = Column(Integer, nullable=True)  # Time taken in seconds
    error_message = Column(Text, nullable=True)
    created_at = Column(
        DateTime(timezone=True), 
        nullable=False,
        default=datetime.utcnow
    )
    updated_at = Column(
        DateTime(timezone=True), 
        nullable=False,  # Changed from nullable=True to nullable=False
        default=datetime.utcnow,  # Provide default value
        onupdate=datetime.utcnow   # Update on modification
    )
    processed_by = Column(String, nullable=True)  # Which service processed it
    
    # Optional: Link to your existing Django user model
    user_id = Column(Integer, nullable=True)  # Foreign key to Django user
