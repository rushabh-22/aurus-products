import json
from django.utils import timezone
from ..models import Identity
from ..tasks.utils.update_borrower_info import update_borrower_info_from_identities

def sync_identities(loan_application, identities_data, existing_identities=None):
    """
    Synchronize identities for a loan application based on frontend data.
    Matches identities by id when available, otherwise by name.
    
    Args:
        loan_application: LoanApplication instance
        identities_data: List of identity dictionaries from frontend
                        Expected format: [{'name': str, 'role': str}, ...]
        existing_identities: Optional list/queryset of Identity objects to reuse.
    
    Returns:
        dict: Summary of operations performed
    """
    # Handle None or empty identities_data
    if not identities_data:
        identities_data = []

    # Parse JSON string if needed
    if isinstance(identities_data, str):
        try:
            identities_data = json.loads(identities_data)
        except json.JSONDecodeError as e:
            return {
                'created': 0,
                'updated': 0,
                'deleted': 0,
                'errors': [f'Invalid JSON format: {str(e)}']
            }

    # Ensure it's a list
    if not isinstance(identities_data, list):
        identities_data = []
    
    operations_summary = {
        'created': 0,
        'updated': 0,
        'deleted': 0,
        'errors': []
    }
    
    try:
        # Get all existing identities for this loan application
        if existing_identities is None:
            existing_identities_list = list(Identity.objects.filter(loan_application=loan_application))
        else:
            existing_identities_list = list(existing_identities)
        # logger.debug(f"Existing identities: {existing_identities_list} to sync with {identities_data}")
        existing_identities_by_id = {
            identity.id: identity for identity in existing_identities_list
            if identity and identity.id
        }
        existing_identities_by_name = {}
        for identity in existing_identities_list:
            if identity and identity.name is not None:
                existing_identities_by_name.setdefault(identity.name, []).append(identity)

        processed_ids = set()
        creates = []
        updates = []
        now = timezone.now()
        for identity_data in identities_data:
            try:
                # Handle case where identity_data might be None or not a dict
                if not isinstance(identity_data, dict):
                    operations_summary['errors'].append(f"Invalid identity data format: {identity_data}")
                    continue

                name = identity_data.get('name', '').strip()
                role = (identity_data.get('role') or 'unknown').strip() or 'unknown'
                identity_id = (
                    identity_data.get('id')
                    or identity_data.get('identity_id')
                    or identity_data.get('identityId')
                )
                if identity_id is not None:
                    try:
                        identity_id = int(identity_id)
                    except (TypeError, ValueError):
                        identity_id = None

                if not name:
                    operations_summary['errors'].append("Identity name cannot be empty")
                    continue
                
                identity = existing_identities_by_id.get(identity_id) if identity_id else None
                if identity:
                    if identity.name != name or identity.role != role:
                        identity.name = name
                        identity.role = role
                        identity.updated_at = now
                        updates.append(identity)
                    processed_ids.add(identity.id)
                    continue

                matched_identity = None
                candidates = existing_identities_by_name.get(name) or []
                for candidate in candidates:
                    if candidate.id not in processed_ids:
                        matched_identity = candidate
                        break
                if not matched_identity and candidates:
                    matched_identity = candidates[0]

                if matched_identity:
                    if matched_identity.role != role:
                        matched_identity.role = role
                        matched_identity.updated_at = now
                        updates.append(matched_identity)
                    processed_ids.add(matched_identity.id)
                else:
                    creates.append(Identity(
                        loan_application=loan_application,
                        name=name,
                        role=role
                    ))

            except Exception as e:
                operations_summary['errors'].append(f"Error processing identity: {str(e)}")

        if creates:
            try:
                Identity.objects.bulk_create(creates)
                operations_summary['created'] += len(creates)
            except Exception as e:
                operations_summary['errors'].append(f"Bulk create failed: {str(e)}")
                for identity in creates:
                    try:
                        identity.save()
                        operations_summary['created'] += 1
                    except Exception as inner_error:
                        operations_summary['errors'].append(
                            f"Error creating identity '{identity.name}': {str(inner_error)}"
                        )

        if updates:
            try:
                Identity.objects.bulk_update(updates, ['name', 'role', 'updated_at'])
                operations_summary['updated'] += len(updates)
            except Exception as e:
                operations_summary['errors'].append(f"Bulk update failed: {str(e)}")
                for identity in updates:
                    try:
                        identity.save()
                        operations_summary['updated'] += 1
                    except Exception as inner_error:
                        operations_summary['errors'].append(
                            f"Error updating identity '{identity.name}': {str(inner_error)}"
                        )
        
        # Remove identities that are not in the frontend data (no name match)
        # This will delete ALL existing identities if identities_data is empty
        if existing_identities_list:
            identities_to_delete = [
                identity for identity in existing_identities_list
                if identity.id not in processed_ids
            ]

            if identities_to_delete:
                delete_ids = [identity.id for identity in identities_to_delete if identity.id]
                try:
                    Identity.objects.filter(id__in=delete_ids).delete()
                    operations_summary['deleted'] += len(delete_ids)
                except Exception as e:
                    operations_summary['errors'].append(f"Bulk delete failed: {str(e)}")
                    for identity in identities_to_delete:
                        try:
                            identity.delete()
                            operations_summary['deleted'] += 1
                        except Exception as inner_error:
                            operations_summary['errors'].append(
                                f"Error deleting identity '{identity.name}': {str(inner_error)}"
                            )
    
    except Exception as e:
        operations_summary['errors'].append(f"Transaction error: {str(e)}")
        raise
    
    return operations_summary


# Updated helper function
def process_identities_and_update_borrower_info(loan, identities):
    """
    Process identities to extract borrower information and update form data.
    This is the Django equivalent of the frontend reducer logic.
    """
    if not getattr(loan, 'form_data', None):
        return

    current_borrower_info = {}
    if loan.form_data.borrower_info_data:
        if isinstance(loan.form_data.borrower_info_data, str):
            current_borrower_info = json.loads(loan.form_data.borrower_info_data)
        else:
            current_borrower_info = loan.form_data.borrower_info_data.copy()

    normalized_identities = [
        identity for identity in (identities or [])
        if isinstance(identity, dict)
    ]

    # Preserve any values the user already saved and only merge in identity names/roles.
    borrower_info = update_borrower_info_from_identities(
        current_borrower_info,
        normalized_identities,
    )

    loan.form_data.borrower_info_data = borrower_info
    loan.form_data.save(update_fields=['borrower_info_data', 'updated_at'])
