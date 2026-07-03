from typing import Dict, Tuple
from ..models import Identity
from ..utils.normalize_borrowers import normalize_extracted_borrower_fields
import logging

logger = logging.getLogger('loan_application')

def update_loan_app(form_data: Dict, page_statuses: Dict, ext_data: Dict, file, loan_application=None, doc_type=None) -> Tuple[Dict, Dict]:
    """
    Apply updates to loan application form data and page statuses immutably using extracted data.
    
    Args:
        form_data (Dict): Current form data containing loan application information
        page_statuses (Dict): Current status tracking for different form sections/pages
        ext_data (Dict): loan_data coming in as extracted data - from external sources to merge into form_data
        loan_application: LoanApplication instance (needed for Identity lookup)
        doc_type (str): Document type (e.g., 'paystub', 'driver_license', 'passport') to control processing
    
    Returns:
        Tuple[Dict, Dict]: Updated (form_data, page_statuses) dictionaries
    """

    updated_form_data = dict(form_data)
    updated_page_statuses = dict(page_statuses)

    # Handle identity - now it should be an Identity ID, not a role string
    identity_id = ext_data.get('identity_id')  # Should be the Identity model ID
    identity_role = ext_data.get('identity', 'primary_borrower')  # Fallback role for backward compatibility
    identity_obj = None

    if loan_application and identity_id:
        try:
            identity_obj = Identity.objects.get(
                loan_application=loan_application,
                id=identity_id
            )
        except Identity.DoesNotExist:
            identity_obj = None

    ext_data = normalize_extracted_borrower_fields(ext_data, identity=identity_obj)

    # Handle income section with new table-based structure
    # Only process income for income-related document types
    if 'income' in form_data and _is_income_document_type(doc_type):
        updated_income_data = _update_income_section(
            form_data['income'],
            ext_data,
            identity_id,
            identity_role,
            loan_application,
            file
        )
        if updated_income_data != form_data['income']:
            updated_form_data['income'] = updated_income_data
            # Update page status if it was pending
            if updated_page_statuses.get('income') == 'Pending':
                updated_page_statuses['income'] = 'In Progress'

    # Handle all other sections (non-income) - keep existing logic
    for section_name, section_data in form_data.items():
        if section_name == 'income' or not isinstance(section_data, dict):
            continue

        section_updates = {}
        section_changed = False

        # Process each extracted field
        for ext_field, ext_value in ext_data.items():
            # Skip if value is None or empty or if field is validation error or identity
            if ext_value is None or ext_value == "" or ext_field in ['identity', 'identity_id', 'validation_error']:
                continue

            # Check if this field requires primary_borrower role
            if _requires_primary_borrower(ext_field) and identity_role != 'primary_borrower':
                continue  # Skip this field if not primary borrower

            # Skip income fields as they're handled separately
            if _is_income_field(ext_field):
                continue

            # Special array fields
            if ext_field in ARRAY_FIELD_HANDLERS:
                if section_name == ARRAY_FIELD_HANDLERS[ext_field]['section']:
                    if isinstance(ext_value, list):
                        # For arrays like bankAccounts, simply append to existing
                        current_array = section_updates.get(ext_field, section_data.get(ext_field, []))
                        new_items = []
                        for item in ext_value:
                            # Check if this exact item already exists by comparing all values
                            is_duplicate = False
                            for existing in current_array:
                                if item == existing:  # Direct comparison of all dict values
                                    is_duplicate = True
                                    break
                            # Only add if not a duplicate
                            if not is_duplicate:
                                new_items.append(item)
                        if new_items:
                            section_updates[ext_field] = current_array + new_items
                            section_changed = True
                    else:
                        # Single item - add to array if not exact duplicate
                        current_array = section_updates.get(ext_field, section_data.get(ext_field, []))
                        if ext_value not in current_array:
                            section_updates[ext_field] = current_array + [ext_value]
                            section_changed = True
                continue

            # Direct field mapping
            if ext_field in section_data:
                current_value = section_data[ext_field]

                # Handle list fields (append if not duplicate)
                if isinstance(current_value, list):
                    if ext_value not in current_value:
                        section_updates[ext_field] = current_value + [ext_value]
                        section_changed = True
                        
                # Handle scalar fields (update if empty)
                elif _is_empty_value(current_value):
                    section_updates[ext_field] = ext_value
                    section_changed = True

                # Allow boolean flips (e.g., employment applies flags)
                elif isinstance(current_value, bool) and isinstance(ext_value, bool) and current_value != ext_value:
                    section_updates[ext_field] = ext_value
                    section_changed = True

        if section_updates:
            updated_form_data[section_name] = {**section_data, **section_updates}
            # Update page status if it was pending
            if updated_page_statuses.get(section_name) == 'Pending':
                updated_page_statuses[section_name] = 'In Progress'

    return updated_form_data, updated_page_statuses

