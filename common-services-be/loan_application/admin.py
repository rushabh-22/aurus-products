from django.contrib import admin
from .models import (
    LoanApplication, 
    Identity, 
    LoanAppFormData, 
    LoanAppPageStatus, 
    LoanAppBorrowerIncome, 
    LoanAppEmploymentDetail, 
    LoanAppOtherIncomeSource
)
from core.models import UploadedFile
from django_json_widget.widgets import JSONEditorWidget
from django.db import models
from django.utils.html import format_html

class UploadedFileInline(admin.TabularInline):
    model = UploadedFile
    extra = 0
    can_delete = False  # This removes the delete option
    fields = ('file_id', 'name', 'document_type', 'status', 'file_link', 'uploaded_at')
    readonly_fields = ('file_id', 'name', 'document_type', 'status', 'file_link', 'uploaded_at')

    def file_id(self, obj):
        """Display the file ID prominently"""
        return obj.id if obj.id else 'New'
    file_id.short_description = 'ID'
    
    def file_link(self, obj):
        """Display clickable link to the file"""
        if obj.file:
            return format_html('<a href="{}" target="_blank">View File</a>', obj.file)
        return 'No file'
    file_link.short_description = 'File Link'


class LoanAppEmploymentDetailInline(admin.TabularInline):
    model = LoanAppEmploymentDetail
    extra = 0
    fields = (
        'employment_type', 'employment_applies', 'employer_name', 'position', 
        'start_date', 'end_date', 'base_salary', 'monthly_business_income'
    )
    readonly_fields = ('created_at', 'updated_at')


class LoanAppOtherIncomeSourceInline(admin.TabularInline):
    model = LoanAppOtherIncomeSource
    extra = 0
    fields = ('income_type', 'income_description', 'monthly_amount', 'is_continuing', 'source_name')
    readonly_fields = ('created_at', 'updated_at')


class LoanAppBorrowerIncomeInline(admin.StackedInline):
    model = LoanAppBorrowerIncome
    extra = 0
    fields = ('identity', 'income_type', 'file')  # Updated fields
    readonly_fields = ('created_at', 'updated_at')
    
    # Add inlines for employment details and other income sources
    inlines = [LoanAppEmploymentDetailInline, LoanAppOtherIncomeSourceInline]
    

