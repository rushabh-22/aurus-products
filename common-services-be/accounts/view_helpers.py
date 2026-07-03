# from docAnalysis.accounts.notification_service import create_and_send

from .models import CustomUser, Role, LoanOfficerProfile, ClientAccount
from loan_application.models import LoanApplication, LoanAppFormData, LoanAppPageStatus
from loan_application.serializers import LoanApplicationSerializer, LoanApplicationRefSerializer
from loan_application.model_helpers import get_default_borrower_info_data
from django.utils import timezone
from decimal import Decimal
import random
# from django.db import transaction

def generate_unique_username(first_name, last_name):
    if last_name and first_name:
        base_username = f"{first_name}{last_name[0].upper()}"
    elif first_name:
        base_username = first_name
    else:
        base_username = "user"
    # Create the base username
    username = base_username
    
    # Check if username exists and increment counter until a unique one is found
    counter = 1
    while CustomUser.objects.filter(username=username).exists():
        username = f"{base_username}{counter}"
        counter += 1
    
    return username

def generate_unique_loan_id():
    """Generate a unique loan ID in format LOAN-YYYY-NNNN"""
    current_year = timezone.now().year
    prefix = f"DK-{current_year}-"
    
    # Get the latest loan application for this year
    latest_loan = LoanApplication.objects.filter(
        loan_id__startswith=prefix
    ).order_by('loan_id').last()
    
    if latest_loan:
        # Extract the number part and increment
        try:
            last_number = int(latest_loan.loan_id.split('-')[-1])
            next_number = last_number + 1
        except (ValueError, IndexError):
            next_number = 1
    else:
        next_number = 1
    
    # Format with leading zeros (4 digits)
    return f"{prefix}{next_number:04d}"

def create_loan_application(user):
    """Create a new loan application for a user with default values"""
    
    # Check if user already has a loan application
    if hasattr(user, 'loan_application'):
        return user.loan_application
    
    # Check if user has loan_applicant role
    loan_applicant_role = Role.objects.filter(name='loan_applicant').first()
    if not loan_applicant_role or loan_applicant_role not in user.roles.all():
        raise ValueError("User must have 'loan_applicant' role to create a loan application")
    
    # Generate unique loan ID
    loan_id = generate_unique_loan_id()
    
    # Create loan application with default values
    loan_application = LoanApplication.objects.create(
        user=user,
        loan_id=loan_id,
        amount=Decimal(str(random.randrange(100000, 950000, 50000))),
        system=random.choice(['external_los', 'broker_pos']),
        status='new',  # Default status
        priority=random.choice(['low', 'medium', 'high']),
    )


    from .notification_service import trigger_event
    # Get default borrower info data and populate email
    borrower_info = get_default_borrower_info_data()
    borrower_info['email'] = user.email


    LoanAppFormData.objects.create(
        loan_application=loan_application,
        borrower_info_data=borrower_info  # Pass the whole dict to the JSON field
    )

    LoanAppPageStatus.objects.create(
        loan_application=loan_application
    )

    trigger_event('loan_submitted', user)

    return

