from django.contrib import admin
from django_json_widget.widgets import JSONEditorWidget
from django.db import models
from .models import (
    ExtractionLog,
    DocumentType,
    UploadedFile,
    DocumentCategory,
    ExtractedData,
    ProcessingTask,
    UnsupportedDocumentTicket
)
from django.utils.html import format_html

class DocumentCategoryAdmin(admin.ModelAdmin):
    list_display = ('name', 'icon')
    search_fields = ('name',)

class DocumentTypeAdmin(admin.ModelAdmin):
    list_display = ('name', 'get_category', 'model', 'has_schema')
    search_fields = ('name', 'model')
    list_filter = ('category',)  # This will work for filtering
    filter_horizontal = ('category',)  # Nice widget for many-to-many in form
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }

    def get_category(self, obj):
        """Display categories as a comma-separated list"""
        return ", ".join([category.name for category in obj.category.all()])
    get_category.short_description = "Category"
    
    def has_schema(self, obj):
        return obj.schema is not None
    has_schema.boolean = True
    has_schema.short_description = "Has Schema"

class ExtractedDataInline(admin.StackedInline):
    model = ExtractedData
    extra = 0
    max_num = 1  # Since it's a OneToOneField, there can only be one
    can_delete = False
    
    fields = ('validated_data', 'validation_errors', 'validated_at', 'updated')
    readonly_fields = ('validated_at', 'updated')
    
    # Use JSONEditorWidget for JSON fields
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }


class ExtractedDataAdmin(admin.ModelAdmin):
    list_display = ('uploaded_file',  'uploaded_file_host', 'uploaded_file_document_type' ,'validated_at', 'updated')
    # readonly_fields = ('display_pretty_validated_data',)
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }

    def uploaded_file_host(self, obj):
        return obj.uploaded_file.host
    uploaded_file_host.short_description = 'Host'
    
    def uploaded_file_document_type(self, obj):
        return obj.uploaded_file.document_type.name
    uploaded_file_document_type.short_description = 'Document Type'

class ExtractionLogAdmin(admin.ModelAdmin):
    list_display = ('uploaded_file', 'status', 'model', 'timestamp')
    list_filter = ('status',)
    search_fields = ('uploaded_file__name', 'message')
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }

class UploadedFileAdmin(admin.ModelAdmin):
    list_display = ('name', 'loan_application', 'host', 'document_type', 'status', 'validated_status', 'uploaded_at', 'loan_data')
    search_fields = ('name', 'host__username', 'document_type__name', 'loan_application__loan_id', 'loan_application__name')
    list_filter = ('status', 'validated_status', 'document_type', 'loan_application')
    
    # Add the inline
    inlines = [ExtractedDataInline]
    
    # Use JSONEditorWidget for JSON fields in the main form
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }
    
    # Optional: Add some fieldsets to organize the main form better
    fieldsets = (
        ('Basic Information', {
            'fields': ('name', 'file', 'host', 'document_type', 'loan_application',)
        }),
        ('Status & Processing', {
            'fields': ('status', 'validated_status', 'task')
        }),
        ('Extracted Information', {
            'fields': ('loan_data', 'notes'),
            'classes': ('collapse',)  # Make this section collapsible
        }),
        ('Timestamps', {
            'fields': ('uploaded_at', 'updated'),
            'classes': ('collapse',)
        })
    )
    
    readonly_fields = ('uploaded_at', 'updated')

class ProcessingTaskAdmin(admin.ModelAdmin):
    list_display = [
        'id', 'status', 'doc_type', 'user', 'processing_time', 
        'created_at', 'processed_by'
    ]
    list_filter = ['status', 'doc_type', 'processed_by', 'created_at']
    search_fields = ['file_url', 'doc_type', 'user__username']
    readonly_fields = ['created_at', 'updated_at']
    raw_id_fields = ['user']
    
    fieldsets = (
        ('Basic Info', {
            'fields': ('file_url', 'status', 'doc_type', 'user')
        }),
        ('Processing Results', {
            'fields': ('result_data', 'processing_time', 'processed_by')
        }),
        ('Error Info', {
            'fields': ('error_message',),
            'classes': ('collapse',)
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )

class UnsupportedDocumentTicketAdmin(admin.ModelAdmin):
    list_display = ('uploaded_file', 'created_by', 'doc_type', 'status', 'created_at')
    list_filter = ('status', 'created_at')
    search_fields = ('uploaded_file__name', 'uploaded_file__file', 'created_by__username', 'created_by__email', 'doc_type')
    readonly_fields = ('created_at',)

admin.site.register(ProcessingTask, ProcessingTaskAdmin)
admin.site.register(DocumentType, DocumentTypeAdmin)
admin.site.register(DocumentCategory, DocumentCategoryAdmin)
admin.site.register(ExtractionLog, ExtractionLogAdmin)
admin.site.register(UploadedFile, UploadedFileAdmin)
admin.site.register(ExtractedData, ExtractedDataAdmin)
admin.site.register(UnsupportedDocumentTicket, UnsupportedDocumentTicketAdmin)