class LoanAppFormDataInline(admin.StackedInline):
    model = LoanAppFormData
    extra = 0
    max_num = 1
    can_delete = False
    readonly_fields = ('created_at', 'updated_at')
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }
    
    fieldsets = (
        ('Borrower Information', {
            'fields': ('borrower_info_data',),
            'classes': ('collapse',)
        }),
        ('Assets & Liabilities', {
            'fields': ('assets_liabilities_data',),
            'classes': ('collapse',)
        }),
        ('Real Estate', {
            'fields': ('real_estate_data',),
            'classes': ('collapse',)
        }),
        ('Loan & Property', {
            'fields': ('loan_property_data',),
            'classes': ('collapse',)
        }),
        ('Declarations', {
            'fields': ('declarations_data',),
            'classes': ('collapse',)
        }),
        ('Acknowledgments', {
            'fields': ('acknowledgments_data',),
            'classes': ('collapse',)
        }),
        ('Military Service', {
            'fields': ('military_service_data',),
            'classes': ('collapse',)
        }),
        ('Demographics', {
            'fields': ('demographics_data',),
            'classes': ('collapse',)
        }),
        ('Review & Submit', {
            'fields': ('review_submit_data',),
            'classes': ('collapse',)
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )
    
    def has_add_permission(self, request, obj=None):
        """Only allow adding if the related object doesn't exist"""
        if obj and hasattr(obj, 'form_data'):
            return False
        return True

class LoanAppPageStatusInline(admin.StackedInline):
    model = LoanAppPageStatus
    extra = 0
    max_num = 1
    can_delete = False
    fields = ('page_statuses', 'created_at', 'updated_at')
    readonly_fields = ('created_at', 'updated_at')
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }
    
    def has_add_permission(self, request, obj=None):
        """Only allow adding if the related object doesn't exist"""
        if obj and hasattr(obj, 'page_status_detail'):
            return False
        return True

class LoanAppBorrowerIncomeAdmin(admin.ModelAdmin):
    list_display = ('id', 'get_identity_name', 'get_identity_role', 'income_type', 'file', 'created_at', 'get_validation_errors')
    list_filter = ('income_type', 'created_at')
    search_fields = ('identity__name', 'identity__role')
    readonly_fields = ('created_at', 'updated_at', 'validation_errors')
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('form_data', 'identity', 'income_type', 'file', 'validation_errors')
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )
    
    inlines = [LoanAppEmploymentDetailInline, LoanAppOtherIncomeSourceInline]
    
    def get_identity_name(self, obj):
        return obj.identity.name or "N/A"
    get_identity_name.short_description = 'Name'
    get_identity_name.admin_order_field = 'identity__name'
    
    def get_identity_role(self, obj):
        return obj.identity.get_role_display()
    get_identity_role.short_description = 'Role'
    get_identity_role.admin_order_field = 'identity__role'

    def get_validation_errors(self, obj):
        return ", ".join(obj.validation_errors) if obj.validation_errors else "None"
    get_validation_errors.short_description = 'Validation Errors'

    
    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "identity":
            # Filter identities based on the loan application if editing existing record
            if request.resolver_match.kwargs.get('object_id'):
                try:
                    borrower_income = self.get_object(request, request.resolver_match.kwargs['object_id'])
                    if borrower_income and borrower_income.form_data:
                        kwargs["queryset"] = Identity.objects.filter(
                            loan_application=borrower_income.form_data.loan_application
                        )
                except:
                    pass
        return super().formfield_for_foreignkey(db_field, request, **kwargs)
    

