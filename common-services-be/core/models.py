from django.db import models
from django.conf import settings
from loan_application.models import LoanApplication

# Broad category for document types, can be used to group similar document types together.
# Should match with model from FastAPI extraction service.
class DocumentCategory(models.Model):
    name = models.CharField(max_length=100, unique=True)
    icon = models.CharField(max_length=50, default='file-alt')

    class Meta:
        verbose_name_plural = "Document Categories"

    def __str__(self):
        return self.name

# Type of document with specific schema and model for extraction. 
# Should match with model from FastAPI extraction service.
class DocumentType(models.Model):
    name = models.CharField(max_length=100, unique=True)
    category = models.ManyToManyField(
        DocumentCategory,
        blank=True,
        related_name='document_types'
    )
    model = models.CharField(max_length=100)
    schema = models.JSONField(null=True, blank=True)

    def __str__(self):
        return self.name

class UploadedFile(models.Model):
    ANALYZED_STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('error', 'Error'),
    ]
    VALIDATED_STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected')
    ]
    host = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.SET_NULL, 
        null=True
    )
    loan_application = models.ForeignKey(
        LoanApplication,
        on_delete=models.CASCADE,
        related_name='uploaded_files',
        null=True,
        blank=True
    )
    name = models.CharField(max_length=255)
    file = models.URLField()
    file_size_bytes = models.BigIntegerField(default=0)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)
    document_type = models.ForeignKey(
        DocumentType,
        on_delete=models.SET_NULL,
        null=True,
        blank=True
    )
    notes = models.TextField(
        null=True,
        blank=True,
        help_text="Notes about the file, for example, if it was rejected or approved"
    )
    task=models.ForeignKey(
        'ProcessingTask',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='uploaded_files'
    )
    loan_data = models.JSONField(
        null=True,
        blank=True,
        help_text="Loan data extracted from the file's extracted data"
    )
    status = models.CharField(max_length=20, choices=ANALYZED_STATUS_CHOICES)
    validated_status = models.CharField(
        max_length=20, 
        choices=VALIDATED_STATUS_CHOICES,
        default='pending',
    )
    upload_batch_id = models.CharField(max_length=64, null=True, blank=True, db_index=True)
    upload_batch_size = models.PositiveIntegerField(null=True, blank=True)
    batch_notified = models.BooleanField(default=False)

    class Meta:
        ordering = ['-updated', '-uploaded_at'] # reverse ordering - so latest if first.

    def __str__(self):
        return f"{self.name} ({self.document_type.name if self.document_type else 'Unclassified'})"

    def sync_status_from_task(self):
        """Sync status from linked ProcessingTask"""
        if self.task:
            status_mapping = {
                'pending': 'pending',
                'processing': 'processing', 
                'completed': 'completed',
                'failed': 'error'
            }
            new_status = status_mapping.get(self.task.status, self.task.status)
            if self.status != new_status:
                self.status = new_status
                self.save()

class UnsupportedDocumentTicket(models.Model):
    STATUS_CHOICES = [
        ('open', 'Open'),
        ('closed', 'Closed')
    ]

    uploaded_file = models.ForeignKey(
        UploadedFile,
        on_delete=models.CASCADE,
        related_name='unsupported_tickets'
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='unsupported_document_tickets'
    )
    doc_type = models.CharField(max_length=100, blank=True)
    reason = models.TextField(blank=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='open'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = ('uploaded_file', 'created_by')

    def __str__(self):
        file_name = self.uploaded_file.name if self.uploaded_file_id else 'Unknown file'
        return f"Unsupported document: {file_name}"

class ExtractedData(models.Model):
    # Error type choices
    ERROR_TYPE_CHOICES = [
        ('validation', 'Validation Error'),
        ('constraint', 'Constraint Violation'),
        ('format', 'Format Error'), # data type as per schema is not matching
        ('missing_data', 'Missing Data'), # required field as per schema is missing or empty in result
        ('invalid_value', 'Invalid Value'), # not found in schema.
        ('other', 'Other Error'),
    ]
    
    uploaded_file = models.OneToOneField(
        'UploadedFile', 
        on_delete=models.CASCADE, 
        related_name='extracted'
    )
    validated_data = models.JSONField()  # structured as per schema
    validation_errors = models.JSONField(
        default=list,
        blank=True,
        help_text="Array of validation error objects with 'type' and 'data' fields"
    )
    
    validated_at = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Extracted data for {self.uploaded_file}"
    
    def add_validation_error(self, error_type, error_data):
        """Helper method to add a validation error"""
        if error_type not in dict(self.ERROR_TYPE_CHOICES):
            raise ValueError(f"Invalid error type: {error_type}")
        
        error = {
            'type': error_type,
            'data': str(error_data)
        }
        
        if self.validation_errors is None:
            self.validation_errors = []
        
        self.validation_errors.append(error)
    
    def clear_validation_errors(self):
        """Helper method to clear all validation errors"""
        self.validation_errors = []
    
    def has_validation_errors(self):
        """Check if there are any validation errors"""
        return bool(self.validation_errors)
    
    def get_errors_by_type(self, error_type):
        """Get all errors of a specific type"""
        if not self.validation_errors:
            return []
        return [error for error in self.validation_errors if error.get('type') == error_type]

class ExtractionLog(models.Model):
    STATUS_CHOICES = [
        ('success', 'Success'),
        ('warning', 'Warning'),
        ('error', 'Error'),
    ]
    uploaded_file = models.ForeignKey(
        'UploadedFile', 
        on_delete=models.CASCADE, 
        related_name='logs'
    )
    timestamp = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES)
    model = models.CharField(max_length=255, blank=True, null=True)
    message = models.TextField()
    raw_data = models.JSONField(blank=True, null=True)
    validation_errors = models.JSONField(
        default=list,
        blank=True,
        help_text="Array of validation error objects with 'type' and 'data' fields"
    )

    def __str__(self):
        return f"[{self.status.upper()}] {self.uploaded_file.name} @ {self.timestamp.strftime('%Y-%m-%d %H:%M:%S')}"

class ProcessingTask(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('validating', 'Validating'),
        ('validated', 'Validated'),
        ('failed', 'Failed'),
    ]
    
    file_url = models.URLField(max_length=500)
    status = models.CharField(
        max_length=20, 
        choices=STATUS_CHOICES, 
        default='pending'
    )
    doc_type = models.CharField(
        max_length=100, 
        null=True, 
        blank=True,
        help_text="Document type after classification"
    )
    result_data = models.JSONField(
        null=True, 
        blank=True,
        help_text="Extracted data from document processing"
    )
    processing_time = models.PositiveIntegerField(
        null=True, 
        blank=True,
        help_text="Processing time in seconds"
    )
    error_message = models.TextField(
        null=True, 
        blank=True,
        help_text="Error message if processing failed"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    processed_by = models.CharField(
        max_length=100, 
        null=True, 
        blank=True,
        help_text="Which service processed the document"
    )
    
    # Link to Django user model
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE,
        null=True, 
        blank=True,
        related_name='processing_tasks'
    )
    
    class Meta:
        db_table = 'processing_tasks'  # This ensures the table name matches FastAPI
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['created_at']),
            models.Index(fields=['user']),
        ]
    
    def __str__(self):
        return f"Task {self.id} - {self.status} ({self.file_url[:50]}...)"
    
    @property
    def is_completed(self):
        return self.status == 'completed'
    
    @property
    def is_failed(self):
        return self.status == 'failed'
    
    @property
    def is_processing(self):
        return self.status in ['pending', 'processing']