def get_user_data(user, include_loan_detail=False):
    """
    Generate user data dictionary with conditional fields based on user roles.
    
    Args:
        user: CustomUser instance
        
    Returns:
        dict: User data with conditional company_logo, loan_application, and loan_officer_profile fields
    """
    # Get user roles
    user_roles = [role.name for role in user.roles.all()]
    if 'client_admin' in user_roles and len(user_roles) > 1:
        preferred_order = ['client_admin', 'loan_officer']
        ordered_roles = [role_name for role_name in preferred_order if role_name in user_roles]
        ordered_roles.extend([role_name for role_name in user_roles if role_name not in ordered_roles])
        user_roles = ordered_roles
    is_loan_applicant = 'loan_applicant' in user_roles
    is_loan_officer = 'loan_officer' in user_roles

    # Base user data
    referred_by_profile = None
    if user.referred_by:
        referred_by_profile = LoanOfficerProfile.objects.filter(user=user.referred_by).only('verification_status').first()

    user_data = {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'client_id': user.client_id,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'phone': user.phone,
        'is_active': user.is_active,
        'date_created': user.created_at.isoformat() if user.created_at else None,
        'mfa_enabled': user.mfa_enabled,
        'password_last_reset': user.password_last_reset.isoformat() if user.password_last_reset else None,
        'role': user_roles,
        'referred_by': { 
                        'id': user.referred_by.id,
                        'email': user.referred_by.email,
                        'first_name': user.referred_by.first_name,
                        'last_name': user.referred_by.last_name,
                        'username': user.referred_by.username,
                        'is_active': user.referred_by.is_active,
                        'has_loan_officer_profile': bool(referred_by_profile),
                        'verification_status': referred_by_profile.verification_status if referred_by_profile else None
                        } if user.referred_by else None
    }

    client_account = None
    if user.client_id:
        client_account = ClientAccount.objects.filter(
            client_id=user.client_id
        ).only('client_id', 'name', 'logo_url', 'verification_status', 'verification_note', 'verified_at').first()

    referred_client_account = None
    if user.referred_by and user.referred_by.client_id:
        referred_client_account = ClientAccount.objects.filter(
            client_id=user.referred_by.client_id
        ).only('client_id', 'name', 'logo_url', 'verification_status', 'verification_note', 'verified_at').first()

    # Always return company_logo in a normalized way.
    # For loan applicants, fall back to their referring loan officer/client account.
    company_logo = user.company_logo
    if not company_logo and client_account:
        company_logo = client_account.logo_url
    if not company_logo and is_loan_applicant and user.referred_by:
        company_logo = user.referred_by.company_logo
    if not company_logo and is_loan_applicant and referred_client_account:
        company_logo = referred_client_account.logo_url
    user_data['company_logo'] = company_logo if company_logo else None

    # Add company name when available (client account preferred).
    # For loan applicants, also fall back to referring loan officer/client account.
    company_name = None
    if client_account:
        company_name = client_account.name
    if not company_name and is_loan_officer:
        try:
            loan_officer_profile = user.loan_officer_profile
            if loan_officer_profile.company_name:
                company_name = loan_officer_profile.company_name
        except LoanOfficerProfile.DoesNotExist:
            pass
    if not company_name and is_loan_applicant and referred_client_account:
        company_name = referred_client_account.name
    if not company_name and is_loan_applicant and user.referred_by:
        try:
            referred_profile = user.referred_by.loan_officer_profile
            if referred_profile.company_name:
                company_name = referred_profile.company_name
        except LoanOfficerProfile.DoesNotExist:
            pass
    user_data['company_name'] = company_name

    organization_source = client_account or (referred_client_account if is_loan_applicant else None)
    user_data['organization'] = (
        {
            'name': organization_source.name,
            'client_id': organization_source.client_id,
            'logo_url': organization_source.logo_url,
            'verification_status': organization_source.verification_status,
            'verification_note': organization_source.verification_note,
            'verified_at': organization_source.verified_at.isoformat() if organization_source.verified_at else None,
        } if organization_source else None
    )

    plan_assignment = None
    billing_details = None
    usage_payload = None
    if organization_source:
        try:
            from pricing.models import ClientPlanAssignment
            from pricing.billing import (
                get_assignment_base_price,
                get_assignment_billing_cycle,
                get_assignment_billing_details,
                get_assignment_monthly_equivalent,
            )
            from pricing.usage import build_usage_payload

            plan_assignment = (
                ClientPlanAssignment.objects.select_related("plan", "subscription", "customer")
                .filter(client_account=organization_source)
                .first()
            )
            if plan_assignment:
                billing_details = get_assignment_billing_details(plan_assignment)
                usage_payload = build_usage_payload(plan_assignment)
        except Exception:
            plan_assignment = None
            billing_details = None
            usage_payload = None

    user_data['subscription_context'] = (
        {
            'plan_id': str(plan_assignment.plan_id),
            'plan_name': plan_assignment.plan.name,
            'billing_cycle': get_assignment_billing_cycle(plan_assignment),
            'base_price': str(get_assignment_base_price(plan_assignment)),
            'monthly_equivalent_price': str(get_assignment_monthly_equivalent(plan_assignment)),
            'subscription_id': str(plan_assignment.subscription_id),
            'subscription_status': plan_assignment.subscription.status,
            'customer_id': str(plan_assignment.customer_id),
            'customer_name': plan_assignment.customer.name,
            'customer_email': plan_assignment.customer.email,
            'onboarding_type': plan_assignment.onboarding_type,
            'applied_at': plan_assignment.applied_at.isoformat() if plan_assignment.applied_at else None,
            'config_snapshot': plan_assignment.config_snapshot,
            'verification_status': billing_details['verification_status'] if billing_details else None,
            'verification_source': billing_details['source'] if billing_details else None,
            'billing_status': billing_details['billing_status'] if billing_details else None,
            'billing_starts_after_verification': (
                billing_details['billing_starts_after_verification'] if billing_details else False
            ),
            'billing_start_date': (
                billing_details['billing_start_date'].isoformat()
                if billing_details and billing_details['billing_start_date']
                else None
            ),
            'next_billing_date': (
                billing_details['next_billing_date'].isoformat()
                if billing_details and billing_details['next_billing_date']
                else None
            ),
            'usage': usage_payload.get('usage') if usage_payload else None,
            'usage_metrics': usage_payload.get('metrics') if usage_payload else None,
            'usage_context': usage_payload.get('usage_context') if usage_payload else None,
        } if plan_assignment else None
    )

    # Conditionally add loan_application (only if IS loan_applicant)
    if is_loan_applicant:
        if hasattr(user, 'loan_application'):
            serializer = (
                LoanApplicationSerializer(user.loan_application)
                if include_loan_detail
                else LoanApplicationRefSerializer(user.loan_application)
            )
            user_data['loan_application'] = serializer.data
        else:
            user_data['loan_application'] = None

    # Conditionally add loan_officer_profile (only if IS loan_officer)
    if is_loan_officer:
        try:
            loan_officer_profile = user.loan_officer_profile
            user_data['loan_officer_profile'] = {
                'dre_number': loan_officer_profile.dre_number,
                'dre_expiry': loan_officer_profile.dre_expiry.isoformat() if loan_officer_profile.dre_expiry else None,
                'nmls_id': loan_officer_profile.nmls_id,
                'business_address': loan_officer_profile.business_address,
                'company_name': loan_officer_profile.company_name,
                'referral_code': loan_officer_profile.referral_code,
                'referral_url': loan_officer_profile.get_referral_url(),
                'verification_status': loan_officer_profile.verification_status,
                'verification_note': loan_officer_profile.verification_note,
                'verified_at': loan_officer_profile.verified_at.isoformat() if loan_officer_profile.verified_at else None,
            }
        except LoanOfficerProfile.DoesNotExist:
            user_data['loan_officer_profile'] = None

    return user_data
