import json
from django.db import transaction
from django.core.exceptions import ObjectDoesNotExist
from core.models import UploadedFile, DocumentType, ExtractedData, ExtractionLog
from ..models import (
    Identity, 
    LoanAppFormData, 
    LoanAppPageStatus
)
from ..serializers import LoanAppBorrowerIncomeSerializer
from .validate_results import validate_results
from .extract_loan_data import extract_loan_data
from .update_loan_app import update_loan_app
from .data_extractors_1003.w2 import w2_identity_extractor
from .data_extractors_1003.invoice import invoice_identity_extractor
from .data_extractors_1003.bank_statement import bankstatement_identity_extractor
from .data_extractors_1003.paystub import paystub_identity_extractor
from .data_extractors_1003.drivers_license import drivers_license_identity_extractor
from .data_extractors_1003.passport import passport_identity_extractor
from .data_extractors_1003.loan_mortgage_statements_extractor import mortgage_identity_extractor
from .utils.name_compare import names_match
from ..utils.update_income_data import update_income_tables
from ..utils.normalize_borrowers import update_all_borrowers_from_extracted
from accounts.notification_service import (
    trigger_event,
    has_cross_document_discrepancy,
    finalize_upload_batch_notification,
)
import logging

logger = logging.getLogger('loan_application')

IDENTITY_EXTRACTOR_MAP = {
    'passport': passport_identity_extractor,
    'drivers_license': drivers_license_identity_extractor,
    'us_tax_form_w-2': w2_identity_extractor,
    'us_tax_form_w_2': w2_identity_extractor,
    'invoice': invoice_identity_extractor,
    'bank_statement': bankstatement_identity_extractor,
    'bankstatement': bankstatement_identity_extractor,  # alias for common name variants
    'paystub': paystub_identity_extractor,
    'loan_mortage_statements': mortgage_identity_extractor,  # normalized doc type for mortgage statements
    'loan_mortgage_statement': mortgage_identity_extractor,  # alias with corrected spelling
}

class CustomJSONEncoder(json.JSONEncoder):
    def default(self, obj):
        if hasattr(obj, '__dict__'):
            return obj.__dict__
        return super(CustomJSONEncoder, self).default(obj)

