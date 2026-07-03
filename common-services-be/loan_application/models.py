from django.db import models
from django.core.validators import MinValueValidator
from decimal import Decimal
from django.core.exceptions import ValidationError
from .model_helpers import (
    get_default_page_statuses, 
    shorten_name,
    get_default_borrower_info_data,
    get_default_all_borrowers_data,
    # get_default_income_data,
    get_default_assets_liabilities_data,
    get_default_real_estate_data,
    get_default_loan_property_data,
    get_default_declarations_data,
    get_default_acknowledgments_data,
    get_default_military_service_data,
    get_default_demographics_data,
    get_default_review_submit_data
)
from django.conf import settings
from datetime import timedelta
from django.db.models import Count

# Create your models here.
class LoanApplication(models.Model):
    STATUS_CHOICES = [
        ('new', 'New'),
        ('in_progress', 'In Progress'),
        ('verified', 'Verified'),
        ('completed', 'Completed'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('error', 'Error'),
    ]
    
    SYSTEM_CHOICES = [
        ('external_los', 'External LOS'),
        ('broker_pos', 'Broker POS'),
        ('other', 'Other'),
    ]

    PRIORITY_CHOICES = [
        ('low', 'Low'),
        ('medium', 'Medium'),
        ('high', 'High'),
    ]
    
    loan_id = models.CharField(max_length=50, unique=True)
    amount = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        validators=[MinValueValidator(Decimal('0.01'))]
    )
    # address = models.TextField(blank=True, null=True, help_text="Property address for the loan application")
    system = models.CharField(max_length=50, choices=SYSTEM_CHOICES, default='broker_pos', help_text="System from which the loan application originated")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='new')
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES, default='low', blank=True, null=True)
    origination_date = models.DateField(blank=True, null=True)
    expiration_date = models.DateField(blank=True, null=True)

    # Link to Django user model
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='loan_application',
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_loan_applications',
        help_text="User who created the loan application (loan officer/admin)."
    )
    
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    is_archived = models.BooleanField(default=False)
    
    class Meta:
        ordering = ['-created_at']
        verbose_name = "Loan Application"
        verbose_name_plural = "Loan Applications"
    
    def __str__(self):
        return f"{self.loan_id} - {self.name}"
    
    @property
    def amount_formatted(self):
        """Return formatted amount like $425,000"""
        return f"${self.amount:,.0f}"

    @property
    def name(self):
        """Get the name from form_data borrower_info_data section, fallback to user name"""
        if hasattr(self, 'form_data') and self.form_data:
            borrower_info_data = self.form_data.borrower_info_data
            if borrower_info_data and isinstance(borrower_info_data, dict):
                full_name = borrower_info_data.get('fullName')
                if full_name:
                    return shorten_name(full_name)
        
        # Fallback to user name if form_data fullName is empty
        if self.user:
            user_full_name = f"{self.user.first_name} {self.user.last_name}".strip()
            if user_full_name:
                return shorten_name(user_full_name)
            elif hasattr(self.user, 'username') and self.user.username:
                return self.user.username
        
        return "Unknown"

    @property
    def address(self):
        """Get the address from form_data borrower_info_data section"""
        try:
            if self.form_data:
                borrower_info_data = self.form_data.borrower_info_data
                if isinstance(borrower_info_data, dict):
                    address = borrower_info_data.get('address')
                    if address and address.strip():
                        return address.strip()
        except LoanAppFormData.DoesNotExist:
            pass
        return "Unknown"

    def clean(self):
        """Validate that the user has the loan_applicant role"""
        if self.user:
            # Check if user has the loan_applicant role
            if not self.user.roles.filter(name='loan_applicant').exists():
                raise ValidationError("Only users with 'loan_applicant' role can have a loan application.")

    def _calculate_expiration_date(self, base_date=None):
        base = base_date or self.origination_date
        if not base:
            return None
        return base + timedelta(days=60)
    
    def save(self, *args, **kwargs):
        """Override save to call clean validation"""
        if self.origination_date:
            should_sync_expiration = self.expiration_date is None
            if self.pk:
                previous = LoanApplication.objects.filter(pk=self.pk).values(
                    'origination_date',
                    'expiration_date'
                ).first()
                if previous:
                    previous_origination = previous['origination_date']
                    previous_expiration = previous['expiration_date']
                    origination_changed = previous_origination != self.origination_date
                    expiration_unchanged = previous_expiration == self.expiration_date
                    expiration_was_auto = False
                    if previous_expiration is None:
                        expiration_was_auto = True
                    elif previous_origination:
                        expiration_was_auto = previous_expiration == self._calculate_expiration_date(previous_origination)
                    if origination_changed and expiration_unchanged and expiration_was_auto:
                        should_sync_expiration = True
            if should_sync_expiration:
                self.expiration_date = self._calculate_expiration_date()
        self.clean()
        super().save(*args, **kwargs)