class LoanApplicationAdmin(admin.ModelAdmin):
    list_display = (
        'loan_id', 'name', 'address', 'amount_formatted', 'system', 'priority',
        'status', 'origination_date', 'expiration_date', 'progress_percentage', 'created_at'
    )
    list_filter = ('status', 'system', 'priority', 'origination_date', 'expiration_date', 'created_at')
    search_fields = ('loan_id', 'user__username', 'user__first_name', 'user__last_name')
    readonly_fields = ('user', 'loan_id', 'name', 'address', 'progress_percentage_display', 'created_at', 'updated_at')
    inlines = [UploadedFileInline, LoanAppFormDataInline, LoanAppPageStatusInline]
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }

    fieldsets = (
        ('User & Loan Information', {
            'fields': ('user', 'loan_id', 'name', 'address', 'amount', 'progress_percentage_display')
        }),
        ('System & Status', {
            'fields': ('system', 'status', 'priority'),
            'classes': ('collapse',)
        }),
        ('Loan Dates', {
            'fields': ('origination_date', 'expiration_date'),
            'classes': ('collapse',)
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )

    def get_queryset(self, request):
        """Optimize queryset to reduce database queries"""
        queryset = super().get_queryset(request)
        return queryset.select_related('user', 'form_data', 'page_statuses')

    def name(self, obj):
        """Display the name in the list view"""
        return obj.name
    name.short_description = 'Name'
    name.admin_order_field = 'user__first_name'

    def address(self, obj):
        """Display the address in the list view and detail view"""
        return obj.address
    address.short_description = 'Address'

    def progress_percentage(self, obj):
        """Display the progress percentage in the list view"""
        try:
            if hasattr(obj, 'page_statuses') and obj.page_statuses:
                return f"{obj.page_statuses.progress_percentage}%"
        except:
            pass
        return "0%"
    progress_percentage.short_description = 'Progress'
    progress_percentage.admin_order_field = 'page_statuses__page_statuses'

    def progress_percentage_display(self, obj):
        """Display the progress percentage in the detail view with more formatting"""
        try:
            if hasattr(obj, 'page_statuses') and obj.page_statuses:
                progress = obj.page_statuses.progress_percentage
                # You can add HTML formatting here if needed
                return f"{progress}% Complete"
        except:
            pass
        return "0% Complete"
    progress_percentage_display.short_description = 'Application Progress'


class LoanAppFormDataAdmin(admin.ModelAdmin):
    list_display = ('loan_application', 'created_at', 'updated_at')
    list_filter = ('created_at', 'updated_at')
    search_fields = ('loan_application__loan_id',)
    readonly_fields = ('created_at', 'updated_at')
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }
    inlines = [LoanAppBorrowerIncomeInline]
    
    fieldsets = (
        ('Loan Application', {
            'fields': ('loan_application',)
        }),
        ('Borrower Information', {
            'fields': ('borrower_info_data',),
            'classes': ('collapse',)
        }),
        ('Assets & Liabilities', {
            'fields': ('assets_liabilities_data',),
            'classes': ('collapse',)
        }),
        ('Real Estate', {
            'fields': ('real_estate_data',),
            'classes': ('collapse',)
        }),
        ('Loan & Property', {
            'fields': ('loan_property_data',),
            'classes': ('collapse',)
        }),
        ('Declarations', {
            'fields': ('declarations_data',),
            'classes': ('collapse',)
        }),
        ('Acknowledgments', {
            'fields': ('acknowledgments_data',),
            'classes': ('collapse',)
        }),
        ('Military Service', {
            'fields': ('military_service_data',),
            'classes': ('collapse',)
        }),
        ('Demographics', {
            'fields': ('demographics_data',),
            'classes': ('collapse',)
        }),
        ('Review & Submit', {
            'fields': ('review_submit_data',),
            'classes': ('collapse',)
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )


class LoanAppPageStatusAdmin(admin.ModelAdmin):
    list_display = ('loan_application', 'created_at', 'updated_at')
    list_filter = ('created_at', 'updated_at')
    search_fields = ('loan_application__loan_id',)
    readonly_fields = ('created_at', 'updated_at')
    formfield_overrides = {
        models.JSONField: {'widget': JSONEditorWidget},
    }
    
    fieldsets = (
        ('Loan Application', {
            'fields': ('loan_application',)
        }),
        ('Page Statuses', {
            'fields': ('page_statuses',),
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )

class IdentityAdmin(admin.ModelAdmin):
    list_display = ('name', 'get_role_display', 'loan_application', 'file_display', 'is_manual', 'created_at')
    list_filter = ('created_at', 'updated_at')
    search_fields = ('name', 'loan_application__loan_id', 'role')
    readonly_fields = ('created_at', 'updated_at')
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('loan_application', 'name', 'role')
        }),
        ('File Information', {
            'fields': ('file',),
            'classes': ('collapse',)
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )

    def get_queryset(self, request):
        """Optimize queryset to reduce database queries"""
        queryset = super().get_queryset(request)
        return queryset.select_related('loan_application', 'file')
    
    def file_display(self, obj):
        """Display the file name or 'Manual' in the list view"""
        return obj.file.name if obj.file else 'Manual'
    file_display.short_description = 'Source'
    file_display.admin_order_field = 'file__name'
    
    def is_manual(self, obj):
        """Display whether the identity is manual or file-extracted"""
        return obj.is_manual
    is_manual.boolean = True
    is_manual.short_description = 'Manual Entry'

admin.site.register(Identity, IdentityAdmin)
admin.site.register(LoanApplication, LoanApplicationAdmin)
admin.site.register(LoanAppFormData, LoanAppFormDataAdmin)
admin.site.register(LoanAppPageStatus, LoanAppPageStatusAdmin)
admin.site.register(LoanAppBorrowerIncome, LoanAppBorrowerIncomeAdmin)