def process_loan_data(processing_task):
    """Trigger tasks when document processing completes"""
    uploaded_file = None
    # Helper to normalize validation errors from various sources
    def _append_validation_errors(src_errors, dest_list):
        for err in src_errors or []:
            if isinstance(err, dict) and 'type' in err and 'data' in err:
                dest_list.append(err)
            elif isinstance(err, dict):
                dest_list.append({
                    'type': err.get('type', 'loan_validation'),
                    'data': err.get('data', err)
                })
            else:
                dest_list.append({
                    'type': 'loan_validation',
                    'data': err
                })

    try:
        # Log the start of the loan data extraction and mapping tasks
        # logger.debug(f"Extracting loan data and mapping in processing task {processing_task.id}")
        processing_task.status = 'validating'
        processing_task.save()
        
        # Get file related to this processing task.
        try:
            file = UploadedFile.objects.get(task=processing_task)
            uploaded_file = file
        except UploadedFile.DoesNotExist:
            logger.error(f"No file found for processing task {processing_task.id}")
            return

        # Assign doc_type from task to the file.
        document_type = DocumentType.objects.filter(name=processing_task.doc_type).first()
        if not document_type:
            logger.warning(f"DocumentType '{processing_task.doc_type}' not found, using 'Other'")
            document_type = DocumentType.objects.filter(name="Other").first()

        if document_type:
            file.document_type = document_type
        
        # Get the result from the processing task.
        result = processing_task.result_data
        if not result:
            logger.error(f"No result found for processing task {processing_task.id}")
            _safe_extraction_log(uploaded_file, processing_task, 'error', "No extracted result returned from docservice", model=getattr(document_type, 'model', None))
            return
        
        # Get schema based on doc_type and validate result if schema is available
        schema_available = bool(document_type and document_type.schema)
        validation_errors = []
        loan_validation_errors = []
        
        if schema_available:
            result, validation_errors = validate_results(result, document_type.schema)
        
        # logger.info(f"Data extraction completed for file {file_id} using model {model} with result: {result}")
        
        # Get loan application linked to this file.
        loan_application = file.loan_application
        if not loan_application:
            logger.error(f"No loan application found for file {file.id}")
            return
        
        # Get identities and form_data for this loan application.
        existing_identities = list(loan_application.identities.all())

        # Check if the document has a identity match and extract loan data. Or save it as a new unknown identity.
        doc_type_name = document_type.name if document_type else (processing_task.doc_type or "other")
        doc_type_normalized = (
            doc_type_name.lower()
            .replace(' ', '_')
            .replace('-', '_')
            .replace("'", '')
        )
        logger.info(f"Processing loan data for doc type: {doc_type_normalized}")
        extractor_func = IDENTITY_EXTRACTOR_MAP.get(doc_type_normalized)
        verified_match = ''
        match_result = False
        loan_data = None
        if extractor_func:
            name = extractor_func(result)

            if name:
                matched_identity = None
                file_identities = [
                    identity for identity in existing_identities
                    if identity.file_id == file.id and _is_role_valid(identity.role, doc_type_normalized)
                ]
                if file_identities:
                    for identity in file_identities:
                        if names_match(identity.name, name):
                            matched_identity = identity
                            break
                    if not matched_identity:
                        matched_identity = file_identities[0]

                if matched_identity:
                    verified_match = matched_identity.role
                    loan_data = extract_loan_data(result, doc_type_normalized, matched_identity)
                    if loan_data and 'validation_errors' in loan_data:
                        _append_validation_errors(
                            loan_data.get('validation_errors'),
                            loan_validation_errors
                        )
                    file.loan_data = loan_data
                    match_result = True
                else:
                    # Go through existing identities to check for matches
                    for identity in existing_identities:
                        match_result = names_match(identity.name, name)
                        # logger.debug(f"names_match('{identity.name}', '{name}') = {match_result}")
                        if match_result:
                            # logger.debug(f"MATCH FOUND! Checking role: '{identity.role}'")
                            # If a match is found, check if role is validated
                            if _is_role_valid(identity.role, doc_type_normalized):
                                verified_match = identity.role
                                loan_data = extract_loan_data(result, doc_type_normalized, identity)
                                # Extract validation errors from loan_data if available
                                if loan_data and 'validation_errors' in loan_data:
                                    _append_validation_errors(
                                        loan_data.get('validation_errors'),
                                        loan_validation_errors
                                    )
                                file.loan_data = loan_data
                            break
                    # If no match found, create a new identity
                    if not match_result:
                        new_identity = Identity(
                            loan_application=loan_application,
                            file=file,
                            name=name,
                            role='unknown'
                        )
                        new_identity.save()

                        # Extract loan data for the new identity as well
                        loan_data = extract_loan_data(result, doc_type_normalized, new_identity)
                        if loan_data and 'validation_errors' in loan_data:
                            _append_validation_errors(
                                loan_data.get('validation_errors'),
                                loan_validation_errors
                            )
                        verified_match = new_identity.role
                        match_result = True
            elif not existing_identities and isinstance(result, dict):
                # Safety net: if extractor returned no name but we have a fullName in result, create unknown identity
                fallback_name = result.get('fullName') or result.get('AccountHolderName') or result.get('name')
                if fallback_name:
                    try:
                        new_identity, _created = Identity.objects.get_or_create(
                            loan_application=loan_application,
                            file=file,
                            name=fallback_name,
                            defaults={'role': 'unknown'}
                        )
                        verified_match = new_identity.role
                        match_result = True
                    except IntegrityError:
                        pass

        # Update file status and save.
        # Combine existing validation errors with loan validation errors
        all_validation_errors = validation_errors + loan_validation_errors

        # Save to extracted data model - use update_or_create to handle duplicates
        extracted_data_record, created = ExtractedData.objects.update_or_create(
            uploaded_file=file,
            defaults={
                'validated_data': result,
                'validation_errors': all_validation_errors
            }
        )
        
        file.status = 'completed'
        file.save()
        finalize_upload_batch_notification(file)

        notification_anchor = loan_application.user or file.host
        if notification_anchor:
            notification_context = {
                'document_name': file.name,
                'document_type': file.document_type.name if file.document_type else '',
                'loan_id': getattr(loan_application, 'loan_id', ''),
                'borrower_name': getattr(loan_application, 'name', ''),
                'issue_count': len(all_validation_errors),
            }
            trigger_event('data_processed', notification_anchor, context=notification_context)
            if has_cross_document_discrepancy(all_validation_errors):
                trigger_event('validation_failed', notification_anchor, context=notification_context)
            else:
                trigger_event('validation_passed', notification_anchor, context=notification_context)
        
        # If verified match, update the loan application's form data and page statuses with the loan data.
        # logger.debug(f"Processing completed for file {file.name} with id {file.id}. Verified match: {verified_match}")
        if extractor_func and verified_match:
            with transaction.atomic():
                try:
                    
                    # Get the form data with lock
                    form_data_obj = LoanAppFormData.objects.select_for_update().get(loan_application=loan_application)

                    # Get current income data
                    current_income_data = {'incomes': []}
                    if hasattr(form_data_obj, 'borrower_income'):
                        borrower_income = form_data_obj.borrower_income.all().prefetch_related(
                            'employment_details', 'other_income_sources', 'identity'
                        )
                        current_income_data = {
                            'incomes': LoanAppBorrowerIncomeSerializer(borrower_income, many=True).data
                        }
                    
                    # Reconstruct current form data from individual fields
                    # _log_income_summary(current_income_data, "Current income data before update")
                    current_form_data = {
                        'borrower-info': form_data_obj.borrower_info_data or {},
                        'income': current_income_data,
                        'assets-liabilities': form_data_obj.assets_liabilities_data or {},
                        'real-estate': form_data_obj.real_estate_data or {},
                        'loan-property': form_data_obj.loan_property_data or {},
                        'declarations': form_data_obj.declarations_data or {},
                        'acknowledgments': form_data_obj.acknowledgments_data or {},
                        'military-service': form_data_obj.military_service_data or {},
                        'demographics': form_data_obj.demographics_data or {},
                        'review-submit': form_data_obj.review_submit_data or {},
                    }

                    # Get the page statuses with lock  
                    page_status_obj = LoanAppPageStatus.objects.select_for_update().get(loan_application=loan_application)
                    current_page_statuses = page_status_obj.page_statuses or {}

                    # Update form data with loan data (merge, don't overwrite)
                    # logger.debug(f"Updating form_data using loan_data for file {file.name}")
                    updated_form_data, updated_page_statuses = update_loan_app(
                        current_form_data, 
                        current_page_statuses, 
                        loan_data,
                        file,
                        loan_application=loan_application,
                        doc_type=doc_type_normalized
                    )
                    
                    sections_changed = []

                    # Update individual fields from the updated form data - only if they changed
                    if updated_form_data.get('borrower-info') != current_form_data.get('borrower-info'):
                        form_data_obj.borrower_info_data = updated_form_data['borrower-info']
                        sections_changed.append('borrower-info')

                    if updated_form_data.get('assets-liabilities') != current_form_data.get('assets-liabilities'):
                        form_data_obj.assets_liabilities_data = updated_form_data['assets-liabilities']
                        sections_changed.append('assets-liabilities')

                    if updated_form_data.get('real-estate') != current_form_data.get('real-estate'):
                        form_data_obj.real_estate_data = updated_form_data['real-estate']
                        sections_changed.append('real-estate')

                    if updated_form_data.get('loan-property') != current_form_data.get('loan-property'):
                        form_data_obj.loan_property_data = updated_form_data['loan-property']
                        sections_changed.append('loan-property')

                    if updated_form_data.get('declarations') != current_form_data.get('declarations'):
                        form_data_obj.declarations_data = updated_form_data['declarations']
                        sections_changed.append('declarations')

                    if updated_form_data.get('acknowledgments') != current_form_data.get('acknowledgments'):
                        form_data_obj.acknowledgments_data = updated_form_data['acknowledgments']
                        sections_changed.append('acknowledgments')

                    if updated_form_data.get('military-service') != current_form_data.get('military-service'):
                        form_data_obj.military_service_data = updated_form_data['military-service']
                        sections_changed.append('military-service')

                    if updated_form_data.get('demographics') != current_form_data.get('demographics'):
                        form_data_obj.demographics_data = updated_form_data['demographics']
                        sections_changed.append('demographics')

                    if updated_form_data.get('review-submit') != current_form_data.get('review-submit'):
                        form_data_obj.review_submit_data = updated_form_data['review-submit']
                        sections_changed.append('review-submit')

                    identity_obj = None
                    identity_id = loan_data.get('identity_id') if loan_data else None
                    if identity_id:
                        try:
                            identity_obj = loan_application.identities.get(id=identity_id)
                        except Identity.DoesNotExist:
                            identity_obj = None

                    if identity_obj:
                        updated_all_borrowers = update_all_borrowers_from_extracted(
                            form_data_obj.all_borrowers_data or [],
                            loan_data,
                            identity_obj,
                            updated_form_data
                        )
                        if updated_all_borrowers != (form_data_obj.all_borrowers_data or []):
                            form_data_obj.all_borrowers_data = updated_all_borrowers
                            sections_changed.append('all-borrowers')

                    # Check if income data actually changed
                    income_changed = updated_form_data.get('income') != current_form_data.get('income')
                    
                    # Save the form data updates
                    # Only save if something actually changed
                    if sections_changed or income_changed:
                        if sections_changed:
                            logger.debug(f"Sections changed: {sections_changed}")
                        form_data_obj.save()
                        
                        # Handle income data separately - ONLY update if income section actually changed
                        if income_changed and updated_form_data.get('income'):
                            # _log_income_summary(updated_form_data['income'], "Updated income data after processing")
                            _update_income_data(form_data_obj, updated_form_data['income'], file)
                        # elif income_changed:
                        #     logger.debug("Income section was cleared/removed")
                    # else:
                    #     logger.debug("No changes detected in form data - skipping database update")
                    
                    page_status_obj.page_statuses = updated_page_statuses
                    page_status_obj.save()

                except ObjectDoesNotExist as e:
                    logger.error(f"Required objects not found for loan application {loan_application.id}: {e}")
                except Exception as e:
                    logger.error(f"Error updating loan application data: {e}")
                    raise  # Re-raise to trigger rollback
        
        # Update processing task and file status to completed.
        processing_task.status = 'validated'
        processing_task.save()
        # logger.debug(f"Processing completed for task {processing_task.id}")
    except Exception as e:
        logger.error(f"Error triggering completion tasks: {e}")
        _safe_extraction_log(uploaded_file, processing_task, 'error', f"Error in process_loan_data: {e}")