class Identity(models.Model):
    """Model to store identities extracted from files or manually created"""
    
    @classmethod
    def get_role_choices(cls, max_co_borrowers=10):
        """Generate role choices dynamically"""
        choices = [('primary_borrower', 'Primary Borrower')]
        
        for i in range(1, max_co_borrowers + 1):
            choices.append((f'co_borrower{i}', f'Co-borrower {i}'))
        
        choices.append(('unknown', 'Unknown'))
        return choices
    
    ROLE_CHOICES = get_role_choices.__func__(None, max_co_borrowers=20)

    loan_application = models.ForeignKey(
        LoanApplication, 
        on_delete=models.CASCADE, 
        related_name='identities'
    )
    file = models.ForeignKey(
        'core.UploadedFile',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='identities',
        help_text="File from which this identity was extracted (null for manual entries)"
    )
    name = models.CharField(
        max_length=100,
        blank=True,
        help_text="Name of the person or entity (can be blank if unknown)"
    )
    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES,
        default='unknown',
        help_text="Role of the person or entity in the loan application"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "Identities"
        unique_together = ('loan_application', 'file', 'name', 'role')
        indexes = [
            models.Index(fields=['loan_application', 'role']),
            models.Index(fields=['loan_application', 'file']),
        ]
    
    @property
    def is_manual(self):
        """Check if this identity was manually created (no associated file)"""
        return self.file is None
    
    def __str__(self):
        name_display = self.name if self.name else "Unnamed"
        return f"{name_display} ({self.get_role_display()})"

    @classmethod
    def get_role_counts(cls, loan_application):
        """Get count of identities per role for a loan application"""
        return cls.objects.filter(
            loan_application=loan_application
        ).values('role').annotate(
            count=Count('role')
        ).order_by('role')

class LoanAppFormData(models.Model):
    """
    Separate model to store form data for loan applications
    """
    loan_application = models.OneToOneField(
        LoanApplication,
        on_delete=models.CASCADE,
        related_name='form_data',
        primary_key=True
    )
    
    # Individual JSON fields for each section
    borrower_info_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_borrower_info_data,
        help_text="Borrower personal information"
    )

    all_borrowers_data = models.JSONField(
        blank=True,
        null=True,
        default=get_default_all_borrowers_data,
        help_text="All borrowers data (per borrower, per page)"
    )
    
    # income_data = models.JSONField(
    #     blank=True, 
    #     null=True, 
    #     default=get_default_income_data,
    #     help_text="Income and employment information"
    # )
    
    assets_liabilities_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_assets_liabilities_data,
        help_text="Assets and liabilities information"
    )
    
    real_estate_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_real_estate_data,
        help_text="Real estate owned information"
    )
    
    loan_property_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_loan_property_data,
        help_text="Loan and property information"
    )
    
    declarations_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_declarations_data,
        help_text="Borrower declarations and disclosures"
    )
    
    acknowledgments_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_acknowledgments_data,
        help_text="Acknowledgments and signatures"
    )
    
    military_service_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_military_service_data,
        help_text="Military service information"
    )
    
    demographics_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_demographics_data,
        help_text="Demographic information"
    )
    
    review_submit_data = models.JSONField(
        blank=True, 
        null=True, 
        default=get_default_review_submit_data,
        help_text="Review and submission data"
    )
    
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        verbose_name = "Loan Application Form Data"
        verbose_name_plural = "Loan Application Form Data"
    
    def __str__(self):
        return f"Form Data for {self.loan_application.loan_id}"


