from rest_framework import serializers
from .models import (
    LoanApplication, 
    Identity,
    LoanAppBorrowerIncome, 
    LoanAppEmploymentDetail, 
    LoanAppOtherIncomeSource
)
from .utils.normalize_borrowers import normalize_all_borrowers

class LoanAppOtherIncomeSourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoanAppOtherIncomeSource
        fields = [
            'id', 'income_type', 'income_description', 'monthly_amount',
            'is_continuing', 'source_name'
        ]


class LoanAppEmploymentDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoanAppEmploymentDetail
        fields = [
            'id', 'employment_type', 'employment_applies', 'employer_name',
            'employer_phone', 'employer_address', 'employer_unit', 'employer_city',
            'employer_state', 'employer_zip', 'employer_country', 'position',
            'start_date', 'end_date', 'years_in_position', 'months_in_position',
            'employed_by_transaction_party', 'self_employed', 'owner_share_25pc_or_more',
            'base_salary', 'stale', 'explanation', 'pay_frequency_used', 
            'base_components_used', 'overtime', 'bonus', 'commission', 
            'military_entitlement', 'other_income', 'monthly_business_income', 
            'monthly_income', 'paystub_start_date'
        ]


class LoanAppBorrowerIncomeSerializer(serializers.ModelSerializer):
    employment_details = LoanAppEmploymentDetailSerializer(many=True, read_only=True)
    other_income_sources = LoanAppOtherIncomeSourceSerializer(many=True, read_only=True)
    
    # Add identity details to the serializer
    identity_name = serializers.CharField(source='identity.name', read_only=True)
    identity_role = serializers.CharField(source='identity.role', read_only=True)
    identity_role_display = serializers.CharField(source='identity.get_role_display', read_only=True)
    
    # Add file information if needed
    file_id = serializers.IntegerField(source='file.id', read_only=True)
    file_name = serializers.CharField(source='file.name', read_only=True)

    validation_errors = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        allow_empty=True
    )

    
    class Meta:
        model = LoanAppBorrowerIncome
        fields = [
            'id', 'identity', 'identity_name', 'identity_role', 'identity_role_display',
            'income_type', 'file', 'file_id', 'file_name',
            'employment_details', 'other_income_sources',
            'validation_errors'
        ]


class IdentitySerializer(serializers.ModelSerializer):
    """Serializer for Identity model"""
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    file_id = serializers.IntegerField(source='file.id', read_only=True)
    file_name = serializers.CharField(source='file.name', read_only=True)
    income_records_count = serializers.SerializerMethodField()
    
    def get_income_records_count(self, obj):
        return obj.income_records.count()
    
    class Meta:
        model = Identity
        fields = [
            'id', 'name', 'role', 'role_display', 'file', 'file_id', 
            'file_name', 'income_records_count', 'created_at', 'updated_at'
        ]