def _safe_extraction_log(uploaded_file, processing_task, status, message):
    """
    Create an ExtractionLog entry safely without raising.
    """
    if not uploaded_file:
        return
    try:
        ExtractionLog.objects.create(
            uploaded_file=uploaded_file,
            status=status,
            model=getattr(processing_task, 'doc_type', None),
            message=message,
            raw_data=getattr(processing_task, 'result_data', None),
            validation_errors=[]
        )
    except Exception as log_err:
        logger.error(f"Failed to create extraction log: {log_err}")

def loan_data_error(processing_task, error_message=None):
    """Handle tasks when document processing fails"""
    try:
        uploaded_files = processing_task.uploaded_files.all()
        
        for uploaded_file in uploaded_files:
            # Update file status
            uploaded_file.status = 'error'
            uploaded_file.save()
            finalize_upload_batch_notification(uploaded_file)
            
            logger.error(f"Processing failed for file {uploaded_file.id}: {error_message}")
            
            # Optional failure handling tasks:
            # send_failure_notification.delay(uploaded_file.id, error_message)
            
    except Exception as e:
        logger.error(f"Error handling failure tasks: {e}")

def _is_role_valid(role, doc_type_normalized):
    """
    Check if a role is valid for a given document type.
    
    Args:
        role (str): The identity role (e.g., 'primary_borrower', 'co_borrower1')
        doc_type_normalized (str): The normalized document type name
        
    Returns:
        bool: True if the role is valid for the document type, False otherwise
    """
    # For driver's license and passport, allow primary and co-borrowers
    if doc_type_normalized in ['drivers_license', 'passport']:
        return role == 'primary_borrower' or role.startswith('co_borrower')
    
    # For other document types, allow both primary borrower and co-borrowers
    return role == 'primary_borrower' or role.startswith('co_borrower')