class LoanAppBorrowerIncome(models.Model):
    """
    Model to store income information for each borrower in loan applications
    """
    
    INCOME_TYPE_CHOICES = [
        ('employment', 'Employment Income'),
        ('other', 'Other Income Sources'),
    ]
    
    form_data = models.ForeignKey(
        LoanAppFormData,
        on_delete=models.CASCADE,
        related_name='borrower_income'
    )
    
    identity = models.ForeignKey(
        Identity,
        on_delete=models.CASCADE,
        related_name='income_records',
        help_text="Identity/borrower this income belongs to"
    )
    
    file = models.ForeignKey(
        'core.UploadedFile',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='borrower_income',
        help_text="File from which this borrower income detail was extracted"
    )

    income_type = models.CharField(
        max_length=15,
        choices=INCOME_TYPE_CHOICES,
        help_text="Type of income this record represents"
    )

    validation_errors = models.JSONField(
        default=list,
        blank=True,
        help_text="Stores a list of validation error messages as strings."
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'loan_app_borrower_income'
        verbose_name = 'Loan Application Borrower Income'
        verbose_name_plural = 'Loan Application Borrower Incomes'

    def clean(self):
        from django.core.exceptions import ValidationError
        
        # Ensure form_data and identity belong to the same loan application
        if self.form_data.loan_application != self.identity.loan_application:
            raise ValidationError("Form data and identity must belong to the same loan application")
        
        if self.pk:  # Only validate existing records
            employment_exists = self.employment_details.exists()
            other_income_exists = self.other_income_sources.exists()
            
            # Ensure only one type of details exists
            if employment_exists and other_income_exists:
                raise ValidationError("Income record cannot have both employment details and other income sources")
            
            # Ensure income_type matches the actual details
            if self.income_type == 'employment' and not employment_exists:
                raise ValidationError("Employment income type must have employment details")
            elif self.income_type == 'other' and not other_income_exists:
                raise ValidationError("Other income type must have other income sources")

    def __str__(self):
        return f"{self.identity.name or self.identity.role} - {self.get_income_type_display()}"


class LoanAppEmploymentDetail(models.Model):
    """
    Model to store employment details for a borrower's income
    """
    EMPLOYMENT_TYPE_CHOICES = [
        ('current', 'Current Employment'),
        ('additional', 'Additional Employment'),
        ('previous', 'Previous Employment'),
    ]

    borrower_income = models.ForeignKey(
        LoanAppBorrowerIncome,
        on_delete=models.CASCADE,
        related_name='employment_details'
    )
    
    employment_type = models.CharField(
        max_length=15,
        choices=EMPLOYMENT_TYPE_CHOICES,
        default='current'
    )
    
    # Employment Applies Flag
    employment_applies = models.BooleanField(default=True)
    
    # Employer Information
    employer_name = models.CharField(max_length=255, blank=True, null=True)
    employer_phone = models.CharField(max_length=20, blank=True, null=True)
    employer_address = models.CharField(max_length=255, blank=True, null=True)
    employer_unit = models.CharField(max_length=50, blank=True, null=True)
    employer_city = models.CharField(max_length=100, blank=True, null=True)
    employer_state = models.CharField(max_length=50, blank=True, null=True)
    employer_zip = models.CharField(max_length=20, blank=True, null=True)
    employer_country = models.CharField(max_length=100, blank=True, null=True)
    
    # Position Information
    position = models.CharField(max_length=255, blank=True, null=True)
    start_date = models.DateField(blank=True, null=True)
    end_date = models.DateField(blank=True, null=True)  # For previous employment
    years_in_position = models.PositiveIntegerField(default=0)
    months_in_position = models.PositiveIntegerField(default=0)
    
    # Employment Status
    employed_by_transaction_party = models.BooleanField(default=False)
    self_employed = models.BooleanField(default=False)
    owner_share_25pc_or_more = models.BooleanField(default=False)
    
    # Income Information
    base_salary = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    stale = models.BooleanField(
        default=False,
        help_text="Indicates if the paystub data is stale"
    )
    explanation = models.JSONField(
        default=list,
        blank=True,
        help_text="Array of explanation strings for base salary calculation"
    )
    pay_frequency_used = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Pay frequency method used in calculations (e.g., 'explicit_annual')"
    )
    base_components_used = models.JSONField(
        default=dict,
        blank=True,
        help_text="Object containing base components used in salary calculation"
    )
    overtime = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    bonus = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    commission = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    military_entitlement = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    other_income = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    monthly_business_income = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    
    # For previous employment - general monthly income
    monthly_income = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))],
        help_text="Used primarily for previous employment"
    )
    paystub_start_date = models.CharField(max_length=255, blank=True, null=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'loan_app_employment_detail'
        verbose_name = 'Loan Application Employment Detail'
        verbose_name_plural = 'Loan Application Employment Details'

    def __str__(self):
        return f"{self.borrower_income.identity} - {self.get_employment_type_display()}"


class LoanAppOtherIncomeSource(models.Model):
    """
    Model to store other income sources for a borrower's income
    """
    OTHER_INCOME_TYPE_CHOICES = [
        ('', 'Select Source'),
        ('alimony', 'Alimony'),
        ('automobile_allowance', 'Automobile Allowance'),
        ('boarder_income', 'Boarder Income'),
        ('capital_gains', 'Capital Gains'),
        ('child_support', 'Child Support'),
        ('disability', 'Disability'),
        ('foster_care', 'Foster Care'),
        ('housing_parsonage', 'Housing or Parsonage'),
        ('interest_dividends', 'Interest and Dividends'),
        ('mortgage_credit_certificate', 'Mortgage Credit Certificate'),
        ('mortgage_differential_payments', 'Mortgage Differential Payments'),
        ('notes_receivable', 'Notes Receivable'),
        ('public_assistance', 'Public Assistance'),
        ('retirement', 'Retirement (e.g., Pension, IRA)'),
        ('royalty_payments', 'Royalty Payments'),
        ('separate_maintenance', 'Separate Maintenance'),
        ('social_security', 'Social Security'),
        ('trust', 'Trust'),
        ('unemployment_benefits', 'Unemployment Benefits'),
        ('va_compensation', 'VA Compensation'),
        ('other', 'Other'),
    ]

    borrower_income = models.ForeignKey(
        LoanAppBorrowerIncome,
        on_delete=models.CASCADE,
        related_name='other_income_sources'
    )
    
    income_type = models.CharField(
        choices=OTHER_INCOME_TYPE_CHOICES,
        default='other'
    )
    
    income_description = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="Description of the income source"
    )
    
    monthly_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0.00'))]
    )
    
    is_continuing = models.BooleanField(
        default=True,
        help_text="Whether this income will continue for the next 3 years"
    )
    
    source_name = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="Name of the income source (e.g., company name, property address)"
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'loan_app_other_income_source'
        verbose_name = 'Loan Application Other Income Source'
        verbose_name_plural = 'Loan Application Other Income Sources'

    def __str__(self):
        return f"{self.borrower_income.identity} - {self.get_income_type_display()}"


class LoanAppPageStatus(models.Model):
    """
    Separate model to store page statuses for loan applications
    """
    loan_application = models.OneToOneField(
        LoanApplication,
        on_delete=models.CASCADE,
        related_name='page_statuses',
        primary_key=True
    )
    page_statuses = models.JSONField(
        blank=True, 
        null=True, 
        help_text="Status of each page in the loan application", 
        default=get_default_page_statuses
    )
    
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        verbose_name = "Loan Application Page Status"
        verbose_name_plural = "Loan Application Page Statuses"
    
    def __str__(self):
        return f"Page Status for {self.loan_application.loan_id}"

    @property
    def progress_percentage(self):
        """
        Calculate the progress percentage based on completed pages.
        Returns the percentage of pages that have 'Completed' status.
        """
        if not self.page_statuses or not isinstance(self.page_statuses, dict):
            return 0
        
        total_pages = len(self.page_statuses)
        if total_pages == 0:
            return 0
        
        completed_pages = sum(1 for status in self.page_statuses.values() if status == "Completed")
        progress = (completed_pages / total_pages) * 100
        return round(progress)
