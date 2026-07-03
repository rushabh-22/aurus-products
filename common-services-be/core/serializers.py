import re

from .models import UploadedFile, ExtractionLog, DocumentType, ExtractedData, DocumentCategory
from rest_framework import serializers
from loan_application.serializers import LoanApplicationSerializer


def _mask_ssn(value):
    if value is None:
        return value
    text = str(value)
    if not text:
        return text
    if 'X' in text.upper() or '*' in text:
        return text
    digits = re.sub(r'\D', '', text)
    if len(digits) < 4:
        return text
    return f"XXX-XX-{digits[-4:]}"


def _should_mask_ssn(key):
    if key is None:
        return False
    key_norm = re.sub(r'[^a-z0-9]', '', str(key).lower())
    return 'ssn' in key_norm or 'socialsecurity' in key_norm


def redact_sensitive_data(value):
    if isinstance(value, dict):
        redacted = {}
        for k, v in value.items():
            if _should_mask_ssn(k):
                redacted[k] = _mask_ssn(v)
            else:
                redacted[k] = redact_sensitive_data(v)
        return redacted
    if isinstance(value, list):
        return [redact_sensitive_data(item) for item in value]
    return value

class DocumentCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = DocumentCategory
        fields = ['name', 'icon']

class DocumentTypeSerializer(serializers.ModelSerializer):
    categories = DocumentCategorySerializer(source='category', many=True, read_only=True)
    
    class Meta:
        model = DocumentType
        fields = ['name', 'categories', 'schema', 'model']


class ExtractionLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExtractionLog
        fields = ['status', 'timestamp', 'message', 'model', 'id', 'validation_errors']

class ExtractedDataSerializer(serializers.ModelSerializer):
    validated_at = serializers.DateTimeField(format="%Y-%m-%d %H:%M:%S", read_only=True)
    updated = serializers.DateTimeField(format="%Y-%m-%d %H:%M:%S", read_only=True)
    
    class Meta:
        model = ExtractedData
        fields = ['validated_data', 'validation_errors', 'updated', 'validated_at']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        validated = data.get('validated_data')
        if validated:
            data['validated_data'] = redact_sensitive_data(validated)
        return data

class UploadedFileSerializer(serializers.ModelSerializer):
    document_type_name = serializers.CharField(source='document_type.name', read_only=True, allow_null=True)
    document_category = serializers.SerializerMethodField()
    schema = serializers.JSONField(source='document_type.schema', read_only=True, allow_null=True)
    extracted_data = serializers.SerializerMethodField()
    extraction_logs = ExtractionLogSerializer(source='logs', many=True, read_only=True)
    loan_data = serializers.JSONField(allow_null=True)
    loan_application = LoanApplicationSerializer(read_only=True)
    task_status = serializers.CharField(source='task.status', read_only=True, allow_null=True)
    # validated_status = serializers.CharField(read_only=True)
    
    class Meta:
        model = UploadedFile
        exclude = ['host']
        # If you still want 'document_type' as a field name, you need to rename the source field
        extra_kwargs = {
            'document_type': {'source': 'document_type_id', 'read_only': True}
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        loan_data = data.get('loan_data')
        if loan_data:
            data['loan_data'] = redact_sensitive_data(loan_data)
        return data

    def get_document_category(self, obj):
        """Return list of categories with name and icon"""
        if not obj.document_type:
            return []
        
        categories = obj.document_type.category.all()
        return [
            {
                'name': category.name,
                'icon': category.icon
            }
            for category in categories
        ]

    def get_extracted_data(self, obj):
        """
        Return the extracted data if it exists, otherwise None.
        """
        try:
            extracted = obj.extracted
            return ExtractedDataSerializer(extracted).data
        except ExtractedData.DoesNotExist:
            return None
        except AttributeError:
            return None

# class UploadedFileListSerializer(serializers.ModelSerializer):
#     document_type = serializers.CharField(source='document_type.name', read_only=True, allow_null=True)
#     document_category = serializers.CharField(source='document_type.category.name', read_only=True, allow_null=True)
    
#     class Meta:
#         model = UploadedFile
#         fields = ['id', 'name', 'document_type', 'document_category', 'status', 'uploaded_at', 'updated']
