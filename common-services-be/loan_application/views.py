from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework import status
from django.http import HttpResponse
from django.db import models, transaction
from django.db.models import Q
from .utils.identity_matching import (
    normalize_identity_name,
    get_matching_identity_names,
)
# from django.core.exceptions import ValidationError
import json
from datetime import datetime
from .models import (
    LoanApplication,
    LoanAppFormData
)
from accounts.models import NotificationEvent
from accounts.notification_service import trigger_event
from .serializers import LoanAppBorrowerIncomeSerializer, LoanApplicationSerializer
from core.serializers import UploadedFileSerializer
from core.models import UploadedFile
from .utils.generate_mismo_xml import generate_mismo_xml
from .utils.update_income_data import update_income_tables
from .utils.update_identities import sync_identities, process_identities_and_update_borrower_info
from .utils.normalize_borrowers import (
    merge_all_borrowers,
    normalize_all_borrowers,
    filter_all_borrowers_by_identities,
    is_valid_identity_role,
)
from .utils.address_parser import parse_employer_address
from .tasks.orchestrator import reprocess_identity_changes
from pricing.usage import PlanUsageLimitError, consume_api_calls_for_user, sync_usage_for_client_id
# from accounts.view_helpers import create_loan_application
# from .tasks.utils.name_compare import names_match
import logging

logger = logging.getLogger('loan_application')

LOAN_LIFECYCLE_EVENT_CODES = {
    'underwriting_started',
    'conditional_approval',
    'conditions_cleared',
    'loan_approved',
    'closing_generated',
    'loan_funded',
    'audit_triggered',
    'audit_failed',
}

LOAN_LIFECYCLE_STAGE_KEYS = (
    'loanLifecycleStage',
    'loan_lifecycle_stage',
)

def _roles_by_name_from_existing(existing_identities):
    roles_by_name = {}
    for identity in existing_identities:
        name = normalize_identity_name(getattr(identity, 'name', ''))
        if not name:
            continue
        role = (getattr(identity, 'role', '') or '').strip() or 'unknown'
        roles_by_name.setdefault(name, set()).add(role)
    return roles_by_name

def _roles_by_name_from_payload(identities):
    roles_by_name = {}
    for item in identities or []:
        if not isinstance(item, dict):
            continue
        name = normalize_identity_name(item.get('name', ''))
        if not name:
            continue
        role = (item.get('role') or '').strip() or 'unknown'
        roles_by_name.setdefault(name, set()).add(role)
    return roles_by_name

def _get_changed_identity_names(existing_roles, incoming_roles):
    changed = set()
    all_names = set(existing_roles.keys()) | set(incoming_roles.keys())
    for name in all_names:
        if name not in existing_roles or name not in incoming_roles:
            changed.add(name)
        elif existing_roles[name] != incoming_roles[name]:
            changed.add(name)
    return changed

def _display_name_map(identities):
    name_map = {}
    for identity in identities:
        normalized = normalize_identity_name(getattr(identity, 'name', ''))
        if not normalized or normalized in name_map:
            continue
        name = (getattr(identity, 'name', '') or '').strip()
        if name:
            name_map[normalized] = name
    return name_map


def _merge_validation_locks(existing_locks, incoming_locks):
    if not isinstance(existing_locks, dict):
        existing_locks = {}
    if not isinstance(incoming_locks, dict):
        return dict(existing_locks)
    if not incoming_locks:
        return {}

    merged = {
        section_id: dict(section_locks)
        for section_id, section_locks in existing_locks.items()
        if isinstance(section_locks, dict)
    }

    for section_id, section_locks in incoming_locks.items():
        # Treat each provided section as authoritative so borrower lock removals persist.
        if not isinstance(section_locks, dict) or not section_locks:
            merged.pop(section_id, None)
            continue

        merged[section_id] = {
            borrower_key: True
            for borrower_key, locked in section_locks.items()
            if locked
        }

    return merged

