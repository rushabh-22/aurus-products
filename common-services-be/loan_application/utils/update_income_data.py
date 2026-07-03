from ..models import (
    Identity,
    LoanAppBorrowerIncome,
    LoanAppEmploymentDetail,
    LoanAppOtherIncomeSource,
)
from ..utils.address_parser import parse_employer_address
import logging

logger = logging.getLogger('loan_application')

def update_income_tables(form_data_obj, income_data):
    """
    Efficiently sync income data by updating existing records, creating new ones, and deleting removed ones.
    Used by save_form_data and loan_processing.
    
    Key Logic:
    - Each file extraction creates separate income records
    - Only updates records that match on ID (from frontend) or exact file match
    - Different files always create different records, even for same identity
    - Deletes records that are no longer present in the data
    """
    incomes = income_data.get('incomes') or []
    if not incomes:
        # If no income data provided, delete all existing records
        form_data_obj.borrower_income.all().delete()
        return
    
    identity_ids = {
        record.get('identity') for record in incomes
        if record.get('identity')
    }
    identities_by_id = {
        identity.id: identity
        for identity in Identity.objects.filter(
            loan_application=form_data_obj.loan_application,
            id__in=identity_ids
        )
    }

    # Get all existing borrower income records with their related data
    existing_borrower_incomes = list(
        form_data_obj.borrower_income.all().prefetch_related(
            'employment_details', 'other_income_sources', 'identity', 'file'
        )
    )
    existing_borrower_incomes_by_id = {bi.id: bi for bi in existing_borrower_incomes}
    existing_borrower_incomes_by_file_id = {}
    duplicate_file_ids = set()
    for borrower_income in existing_borrower_incomes:
        if not borrower_income.file_id:
            continue
        if borrower_income.file_id in existing_borrower_incomes_by_file_id:
            duplicate_file_ids.add(borrower_income.file_id)
            continue
        existing_borrower_incomes_by_file_id[borrower_income.file_id] = borrower_income
    
    processed_ids = set()
    
    for income_record in incomes:
        identity_id = income_record.get('identity')
        income_type = income_record.get('income_type', 'employment')
        income_id = income_record.get('id')  # Frontend sends ID for existing records
        file_id = income_record.get('file')  # File ID for file extractions
        validation_errors = income_record.get('validation_errors')
        
        if not identity_id:
            continue
        
        identity = identities_by_id.get(identity_id)
        if not identity:
            logger.warning(f"Identity {identity_id} not found for loan application {form_data_obj.loan_application.id}")
            continue
        
        borrower_income = None
        
        # Strategy 1: Try to find existing record by ID (for frontend updates)
        if income_id and income_id in existing_borrower_incomes_by_id:
            borrower_income = existing_borrower_incomes_by_id[income_id]
            # Update the existing record
            borrower_income.identity = identity
            borrower_income.income_type = income_type
            if 'file' in income_record:
                borrower_income.file_id = file_id
            borrower_income.validation_errors = validation_errors or []
            borrower_income.save(update_fields=['identity', 'income_type', 'file', 'validation_errors', 'updated_at'])
            
        # Strategy 2: For file extractions, try to find existing record by exact file match
        elif file_id:
            borrower_income = existing_borrower_incomes_by_file_id.get(file_id)
            if borrower_income:
                # Update the existing file-linked record
                if file_id in duplicate_file_ids:
                    logger.warning(f"Multiple income records found for file {file_id}")
                borrower_income.identity = identity
                borrower_income.income_type = income_type
                borrower_income.validation_errors = validation_errors or []
                borrower_income.save(update_fields=['identity', 'income_type', 'validation_errors', 'updated_at'])
            else:
                # Create new record for this file extraction
                borrower_income = LoanAppBorrowerIncome.objects.create(
                    form_data=form_data_obj,
                    identity=identity,
                    income_type=income_type,
                    file_id=file_id,
                    validation_errors=validation_errors or []
                )
                existing_borrower_incomes_by_file_id[file_id] = borrower_income
                
        # Strategy 3: Create new record (manual entries or new data without matching criteria)
        else:
            borrower_income = LoanAppBorrowerIncome.objects.create(
                form_data=form_data_obj,
                identity=identity,
                income_type=income_type,
                file_id=file_id  # Could be None for manual entries
            )
        if borrower_income and borrower_income.id not in existing_borrower_incomes_by_id:
            existing_borrower_incomes_by_id[borrower_income.id] = borrower_income
        
        processed_ids.add(borrower_income.id)
        
        # Update employment details
        _sync_employment_details(borrower_income, income_record.get('employment_details', []))
        
        # Update other income sources  
        _sync_other_income_sources(borrower_income, income_record.get('other_income_sources', []))
    
    # Delete borrower income records that weren't in the data
    # ids_to_delete = set(existing_borrower_incomes_by_id.keys()) - processed_ids
    # if ids_to_delete:
    #     LoanAppBorrowerIncome.objects.filter(id__in=ids_to_delete).delete()