def _update_income_data(form_data_obj, income_data, file):
    """
    Process extracted income data from files and update the normalized income tables.
    
    This function is specifically designed for file extraction scenarios where we want to
    create new income records linked to the source file. It uses the comprehensive sync
    logic from _update_income_tables while ensuring proper file attribution.
    
    Args:
        form_data_obj (LoanAppFormData): The form data object to associate income records with
        income_data (Dict): Income data structure from file extraction
        file (UploadedFile): The source file from which this income data was extracted
    """
    if not income_data.get('incomes'):
        return
    
    # For file extractions, we need to ensure the file is properly linked to new records
    # First, mark any income records that should be linked to this file
    prepared_income_data = _prepare_income_data_for_file_extraction(income_data, file)
    
    # Use the comprehensive sync function to handle the actual database operations
    update_income_tables(form_data_obj, prepared_income_data)


def _prepare_income_data_for_file_extraction(income_data, file):
    """
    Prepare income data for file extraction by ensuring proper file linkage.
    
    For file extractions, we want new records to be linked to the source file.
    This function modifies the income data to ensure file attribution while
    preserving any existing record IDs.
    """
    prepared_data = {'incomes': []}
    
    for income_record in income_data.get('incomes', []):
        prepared_record = dict(income_record)
        
        # For new records from file extraction (no existing ID), set the file
        if not prepared_record.get('id'):
            prepared_record['file'] = file.id if file else None
            
        prepared_data['incomes'].append(prepared_record)
    
    return prepared_data


# def _log_income_summary(income_data, message="Income data"):
#     """Log a summary of income data with only key fields"""
#     summary = []
#     for income in income_data.get("incomes", []):
#         employers = [emp.get("employer_name", "Unknown") for emp in income.get("employment_details", [])]
#         summary.append(f"ID: {income.get('id')}, Identity: {income.get('identity')}, Employers: {employers}")
    
#     logger.debug(f"{message}: {'; '.join(summary)}")