def _is_income_document_type(doc_type: str) -> bool:
    """
    Check if a document type should trigger income data processing.
    
    Args:
        doc_type (str): Document type to check
        
    Returns:
        bool: True if document type should process income data
    """
    if not doc_type:
        return False

    # Define document types that contain income-related information
    income_document_types = {
        'paystub',
    }
    
    # Normalize the document type for comparison
    normalized_doc_type = doc_type.lower().strip()
    
    return normalized_doc_type in income_document_types


def _is_income_field(field_name: str) -> bool:
    """
    Check if a field is income-related.
    """
    income_fields = {
        'employment_details', 'other_income_sources', 'income_type'  # Updated field name
    }
    return field_name in income_fields


def _update_income_section(income_data: Dict, ext_data: Dict, identity_id: int, identity_role: str, loan_application, file) -> Dict:
    """
    Update the income section with extracted data that matches table structure.
    
    Args:
        income_data (Dict): Current income data with 'incomes' array
        ext_data (Dict): Extracted data containing income fields with correct field names
        identity_id (int): Identity ID of the borrower
        identity_role (str): Identity role of the borrower (fallback)
        loan_application: LoanApplication instance for Identity lookup
    
    Returns:
        Dict: Updated income data
    """
    # Get current incomes array or initialize empty
    current_incomes = income_data.get('incomes', [])
    updated_incomes = list(current_incomes)  # Create a copy
    
    # If we don't have identity_id, try to find/create it based on role
    if not identity_id and loan_application:
        try:
            identity_obj = Identity.objects.get(
                loan_application=loan_application,
                role=identity_role
            )
            identity_id = identity_obj.id
        except Identity.DoesNotExist:
            return income_data
    
    if not identity_id:
        return income_data
    
    # Extract only income-related fields from ext_data
    income_updates = {
        'identity': identity_id,
        'file': file.id if file else None  # Include file ID to link to source file
    }
    
    # Find existing income object for this identity
    # existing_income_index = None
    # existing_income = None
    # for i, income_obj in enumerate(updated_incomes):
    #     if income_obj.get('identity') == identity_id:
    #         existing_income_index = i
    #         existing_income = income_obj
    #         break
    
    # Extract only income-related fields from ext_data
    income_updates = {'identity': identity_id}
    
    # Determine income type based on extracted data
    if 'employment_details' in ext_data and ext_data['employment_details']:
        income_updates['income_type'] = 'employment'
        employment_details = []
        for emp_detail in ext_data['employment_details']:
            # Fill in missing fields with empty values
            complete_employment = _fill_employment_defaults(emp_detail)
            employment_details.append(complete_employment)
        income_updates['employment_details'] = employment_details
    
    if 'other_income_sources' in ext_data and ext_data['other_income_sources']:
        income_updates['income_type'] = 'other'
        other_income_sources = []
        for other_income in ext_data['other_income_sources']:
            # Fill in missing fields with empty values
            complete_other_income = _fill_other_income_defaults(other_income)
            other_income_sources.append(complete_other_income)
        income_updates['other_income_sources'] = other_income_sources
    
    # Handle explicit income_type from extracted data
    if 'income_type' in ext_data:
        income_updates['income_type'] = ext_data['income_type']

    if 'validation_errors' in ext_data:
        income_updates['validation_errors'] = ext_data['validation_errors']
    
    # If no meaningful income data to update, return original data
    if len(income_updates) <= 2:  # Only identity and file fields
        return income_data

    new_income = _create_income_record_with_defaults(income_updates)
    updated_incomes.append(new_income)
    
    return {**income_data, 'incomes': updated_incomes}


def _fill_employment_defaults(employment_data: Dict) -> Dict:
    """
    Fill in missing employment fields with default empty values.
    """
    defaults = {
        'employment_type': 'current',
        'employment_applies': True,
        'employer_name': '',
        'employer_phone': '',
        'employer_address': '',
        'employer_unit': '',
        'employer_city': '',
        'employer_state': '',
        'employer_zip': '',
        'employer_country': '',
        'position': '',
        'start_date': None,
        'end_date': None,
        'years_in_position': 0,
        'months_in_position': 0,
        'employed_by_transaction_party': False,
        'self_employed': False,
        'owner_share_25pc_or_more': False,
        'base_salary': 0,
        'overtime': 0,
        'bonus': 0,
        'commission': 0,
        'military_entitlement': 0,
        'other_income': 0,
        'monthly_business_income': 0,
        'monthly_income': 0,
        'paystub_start_date': None
    }
    
    # Merge provided data with defaults
    complete_employment = {**defaults, **employment_data}
    return complete_employment