def _sync_employment_details(borrower_income, employment_details_data):
    """Sync employment details for a borrower income record"""
    if borrower_income.income_type != 'employment':
        # If this is not an employment income, delete any existing employment details
        borrower_income.employment_details.all().delete()
        return
    
    existing_details = {ed.id: ed for ed in borrower_income.employment_details.all()}
    processed_ids = set()
    
    for emp_detail in employment_details_data:
        detail_id = emp_detail.get('id')
        employment_data = _prepare_employment_data(emp_detail)
        
        if detail_id and detail_id in existing_details:
            # Update existing employment detail
            employment_detail = existing_details[detail_id]
            for field, value in employment_data.items():
                setattr(employment_detail, field, value)
            employment_detail.save()
            processed_ids.add(detail_id)
        else:
            # Create new employment detail
            new_detail = LoanAppEmploymentDetail.objects.create(
                borrower_income=borrower_income,
                **employment_data
            )
            processed_ids.add(new_detail.id)
    
    # Delete employment details that weren't in the data
    ids_to_delete = set(existing_details.keys()) - processed_ids
    if ids_to_delete:
        LoanAppEmploymentDetail.objects.filter(id__in=ids_to_delete).delete()


def _sync_other_income_sources(borrower_income, other_income_sources_data):
    """Sync other income sources for a borrower income record"""
    if borrower_income.income_type != 'other':
        # If this is not an other income type, delete any existing other income sources
        borrower_income.other_income_sources.all().delete()
        return
    
    existing_sources = {ois.id: ois for ois in borrower_income.other_income_sources.all()}
    processed_ids = set()
    
    for other_income in other_income_sources_data:
        # Skip empty records
        if not other_income.get('income_type') and not (other_income.get('monthly_amount', 0) > 0):
            continue
            
        source_id = other_income.get('id')
        
        other_income_data = {
            'income_type': other_income.get('income_type', 'other'),
            'income_description': other_income.get('income_description', ''),
            'monthly_amount': _safe_decimal_conversion(other_income.get('monthly_amount', 0)),
            'is_continuing': other_income.get('is_continuing', True),
            'source_name': other_income.get('source_name', ''),
        }
        
        if source_id and source_id in existing_sources:
            # Update existing other income source
            income_source = existing_sources[source_id]
            for field, value in other_income_data.items():
                setattr(income_source, field, value)
            income_source.save()
            processed_ids.add(source_id)
        else:
            # Create new other income source
            new_source = LoanAppOtherIncomeSource.objects.create(
                borrower_income=borrower_income,
                **other_income_data
            )
            processed_ids.add(new_source.id)
    
    # Delete other income sources that weren't in the data
    ids_to_delete = set(existing_sources.keys()) - processed_ids
    if ids_to_delete:
        LoanAppOtherIncomeSource.objects.filter(id__in=ids_to_delete).delete()


def _prepare_employment_data(emp_detail):
    """Prepare employment data for database insertion/update"""
    employer_address = emp_detail.get('employer_address', '')
    employer_unit = emp_detail.get('employer_unit', '')
    employer_city = emp_detail.get('employer_city', '')
    employer_state = emp_detail.get('employer_state', '')
    employer_zip = emp_detail.get('employer_zip', '')
    employer_country = emp_detail.get('employer_country', '')

    if employer_address and not all([employer_unit, employer_city, employer_state, employer_zip, employer_country]):
        parsed = parse_employer_address(employer_address)
        if parsed:
            if not employer_unit:
                employer_unit = parsed.get('unit', '') or employer_unit
            if not employer_city:
                employer_city = parsed.get('city', '') or employer_city
            if not employer_state:
                employer_state = parsed.get('state', '') or employer_state
            if not employer_zip:
                employer_zip = parsed.get('postal_code', '') or employer_zip
            if not employer_country:
                employer_country = parsed.get('country', '') or employer_country

    return {
        'employment_type': emp_detail.get('employment_type', 'current'),
        'employment_applies': emp_detail.get('employment_applies', True),
        'employer_name': emp_detail.get('employer_name', ''),
        'employer_phone': emp_detail.get('employer_phone', ''),
        'employer_address': employer_address,
        'employer_unit': employer_unit,
        'employer_city': employer_city,
        'employer_state': employer_state,
        'employer_zip': employer_zip,
        'employer_country': employer_country,
        'position': emp_detail.get('position', ''),
        'start_date': emp_detail.get('start_date'),
        'end_date': emp_detail.get('end_date'),
        'years_in_position': emp_detail.get('years_in_position', 0),
        'months_in_position': emp_detail.get('months_in_position', 0),
        'employed_by_transaction_party': emp_detail.get('employed_by_transaction_party', False),
        'self_employed': emp_detail.get('self_employed', False),
        'owner_share_25pc_or_more': emp_detail.get('owner_share_25pc_or_more', False),
        'base_salary': _safe_decimal_conversion(emp_detail.get('base_salary', 0)),
        'stale': emp_detail.get('stale', False),
        'explanation': emp_detail.get('explanation', []),
        'pay_frequency_used': emp_detail.get('pay_frequency_used', ''),
        'base_components_used': emp_detail.get('base_components_used', {}),
        'overtime': _safe_decimal_conversion(emp_detail.get('overtime', 0)),
        'bonus': _safe_decimal_conversion(emp_detail.get('bonus', 0)),
        'commission': _safe_decimal_conversion(emp_detail.get('commission', 0)),
        'military_entitlement': _safe_decimal_conversion(emp_detail.get('military_entitlement', 0)),
        'other_income': _safe_decimal_conversion(emp_detail.get('other_income', 0)),
        'monthly_business_income': _safe_decimal_conversion(emp_detail.get('monthly_business_income', 0)),
        'monthly_income': _safe_decimal_conversion(emp_detail.get('monthly_income', 0)),
        'paystub_start_date': emp_detail.get('paystub_start_date'),
    }


def _safe_decimal_conversion(value):
    """Safely convert a value to Decimal"""
    from decimal import Decimal, InvalidOperation
    
    if value is None or value == '':
        return Decimal('0.00')
    
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return Decimal('0.00')