# Create your views here.
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_loans(request):
    """
    Get all loan applications.
    """
    try:
        # Filter by loan applicants whose referred_by is the requesting user
        queryset = LoanApplication.objects.filter(
            is_archived=False,
            user__referred_by=request.user
        ).prefetch_related(
            models.Prefetch(
                'uploaded_files',
                queryset=UploadedFile.objects.all()
            )
        )
        
        # Serialize the data
        serializer = LoanApplicationSerializer(queryset, many=True)
        
        return Response(serializer.data, status=status.HTTP_200_OK)
        
    except Exception as e:
        return Response(
            {"error": f"An error occurred while retrieving loan applications: {str(e)}"}, 
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_loan(request):
    """
    Get a single loan application by ID.
    Accessible if the requesting user is either:
      - the applicant themselves, OR
      - the applicant's loan agent.
    """
    
    loan_id = request.query_params.get('loan_id')
    user = request.user

    if not loan_id:
        return Response({"error": "id parameter is required"}, status=400)
    
    try:
        # Enforce filtering so the requesting user only sees their applicants' loans
        loan = LoanApplication.objects.prefetch_related(
            models.Prefetch(
                'uploaded_files',
                queryset=UploadedFile.objects.all()
            )
        ).get(
            Q(loan_id=loan_id),
            Q(is_archived=False),
            Q(user=user) | Q(user__referred_by=user)
        )
        
        # Serialize the data (remove many=True since it's a single object)
        serializer = LoanApplicationSerializer(loan)
        
        uploaded_files = UploadedFileSerializer(loan.uploaded_files, many=True)
        # print(uploaded_files)
        result = {
            'loan': serializer.data,
            'uploaded_files': uploaded_files.data
        }
    
        return Response(result, status=status.HTTP_200_OK)
    
    except LoanApplication.DoesNotExist:
        return Response(
            {'error': 'Loan application not found'}, 
            status=status.HTTP_404_NOT_FOUND
        )
        
    except Exception as e:
        return Response(
            {'error': f'An error occurred while retrieving loan application: {str(e)}'}, 
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

# Generate 3.4 MISMO xml using loan form_data
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def generate_loan_xml(request):
    """
    Generate MISMO 3.4 XML for a loan application.
    """
    try:
        # Get loan_id from request data
        loan_id = request.data.get('loan_id')
        if not loan_id:
            return Response(
                {'error': 'loan_id is required'}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Fetch the loan application form data
        try:
            # First get the loan application by loan_id (not primary key id)
            loan_application = LoanApplication.objects.get(loan_id=loan_id)
            # Then get the form data using the loan application instance with prefetch for income data
            loan_form_data = LoanAppFormData.objects.prefetch_related(
                'borrower_income__employment_details',
                'borrower_income__other_income_sources'
            ).get(loan_application=loan_application)
            
            # Get structured income data from separate tables
            borrower_income = loan_form_data.borrower_income.all().prefetch_related(
                'employment_details', 'other_income_sources', 'identity'
            )
        
            if not borrower_income.exists():
                income_data = {'incomes': []}
            else:
                 income_data = {
                    'incomes': LoanAppBorrowerIncomeSerializer(borrower_income, many=True).data
                }
            
            # Reconstruct form_data structure from individual fields
            form_data = {
                'borrower-info': loan_form_data.borrower_info_data or {},
                'income': income_data,
                'assets-liabilities': loan_form_data.assets_liabilities_data or {},
                'real-estate': loan_form_data.real_estate_data or {},
                'loan-property': loan_form_data.loan_property_data or {},
                'declarations': loan_form_data.declarations_data or {},
                'acknowledgments': loan_form_data.acknowledgments_data or {},
                'military-service': loan_form_data.military_service_data or {},
                'demographics': loan_form_data.demographics_data or {},
                'review-submit': loan_form_data.review_submit_data or {},
            }
        except LoanApplication.DoesNotExist:
            return Response(
                {'error': 'Loan application not found'}, 
                status=status.HTTP_404_NOT_FOUND
            )
        except LoanAppFormData.DoesNotExist:
            return Response(
                {'error': 'Loan application form data not found'}, 
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Generate MISMO 3.4 XML
        xml_content = generate_mismo_xml(form_data)
        
        # For file downloads, HttpResponse is the correct approach even in DRF
        # This allows the browser to handle the file download properly
        response = HttpResponse(xml_content, content_type='application/xml')
        response['Content-Disposition'] = f'attachment; filename="loan_{loan_id}_mismo34.xml"'
        response['Content-Length'] = len(xml_content.encode('utf-8'))
        
        return response
        
    except Exception as e:
        logger.error(f"Error generating XML for loan {loan_id}: {str(e)}")
        return Response(
            {'error': f'Failed to generate XML: {str(e)}'}, 
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )
        

# Handle loan application form data update.
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def save_form_data(request):
    """
    Save loan application form data.
    """
    
    loan_id = request.data.get('loan_id')
    form_data = request.data.get('form_data')
    all_borrowers = request.data.get('all_borrowers')
    page_statuses = request.data.get('page_statuses')
    identities = request.data.get('identities', [])
    # logger.debug(f"Received identities: {identities}")
    fileIDs = request.data.get('files', [])
    
    if not loan_id:
        return Response({"error": "loanID parameter is required"}, status=400)
    
    try:
        with transaction.atomic():
            loan = LoanApplication.objects.select_related(
                'form_data', 
                'page_statuses',
            ).prefetch_related(
                'form_data__borrower_income__employment_details',
                'form_data__borrower_income__other_income_sources'
            ).get(loan_id=loan_id, user=request.user)
            
            loan.status = 'in_progress'

            lifecycle_stage_to_trigger = None

            # Update form data in the related model
            parsed_form_data = {}
            if form_data:
                parsed_form_data = json.loads(form_data)
                
                # Update individual section fields based on the parsed data
                if 'borrower-info' in parsed_form_data:
                    loan.form_data.borrower_info_data = parsed_form_data['borrower-info']
                if 'income' in parsed_form_data:
                    update_income_tables(loan.form_data, parsed_form_data['income'])
                if 'assets-liabilities' in parsed_form_data:
                    loan.form_data.assets_liabilities_data = parsed_form_data['assets-liabilities']
                if 'real-estate' in parsed_form_data:
                    loan.form_data.real_estate_data = parsed_form_data['real-estate']
                if 'loan-property' in parsed_form_data:
                    loan.form_data.loan_property_data = parsed_form_data['loan-property']
                if 'declarations' in parsed_form_data:
                    loan.form_data.declarations_data = parsed_form_data['declarations']
                if 'acknowledgments' in parsed_form_data:
                    loan.form_data.acknowledgments_data = parsed_form_data['acknowledgments']
                if 'military-service' in parsed_form_data:
                    loan.form_data.military_service_data = parsed_form_data['military-service']
                if 'demographics' in parsed_form_data:
                    loan.form_data.demographics_data = parsed_form_data['demographics']
                if 'review-submit' in parsed_form_data:
                    existing_review_submit = loan.form_data.review_submit_data or {}
                    existing_stage = _extract_lifecycle_stage(existing_review_submit)
                    incoming_stage = _extract_lifecycle_stage(parsed_form_data['review-submit'])
                    loan.form_data.review_submit_data = parsed_form_data['review-submit']
                    if (
                        incoming_stage
                        and incoming_stage in LOAN_LIFECYCLE_EVENT_CODES
                        and incoming_stage != existing_stage
                    ):
                        lifecycle_stage_to_trigger = incoming_stage

                loan.form_data.save()

            if all_borrowers:
                parsed_all_borrowers = all_borrowers
                if isinstance(all_borrowers, str):
                    parsed_all_borrowers = json.loads(all_borrowers)
                existing_all_borrowers = loan.form_data.all_borrowers_data or []
                merged_all_borrowers = merge_all_borrowers(existing_all_borrowers, parsed_all_borrowers)
                normalized_all_borrowers = normalize_all_borrowers(merged_all_borrowers, parsed_form_data)
                loan.form_data.all_borrowers_data = normalized_all_borrowers
                loan.form_data.save()

            # Update page statuses in the related model
            if page_statuses:
                parsed_page_statuses = json.loads(page_statuses)
                
                ps_obj = loan.page_statuses.page_statuses
                existing_locks = ps_obj.get('validationLocks', {}) if isinstance(ps_obj, dict) else {}
                if 'validationLocks' in parsed_page_statuses:
                    incoming_locks = _merge_validation_locks(
                        existing_locks,
                        parsed_page_statuses.get('validationLocks', {})
                    )
                else:
                    incoming_locks = existing_locks

                if not isinstance(incoming_locks, dict):
                    incoming_locks = existing_locks if isinstance(existing_locks, dict) else {}

                parsed_page_statuses['validationLocks'] = incoming_locks

                existing_ready_files = ps_obj.get('identityValidationReadyFiles', {}) if isinstance(ps_obj, dict) else {}
                if 'identityValidationReadyFiles' not in parsed_page_statuses and isinstance(existing_ready_files, dict):
                    parsed_page_statuses['identityValidationReadyFiles'] = existing_ready_files

                loan.page_statuses.page_statuses = parsed_page_statuses
                loan.page_statuses.save()

            # Go through each identity and check if it exists in the loan application.
            # If it exists, update the role if necessary.
            # If it doesn't exist, create a new identity.
            # If any identity from loan application does not match one of the identities from the frontend, remove it.
            # logger.debug(f"Processing identities for loan {loan_id}: {identities}")
            sync_identities(loan, identities)

            # Handle file deletion and updates
            if fileIDs:
                # Parse the fileIDs if it's a JSON string
                if isinstance(fileIDs, str):
                    fileIDs = json.loads(fileIDs)
                
                # Get current files associated with this loan
                
                current_files = loan.uploaded_files.all()
                current_file_ids = [str(file.id) for file in current_files]
                
                # Convert frontend fileIDs to strings for comparison
                frontend_file_ids = [str(file_id) for file_id in fileIDs]
                
                # Find files to delete (existing files not in the frontend list)
                files_to_delete_ids = [file_id for file_id in current_file_ids if file_id not in frontend_file_ids]
                
                if files_to_delete_ids:
                    # Get the actual file objects to delete
                    files_to_delete = current_files.filter(id__in=files_to_delete_ids)
                    affected_client_ids = {
                        getattr(file_obj.host, 'client_id', None)
                        or getattr(getattr(getattr(file_obj, 'loan_application', None), 'user', None), 'client_id', None)
                        or getattr(getattr(getattr(getattr(file_obj, 'loan_application', None), 'user', None), 'referred_by', None), 'client_id', None)
                        or getattr(getattr(getattr(file_obj, 'loan_application', None), 'created_by', None), 'client_id', None)
                        for file_obj in files_to_delete.select_related(
                            'host',
                            'loan_application__user__referred_by',
                            'loan_application__created_by'
                        )
                    }
                    
                    # Delete the files
                    files_to_delete.delete()
                    for client_id in {client_id for client_id in affected_client_ids if client_id}:
                        sync_usage_for_client_id(client_id)
            
            loan.save()
            if lifecycle_stage_to_trigger:
                trigger_event(lifecycle_stage_to_trigger, loan.user)
            
            return Response(status=status.HTTP_200_OK)
        
    except json.JSONDecodeError as e:
        return Response({"error": f"Invalid JSON format: {str(e)}"}, status=400)
    except LoanApplication.DoesNotExist:
        return Response({"error": "Loan application not found"}, status=404)
    except Exception as e:
        return Response({"error": f"Failed to save form data: {str(e)}"}, status=500)


def _parse_date_field(value, field_name):
    if value is None:
        return None, None
    if isinstance(value, str):
        value = value.strip()
        if not value:
            return None, None
        try:
            return datetime.strptime(value[:10], '%Y-%m-%d').date(), None
        except ValueError:
            return None, f"{field_name} must be in YYYY-MM-DD format"
    if isinstance(value, datetime):
        return value.date(), None
    return None, f"{field_name} must be in YYYY-MM-DD format"


def _can_trigger_loan_lifecycle_event(user, loan):
    if user == loan.user:
        return True
    if loan.user and loan.user.referred_by_id == user.id:
        return True
    user_roles = set(user.roles.values_list('name', flat=True))
    return bool(user_roles.intersection({'dokrunch_admin', 'client_admin'}))


def _extract_lifecycle_stage(review_submit_data):
    if not isinstance(review_submit_data, dict):
        return None
    for key in LOAN_LIFECYCLE_STAGE_KEYS:
        value = review_submit_data.get(key)
        if value:
            return value
    return None


def _append_lifecycle_history(review_submit_data, stage):
    history = review_submit_data.get('loanLifecycleHistory')
    if not isinstance(history, list):
        history = []
    history.append(
        {
            'stage': stage,
            'changed_at': datetime.now().isoformat(),
        }
    )
    review_submit_data['loanLifecycleHistory'] = history


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_loan_dates(request):
    loan_id = request.data.get('loan_id') or request.data.get('loanID')
    if not loan_id:
        return Response({"error": "loan_id is required"}, status=400)

    origination_raw = request.data.get('origination_date')
    expiration_raw = request.data.get('expiration_date')
    if origination_raw is None and expiration_raw is None:
        return Response({"error": "origination_date or expiration_date is required"}, status=400)

    origination_date, error = _parse_date_field(origination_raw, 'origination_date')
    if error:
        return Response({"error": error}, status=400)
    expiration_date, error = _parse_date_field(expiration_raw, 'expiration_date')
    if error:
        return Response({"error": error}, status=400)

    user = request.user
    try:
        loan = LoanApplication.objects.get(
            Q(loan_id=loan_id),
            Q(is_archived=False),
            Q(user=user) | Q(user__referred_by=user)
        )
    except LoanApplication.DoesNotExist:
        return Response({"error": "Loan application not found"}, status=404)

    if origination_raw is not None:
        loan.origination_date = origination_date
    if expiration_raw is not None:
        loan.expiration_date = expiration_date

    loan.save()

    serializer = LoanApplicationSerializer(loan)
    return Response(serializer.data, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def trigger_loan_event(request):
    loan_id = request.data.get('loan_id') or request.data.get('loanID')
    event_code = request.data.get('event_code')
    context = request.data.get('context') or {}

    if not loan_id:
        return Response({'error': 'loan_id is required'}, status=status.HTTP_400_BAD_REQUEST)
    if not event_code:
        return Response({'error': 'event_code is required'}, status=status.HTTP_400_BAD_REQUEST)
    if not isinstance(context, dict):
        return Response({'error': 'context must be an object/dictionary'}, status=status.HTTP_400_BAD_REQUEST)

    if event_code not in LOAN_LIFECYCLE_EVENT_CODES:
        return Response(
            {'error': 'Unsupported event_code for this endpoint'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        loan = LoanApplication.objects.select_related('user', 'user__referred_by').get(loan_id=loan_id)
    except LoanApplication.DoesNotExist:
        return Response({'error': 'Loan application not found'}, status=status.HTTP_404_NOT_FOUND)

    if not _can_trigger_loan_lifecycle_event(request.user, loan):
        return Response({'error': 'Access denied'}, status=status.HTTP_403_FORBIDDEN)

    if not NotificationEvent.objects.filter(code=event_code).exists():
        return Response({'error': 'Invalid event_code'}, status=status.HTTP_400_BAD_REQUEST)

    trigger_event(event_code, loan.user, context=context)
    return Response(
        {
            'loan_id': loan_id,
            'event_code': event_code,
            'triggered_for_user_id': loan.user_id,
        },
        status=status.HTTP_200_OK
    )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_loan_lifecycle_stage(request):
    loan_id = request.data.get('loan_id') or request.data.get('loanID')
    stage = request.data.get('stage') or request.data.get('event_code')
    context = request.data.get('context') or {}

    if not loan_id:
        return Response({'error': 'loan_id is required'}, status=status.HTTP_400_BAD_REQUEST)
    if not stage:
        return Response({'error': 'stage is required'}, status=status.HTTP_400_BAD_REQUEST)
    if not isinstance(context, dict):
        return Response({'error': 'context must be an object/dictionary'}, status=status.HTTP_400_BAD_REQUEST)
    if stage not in LOAN_LIFECYCLE_EVENT_CODES:
        return Response({'error': 'Unsupported stage'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        loan = LoanApplication.objects.select_related('user', 'user__referred_by', 'form_data').get(loan_id=loan_id)
    except LoanApplication.DoesNotExist:
        return Response({'error': 'Loan application not found'}, status=status.HTTP_404_NOT_FOUND)

    if not _can_trigger_loan_lifecycle_event(request.user, loan):
        return Response({'error': 'Access denied'}, status=status.HTTP_403_FORBIDDEN)

    if not NotificationEvent.objects.filter(code=stage).exists():
        return Response({'error': 'Invalid stage'}, status=status.HTTP_400_BAD_REQUEST)

    form_data_obj = LoanAppFormData.objects.filter(loan_application=loan).first()
    if form_data_obj:
        review_submit_data = form_data_obj.review_submit_data or {}
        previous_stage = _extract_lifecycle_stage(review_submit_data)
        review_submit_data['loanLifecycleStage'] = stage
        review_submit_data['loanLifecycleUpdatedAt'] = datetime.now().isoformat()
        _append_lifecycle_history(review_submit_data, stage)
        form_data_obj.review_submit_data = review_submit_data
        form_data_obj.save(update_fields=['review_submit_data', 'updated_at'])
    else:
        previous_stage = None

    trigger_event(stage, loan.user, context=context)

    return Response(
        {
            'loan_id': loan_id,
            'previous_stage': previous_stage,
            'stage': stage,
            'triggered_for_user_id': loan.user_id,
        },
        status=status.HTTP_200_OK
    )


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def archive_loan(request):
    loan_id = request.query_params.get('loan_id')
    if not loan_id:
        return Response({"error": "loan_id is required"}, status=400)
    
    try:
        loan = LoanApplication.objects.get(loan_id=loan_id)
        loan.is_archived = True
        loan.updated_at = datetime.now()
        loan.save()
        return Response({"message": "Loan archived successfully"}, status=status.HTTP_200_OK)
    except LoanApplication.DoesNotExist:
        return Response({"error": "Loan application not found"}, status=404)
    except Exception as e:
        return Response({"error": f"Failed to archive loan: {str(e)}"}, status=500)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def verify_loan_identities(request):
    """
    Save the verified identities for a loan application.
    Update the formData borrower-info section with verified identity names.
    Re-process all uploaded files for this loan application with the verified identities.
    Return task IDs for re-processing all the files.
    """
    try:
        identities = request.data.get('identities', [])
        loan_id = request.data.get('loanID')
        
        if not loan_id:
            return Response(
                {'error': 'loanID is required'}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not identities:
            return Response(
                {'error': 'identities list is required'}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Use transaction to ensure atomicity
        try:
            loan = LoanApplication.objects.select_related(
                'form_data', 
                'page_statuses',
            ).get(loan_id=loan_id, user=request.user)
        except LoanApplication.DoesNotExist:
            return Response(
                {'error': f'Loan application with ID {loan_id} not found'}, 
                status=status.HTTP_404_NOT_FOUND
            )

        existing_identities = list(loan.identities.all())
        existing_roles_by_name = _roles_by_name_from_existing(existing_identities)
        incoming_roles_by_name = _roles_by_name_from_payload(identities)
        changed_names = _get_changed_identity_names(existing_roles_by_name, incoming_roles_by_name)
        if changed_names:
            changed_names = {
                name for name in changed_names
                if any(
                    is_valid_identity_role(role)
                    for role in existing_roles_by_name.get(name, set()).union(incoming_roles_by_name.get(name, set()))
                )
            }
        
        # Sync identities with the loan application
        sync_identities(loan, identities, existing_identities=existing_identities)

        # Process identities and update borrower info
        process_identities_and_update_borrower_info(loan, identities)

        # Ensure all_borrowers_data only contains validated identities
        existing_all_borrowers = []
        if loan.form_data:
            existing_all_borrowers = loan.form_data.all_borrowers_data or []
        if not isinstance(existing_all_borrowers, list):
            existing_all_borrowers = []

        updated_identities = list(loan.identities.all())
        display_name_by_normalized = _display_name_map(existing_identities + updated_identities)
        valid_identities = [
            identity for identity in updated_identities
            if is_valid_identity_role(identity.role) and (identity.name or "").strip()
        ]
        filtered_all_borrowers = filter_all_borrowers_by_identities(
            existing_all_borrowers,
            valid_identities
        )
        identity_borrowers = [
            {
                'id': identity.id,
                'name': identity.name.strip(),
                'role': identity.role,
            }
            for identity in valid_identities
        ]

        if loan.form_data:
            if not identity_borrowers:
                loan.form_data.all_borrowers_data = []
                loan.form_data.save(update_fields=['all_borrowers_data'])
            else:
                form_data = {
                    'borrower-info': loan.form_data.borrower_info_data or {},
                    'income': {'incomes': []},
                    'assets-liabilities': loan.form_data.assets_liabilities_data or {},
                    'real-estate': loan.form_data.real_estate_data or {},
                    'loan-property': loan.form_data.loan_property_data or {},
                    'declarations': loan.form_data.declarations_data or {},
                    'acknowledgments': loan.form_data.acknowledgments_data or {},
                    'military-service': loan.form_data.military_service_data or {},
                    'demographics': loan.form_data.demographics_data or {},
                    'review-submit': loan.form_data.review_submit_data or {},
                }
                normalized_all_borrowers = normalize_all_borrowers(
                    filtered_all_borrowers + identity_borrowers,
                    form_data
                )
                loan.form_data.all_borrowers_data = normalized_all_borrowers
                loan.form_data.save(update_fields=['all_borrowers_data'])
            
        reprocessing_tasks = []
        changed_identity_payload = []
        if changed_names:
            for normalized_name in sorted(changed_names):
                changed_identity_payload.append({
                    'name': display_name_by_normalized.get(normalized_name, normalized_name),
                })

            identity_name_by_id = {
                identity.id: normalize_identity_name(identity.name)
                for identity in updated_identities
                if identity.name
            }

            uploaded_files = UploadedFile.objects.filter(
                loan_application=loan,
                task__isnull=False,
                document_type__isnull=False
            ).exclude(
                document_type__name__iexact='other'
            ).select_related(
                'document_type',
                'task',
                'extracted'
            ).prefetch_related('identities')

            for uploaded_file in uploaded_files:
                matched_names = get_matching_identity_names(
                    uploaded_file,
                    changed_names,
                    identity_name_by_id
                )
                if not matched_names:
                    continue

                processing_task = uploaded_file.task
                if not processing_task:
                    continue

                reprocessing_tasks.append({
                    'task_id': processing_task.id,
                    'file_id': uploaded_file.id,
                    'identity_names': [
                        display_name_by_normalized.get(name, name)
                        for name in sorted(matched_names)
                    ],
                })

            file_ids = [task['file_id'] for task in reprocessing_tasks]
            async_result = reprocess_identity_changes.delay(
                loan.id,
                list(changed_names),
                file_ids or None
            )
            reprocessing_task_id = async_result.id
        
        return Response({
            'message': 'Successfully processed identities',
            'reprocessing_tasks': reprocessing_tasks,
            'changed_identities': changed_identity_payload,
        }, status=status.HTTP_200_OK)
        
    except Exception as e:
        logger.error(f"Unexpected error in verify_loan_identities: {str(e)}")
        return Response(
            {'error': f'An error occurred: {str(e)}'}, 
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@transaction.non_atomic_requests
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def parse_employer_address_view(request):
    """
    Parse an employer address into structured fields using the LLM parser.
    """
    address = request.data.get('address')
    if not address:
        return Response({'error': 'address is required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        consume_api_calls_for_user(request.user, 1, action_label='Address parsing')
        parsed = parse_employer_address(address)
        if not parsed:
            return Response(
                {
                    'unit': '',
                    'address': '',
                    'city': '',
                    'state': '',
                    'zip': '',
                    'country': '',
                },
                status=status.HTTP_200_OK
            )

        return Response(
            {
                'unit': parsed.get('unit', ''),
                'address': parsed.get('street', ''),
                'city': parsed.get('city', ''),
                'state': parsed.get('state', ''),
                'zip': parsed.get('postal_code', ''),
                'country': parsed.get('country', ''),
                },
                status=status.HTTP_200_OK
            )
    except PlanUsageLimitError as exc:
        return Response(exc.as_response_payload(), status=status.HTTP_403_FORBIDDEN)
    except Exception as e:
        logger.error(f"Error parsing employer address: {str(e)}")
        return Response(
            {'error': 'Unable to parse address'},
            status=status.HTTP_502_BAD_GATEWAY
        )