def _fill_other_income_defaults(other_income_data: Dict) -> Dict:
    """
    Fill in missing other income fields with default empty values.
    """
    defaults = {
        'income_type': 'other',
        'income_description': '',
        'monthly_amount': 0,
        'is_continuing': True,
        'source_name': '',
    }
    
    # Merge provided data with defaults
    complete_other_income = {**defaults, **other_income_data}
    return complete_other_income


def _merge_income_data(existing_income: Dict, income_updates: Dict) -> Dict:
    """Merge new income data with existing income data."""
    updated_income = dict(existing_income)
    
    # Merge employment details
    if 'employment_details' in income_updates:
        existing_employment = updated_income.get('employment_details', [])
        new_employment = income_updates['employment_details']
        
        # Merge or update employment details by type
        employment_by_type = {emp.get('employment_type', 'current'): emp for emp in existing_employment}
        
        for new_emp in new_employment:
            emp_type = new_emp.get('employment_type', 'current')
            if emp_type in employment_by_type:
                # Update existing employment record (only non-empty values)
                for field, value in new_emp.items():
                    if value not in [None, '', 0] or field in ['employment_applies', 'self_employed', 'owner_share_25pc_or_more', 'employed_by_transaction_party']:
                        employment_by_type[emp_type][field] = value
            else:
                # Add new employment record
                employment_by_type[emp_type] = new_emp
        
        updated_income['employment_details'] = list(employment_by_type.values())
    
    # Handle other income sources (replace existing)
    if 'other_income_sources' in income_updates:
        updated_income['other_income_sources'] = income_updates['other_income_sources']
    
    # Update other fields
    for key, value in income_updates.items():
        if key not in ['employment_details', 'other_income_sources']:
            updated_income[key] = value
    
    return updated_income


def _create_income_record_with_defaults(income_updates: Dict) -> Dict:
    """Create a new income record with default structure and provided updates."""
    defaults = {
        'income_type': 'employment',  # Default income type
        'employment_details': [],
        'other_income_sources': [],
    }
    
    return {**defaults, **income_updates}

def _requires_primary_borrower(field_name: str) -> bool:
    """Check if a field requires primary_borrower role to be updated"""
    primary_borrower_only_fields = {
        # Personal identification fields
        'sex',
        'dob',
        'ssn',
        'citizenship',
        'maritalStatus',
        'dependents', 'numberOfDependents',
        'fullName',
        # Add more primary borrower specific fields as needed
    }
    
    return field_name in primary_borrower_only_fields


def _is_empty_value(value) -> bool:
    """Check if a value is considered empty"""
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    if isinstance(value, (list, dict)):
        return len(value) == 0
    return False


# Configuration for different field types
ARRAY_FIELD_HANDLERS = {
    'bankAccounts': {'section': 'assets-liabilities'},
    'alternateNames': {'section': 'borrower-info'},
    'coBorrowerNames': {'section': 'borrower-info'},
    'dependentAges': {'section': 'borrower-info'},
    'formerAddresses': {'section': 'borrower-info'},
}

# NUMBERED_FIELD_PATTERNS = {
#     'otherIncomeSource': 'income',
#     'otherIncomeAmount': 'income',
#     'otherAsset': 'assets-liabilities',
#     'liability': 'assets-liabilities',
#     'otherLiability': 'assets-liabilities',
#     'property': 'real-estate',
#     'mortgage': 'real-estate',
#     # Add more patterns as needed
# }

# def _is_numbered_field_pattern(field_name: str) -> bool:
#     """Check if field follows numbered pattern (e.g., otherIncomeSource1)"""
#     for pattern in NUMBERED_FIELD_PATTERNS:
#         if field_name.startswith(pattern) and field_name[len(pattern):].isdigit():
#             return True
#     return False

# def _get_numbered_field_info(field_name: str) -> Tuple[str, str]:
#     """Extract base field name and target section"""
#     for pattern, section in NUMBERED_FIELD_PATTERNS.items():
#         if field_name.startswith(pattern):
#             return pattern, section
#     return None, None

# def _find_next_available_numbered_field(section_data: Dict, base_field_name: str) -> str:
#     """Find next available numbered field slot"""
#     index = 1
#     while index <= 10:  # Reasonable limit
#         numbered_field = f"{base_field_name}{index}"
#         if numbered_field in section_data and _is_empty_value(section_data[numbered_field]):
#             return numbered_field
#         index += 1
#     return None