class LoanApplicationSerializer(serializers.ModelSerializer):
    amount_formatted = serializers.ReadOnlyField()
    identities = IdentitySerializer(many=True, read_only=True)
    uploaded_files_count = serializers.SerializerMethodField()
    loan_data = serializers.SerializerMethodField()
    extracted_data = serializers.SerializerMethodField()
    form_data = serializers.SerializerMethodField()
    all_borrowers = serializers.SerializerMethodField()
    page_statuses = serializers.SerializerMethodField()
    progress_percentage = serializers.SerializerMethodField()
    status = serializers.CharField(source='get_status_display', read_only=True)
    system = serializers.CharField(source='get_system_display', read_only=True)
    priority = serializers.CharField(source='get_priority_display', read_only=True)
    name = serializers.ReadOnlyField()
    address = serializers.ReadOnlyField()

    # User-related fields
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    user_email = serializers.CharField(source='user.email', read_only=True)
    
    def get_uploaded_files_count(self, obj):
        prefetched = getattr(obj, "_prefetched_objects_cache", {})
        if prefetched and "uploaded_files" in prefetched:
            return len(prefetched["uploaded_files"])
        return obj.uploaded_files.count()

    def get_loan_data(self, obj):
        """Get all loan_data from uploaded files for this loan application"""
        return [
            {
                'file_id': file.id,
                'file_name': file.name,  # Adjust field name based on your UploadedFile model
                'loan_data': file.loan_data
            }
            for file in obj.uploaded_files.all()
            if file.loan_data  # Only include files that have loan_data
        ]

    def get_extracted_data(self, obj):
        """Get extracted data from all files for this loan application, keyed by file ID"""
        extracted_data = {}
        
        for file in obj.uploaded_files.all():
            try:
                # Get the ExtractedData record for this file
                if hasattr(file, 'loan_data') and file.loan_data:
                    extracted_data[str(file.id)] = file.loan_data
            except:
                # Handle case where no extracted data exists for this file
                continue
                
        return extracted_data

    def get_income_data_from_models(self, obj):
        """Get structured income data from separate models"""
        try:
            if not hasattr(obj, 'form_data') or not obj.form_data:
                return {'incomes': []}

            borrower_income = obj.form_data.borrower_income.all().prefetch_related(
                'employment_details', 'other_income_sources', 'identity', 'file'
            )
            
            return {
                'incomes': LoanAppBorrowerIncomeSerializer(borrower_income, many=True).data
            }

        except Exception as e:
            # Log the error if needed
            return {'incomes': []}

    def get_form_data(self, obj):
        """Get all form_data sections from the related LoanAppFormData model"""
        cache = getattr(self, "_form_data_cache", None)
        if cache is None:
            cache = {}
            self._form_data_cache = cache
        cache_key = obj.pk or id(obj)
        if cache_key in cache:
            return cache[cache_key]

        data = {
            'borrower-info': {},
            'income': {'incomes': []},
            'assets-liabilities': {},
            'real-estate': {},
            'loan-property': {},
            'declarations': {},
            'acknowledgments': {},
            'military-service': {},
            'demographics': {},
            'review-submit': {},
        }
        try:
            if hasattr(obj, 'form_data') and obj.form_data:
                data = {
                    'borrower-info': obj.form_data.borrower_info_data or {},
                    'income': self.get_income_data_from_models(obj),  # Use structured income data
                    'assets-liabilities': obj.form_data.assets_liabilities_data or {},
                    'real-estate': obj.form_data.real_estate_data or {},
                    'loan-property': obj.form_data.loan_property_data or {},
                    'declarations': obj.form_data.declarations_data or {},
                    'acknowledgments': obj.form_data.acknowledgments_data or {},
                    'military-service': obj.form_data.military_service_data or {},
                    'demographics': obj.form_data.demographics_data or {},
                    'review-submit': obj.form_data.review_submit_data or {},
                }
        except Exception:
            # Handle case where the related form data doesn't exist
            pass
        cache[cache_key] = data
        return data

    def get_all_borrowers(self, obj):
        try:
            if hasattr(obj, 'form_data') and obj.form_data:
                raw = obj.form_data.all_borrowers_data or []
                # Use borrower-info from form_data as fallback for primary
                form_data = self.get_form_data(obj)
                normalized = normalize_all_borrowers(raw, form_data)

                # Fallback: if still empty, synthesize from identities
                if not normalized and hasattr(obj, "identities"):
                    fallback = []
                    for identity in obj.identities.all():
                        fallback.append({
                            "id": identity.id,
                            "name": (identity.name or "").strip(),
                            "role": identity.role or "",
                            "borrower_info": {"borrower-info": form_data or {}},
                        })
                    normalized = normalize_all_borrowers(fallback, form_data)

                return normalized
        except Exception:
            pass
        return []

    def get_page_statuses(self, obj):
        """Get page_statuses from the related LoanApplicationPageStatus model"""
        try:
            if hasattr(obj, 'page_statuses') and obj.page_statuses:
                return obj.page_statuses.page_statuses
        except:
            # Handle case where the related page status doesn't exist
            pass
        return {}

    def get_progress_percentage(self, obj):
        """Get progress percentage from the related LoanApplicationPageStatus model"""
        try:
            if hasattr(obj, 'page_statuses') and obj.page_statuses:
                return obj.page_statuses.progress_percentage
        except:
            # Handle case where the related page status doesn't exist
            pass
        return 0
    
    class Meta:
        model = LoanApplication
        fields = [
            'id', 'loan_id', 'name', 'amount', 'amount_formatted', 
            'address', 'system', 'status', 'priority', 'origination_date', 'expiration_date', 'uploaded_files_count',
            'user_id', 'username', 'user_email', 'identities', 'loan_data',
            'extracted_data', 'form_data', 'all_borrowers', 'page_statuses', 'progress_percentage', 
            'created_at', 'updated_at'
        ]


class LoanApplicationRefSerializer(serializers.ModelSerializer):
    """Lightweight serializer for embedding in user payloads."""
    amount_formatted = serializers.ReadOnlyField()
    status = serializers.CharField(source='get_status_display', read_only=True)
    system = serializers.CharField(source='get_system_display', read_only=True)
    priority = serializers.CharField(source='get_priority_display', read_only=True)
    name = serializers.ReadOnlyField()
    address = serializers.ReadOnlyField()

    class Meta:
        model = LoanApplication
        fields = [
            'id', 'loan_id', 'name', 'amount', 'amount_formatted',
            'address', 'system', 'status', 'priority',
            'origination_date', 'expiration_date',
            'created_at', 'updated_at'
        ]
