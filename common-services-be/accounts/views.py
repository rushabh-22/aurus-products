import os
import re
import uuid
import base64
import json
from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
# from django.core.cache import cache
from django.shortcuts import redirect
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework import status
from rest_framework_simplejwt.views import TokenRefreshView
from .models import CustomUser, LoanOfficerProfile, Role, Notification, ClientAccount, NotificationEvent
from companies.models import CompanyProfile
from core.models import UploadedFile
from loan_application.models import LoanApplication
from products.models import Product, UserProductRoleAssignment, WorkspaceProduct
from products.services import normalize_product_slug
from workspaces.models import Workspace, WorkspaceMembership
from .serializers import MenuItemSerializer, LoanOfficerVerificationSerializer, ClientUserSerializer, SafeTokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken
try:
    import firebase_admin
    from firebase_admin import auth, credentials
except ImportError:
    firebase_admin = None
    auth = None
    credentials = None
from .view_helpers import generate_unique_username, create_loan_application, get_user_data
from datetime import datetime
from .notification_service import (
    create_and_send,
    send_broadcast,
    send_direct,
    trigger_event,
    resolve_broadcast_recipients,
    resolve_direct_recipients,
    resolve_direct_recipient,
    _build_sender_payload,
    _get_notification_client_id,
)


import logging

logger = logging.getLogger('accounts')
SEAT_LIMIT_UPGRADE_MESSAGE = 'Upgrade your plan or contact a super admin to add more users.'
SEAT_ROLE_NAMES = {'client_admin', 'loan_officer'}
CLIENT_ADMIN_MANAGEABLE_ROLES = {
    'client_admin',
    'loan_officer',
    'underwriter',
    'processor',
    'closer',
    'compliance_officer',
    'loan_assistant',
    'appraiser',
}


def _decode_jwt_without_verification(token):
    try:
        payload_segment = token.split('.')[1]
        padded = payload_segment + '=' * (-len(payload_segment) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode('utf-8'))
        return json.loads(decoded.decode('utf-8'))
    except Exception as exc:
        raise ValueError(f'Unable to decode Firebase token: {exc}') from exc


def _verify_firebase_token(token):
    if firebase_admin is None or auth is None:
        logger.warning('firebase_admin is unavailable; using unsigned JWT decode for local development.')
        decoded = _decode_jwt_without_verification(token)
    else:
        if not firebase_admin._apps:
            try:
                service_account_path = os.path.join(settings.BASE_DIR, settings.FIREBASE_SERVICE_ACCOUNT_PATH)
                if os.path.exists(service_account_path):
                    cred = credentials.Certificate(service_account_path)
                    firebase_admin.initialize_app(cred)
                else:
                    logger.warning('Firebase service account file not found at %s', service_account_path)
            except Exception as exc:
                logger.warning('Error initializing Firebase Admin SDK: %s', exc)
        decoded = auth.verify_id_token(token, clock_skew_seconds=60)

    if not decoded.get('email'):
        raise ValueError('Firebase token did not include an email.')
    return decoded


class SafeTokenRefreshView(TokenRefreshView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = SafeTokenRefreshSerializer


def user_has_admin_role(user):
    if not user:
        return False
    if user.roles.filter(name='dokrunch_admin').exists():
        return True
    if not user.roles.filter(name='client_admin').exists():
        return False
    if not user.client_id:
        return False
    client_account = ClientAccount.objects.filter(client_id=user.client_id).only('verification_status').first()
    return bool(client_account and client_account.verification_status == 'approved')


def build_seat_limit_payload(current_count, seat_limit):
    return {
        'error': 'User limit reached',
        'detail': f'{current_count} of {seat_limit} users already created. {SEAT_LIMIT_UPGRADE_MESSAGE}',
        'seat_limit': seat_limit,
        'total_count': current_count,
        'upgrade_required': True
    }


def get_seat_user_count(client_id):
    return (
        CustomUser.objects.filter(client_id=client_id, roles__name__in=SEAT_ROLE_NAMES)
        .distinct()
        .count()
    )


def role_requires_seat(role_name):
    return role_name in SEAT_ROLE_NAMES


def _get_manageable_roles(requester_roles):
    if 'dokrunch_admin' in requester_roles:
        return set(Role.get_valid_role_names(use_cache=False))
    return set(CLIENT_ADMIN_MANAGEABLE_ROLES)


def _ensure_platform_company_profile_for_legacy_registration(
    *,
    user,
    client_account=None,
    registration_type="",
    company_name="",
    product_slug="loan",
    role_names=None,
):
    onboarding_type = registration_type if registration_type in {"organization", "individual"} else "organization"
    normalized_product_slug = normalize_product_slug(product_slug or "loan")
    full_name = f"{user.first_name or ''} {user.last_name or ''}".strip()
    display_name = (
        company_name
        or getattr(client_account, "name", "")
        or full_name
        or user.email.split("@", 1)[0]
    )
    workspace = Workspace.objects.create(
        name=display_name if onboarding_type == "organization" else f"{display_name} Workspace",
        status="active" if onboarding_type == "individual" else "trial",
        created_by=user,
        metadata={
            "onboarding_state": "approved" if onboarding_type == "individual" else "pending_review",
            "source": "legacy_auth_registration",
            "requested_product_slug": normalized_product_slug,
            "legacy_client_id": getattr(client_account, "client_id", "") or "",
        },
    )
    WorkspaceMembership.objects.create(
        user=user,
        workspace=workspace,
        membership_type="owner",
    )
    company = CompanyProfile.objects.create(
        workspace=workspace,
        onboarding_type=onboarding_type,
        display_name=display_name,
        legal_name=company_name or display_name,
        company_type="individual" if onboarding_type == "individual" else "organization",
        status="approved" if onboarding_type == "individual" else "pending_review",
        due_diligence_status="approved" if onboarding_type == "individual" else "not_started",
        agreement_accepted=True,
        training_acknowledged=True,
        purpose_acknowledged=True,
        approved_at=timezone.now() if onboarding_type == "individual" else None,
        compliance_metadata={
            "source": "legacy_auth_registration",
            "requested_product_slug": normalized_product_slug,
            "legacy_client_id": getattr(client_account, "client_id", "") or "",
        },
    )

    if onboarding_type == "individual":
        product = Product.objects.filter(slug=normalized_product_slug).first()
        if product is not None:
            WorkspaceProduct.objects.update_or_create(
                workspace=workspace,
                product=product,
                defaults={"is_enabled": True, "created_by": user},
            )
            role = None
            requested_role_names = [name for name in (role_names or []) if name]
            if requested_role_names:
                role = (
                    Role.objects.filter(product=product)
                    .filter(Q(name__in=requested_role_names) | Q(code__in=[name.replace("_", "-") for name in requested_role_names]))
                    .order_by("priority", "name")
                    .first()
                )
            if role is None:
                role = Role.objects.filter(product=product).order_by("priority", "name").first()
            if role is not None:
                UserProductRoleAssignment.objects.update_or_create(
                    user=user,
                    workspace=workspace,
                    product=product,
                    role=role,
                    defaults={"is_active": True},
                )

    return company


def _has_seat_role(roles):
    return any(role in SEAT_ROLE_NAMES for role in roles)


def _get_active_client_admin_count(client_id, exclude_user_ids=None):
    if not client_id:
        return 0
    queryset = (
        CustomUser.objects.filter(client_id=client_id, roles__name='client_admin', is_active=True)
        .distinct()
    )
    if exclude_user_ids:
        queryset = queryset.exclude(id__in=exclude_user_ids)
    return queryset.count()


def _resolve_roles_for_update(requester_roles, requested_roles, existing_roles):
    if not requested_roles:
        return None, Response({'error': 'At least one role is required'}, status=status.HTTP_400_BAD_REQUEST)

    valid_roles = set(Role.get_valid_role_names(use_cache=False))
    unknown_roles = [role for role in requested_roles if role not in valid_roles]
    if unknown_roles:
        return None, Response(
            {'error': 'Invalid roles', 'detail': f'Roles not allowed: {", ".join(unknown_roles)}'},
            status=status.HTTP_400_BAD_REQUEST
        )

    manageable_roles = _get_manageable_roles(requester_roles)
    if 'dokrunch_admin' not in requester_roles:
        disallowed_roles = [role for role in requested_roles if role not in manageable_roles]
        if disallowed_roles:
            return None, Response(
                {'error': 'You do not have permission to assign that role'},
                status=status.HTTP_403_FORBIDDEN
            )
        preserved_roles = set(existing_roles) - manageable_roles
        final_roles = set(requested_roles) | preserved_roles
    else:
        final_roles = set(requested_roles)

    if not final_roles:
        return None, Response({'error': 'At least one role is required'}, status=status.HTTP_400_BAD_REQUEST)

    return final_roles, None


def maybe_assign_client_admin(user, primary_role):
    if primary_role != 'loan_officer':
        return
    if not getattr(settings, 'AUTO_GRANT_CLIENT_ADMIN_TO_LOAN_OFFICER', False):
        return
    client_admin_role = Role.objects.filter(name='client_admin').first()
    if client_admin_role:
        user.roles.add(client_admin_role)


def ensure_loan_officer_profile(user, client_account=None, company_name=None, auto_approve=False):
    if hasattr(user, 'loan_officer_profile'):
        return user.loan_officer_profile

    resolved_company_name = company_name
    if not resolved_company_name and client_account:
        resolved_company_name = client_account.name

    profile_kwargs = {
        'user': user,
        'company_name': resolved_company_name,
    }
    if auto_approve:
        profile_kwargs['verification_status'] = 'approved'
        profile_kwargs['verified_at'] = timezone.now()

    return LoanOfficerProfile.objects.create(**profile_kwargs)


def serialize_notification(notification):
    sender = notification.sender
    sender_name = f"{sender.first_name} {sender.last_name}".strip() if sender else ''
    sender_payload = _build_sender_payload(sender=sender, event=notification.event)
    if sender and sender_name:
        sender_payload['name'] = sender_name
        sender_payload['email'] = sender.email
    elif sender:
        sender_payload['email'] = sender.email
    return {
        'id': notification.id,
        'message': notification.message,
        'created_at': notification.created_at.isoformat() if notification.created_at else None,
        'is_read': notification.is_read,
        'type': notification.type,
        'channel': notification.channel,
        'event': notification.event.code if notification.event_id else None,
        'client_id': notification.client_id,
        'role_targets': list(notification.role_targets.values_list('name', flat=True)),
        'sender': sender_payload,
        'recipient_id': notification.recipient_id,
    }


# def resolve_notification_recipients(sender):
#     roles = set(sender.roles.values_list('name', flat=True))
#     if 'loan_applicant' in roles:
#         if sender.referred_by:
#             return [sender.referred_by]
#         return []
#     if 'loan_officer' in roles:
#         return list(
#             CustomUser.objects.filter(referred_by=sender, roles__name='loan_applicant')
#             .distinct()
#         )
#     return []


def serialize_notification_recipient(user):
    display_name = f"{user.first_name} {user.last_name}".strip()
    roles = list(user.roles.values_list('name', flat=True))
    return {
        'id': user.id,
        'email': user.email,
        'name': display_name or user.username,
        'role': roles,
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def notification_recipients(request):
    user = request.user
    user_roles = set(user.roles.values_list('name', flat=True))
    if 'dokrunch_admin' in user_roles:
        return Response({'count': 0, 'recipients': []}, status=status.HTTP_200_OK)

    recipients, client_id = resolve_direct_recipients(user)
    if not client_id:
        return Response({'count': 0, 'recipients': []}, status=status.HTTP_200_OK)

    payload = [
        serialize_notification_recipient(recipient)
        for recipient in recipients.prefetch_related('roles').order_by('first_name', 'last_name', 'email')
    ]
    return Response({'count': len(payload), 'recipients': payload}, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def notification_capabilities(request):
    user = request.user
    roles = set(user.roles.values_list('name', flat=True))

    flows = []

    if 'client_admin' in roles:
        flows.append({
            'key': 'direct',
            'label': 'Direct to Admin',
            'description': 'Send one-to-one message to DoKrunch Admin.',
        })
        flows.append({
            'key': 'staff_broadcast',
            'label': 'Staff Broadcast',
            'description': 'Broadcast to all staff roles in your client org.',
        })

    if 'loan_officer' in roles:
        if 'direct' not in [f['key'] for f in flows]:
            flows.append({
                'key': 'direct',
                'label': 'Direct Message',
                'description': 'One-to-one message to anyone in your hierarchy.',
            })
        flows.append({
            'key': 'applicant_broadcast',
            'label': 'All Applicants',
            'description': 'Broadcast to all applicants referred under you.',
        })
        if 'staff_broadcast' not in [f['key'] for f in flows]:
            flows.append({
                'key': 'staff_broadcast',
                'label': 'Staff Broadcast',
                'description': 'Broadcast to admin and other non-applicant roles in your org.',
            })

    return Response(
        {
            'roles': sorted(roles),
            'flows': flows,
        },
        status=status.HTTP_200_OK
    )

# Initialize Firebase Admin SDK if not already initialized
if not firebase_admin._apps:
    try:
        # Get the absolute path to the service account file
        service_account_path = os.path.join(settings.BASE_DIR, settings.FIREBASE_SERVICE_ACCOUNT_PATH)
        if os.path.exists(service_account_path):
            cred = credentials.Certificate(service_account_path)
            firebase_admin.initialize_app(cred)
            # print("Firebase Admin SDK initialized successfully")
        else:
            print(f"Firebase service account file not found at: {service_account_path}")
    except Exception as e:
        print(f"Error initializing Firebase Admin SDK: {e}")

def admin_redirect(request):
    return redirect('/admin')

@transaction.non_atomic_requests
@api_view(['POST'])
@permission_classes([AllowAny])
def firebase_auth_view(request):
    # Get the ID token, role, and referral code from request data
    id_token = request.data.get('token')
    requested_role = request.data.get('role', 'loan_applicant')  # Default to loan_applicant
    registration_type = request.data.get('registration_type') or request.data.get('registrationType')
    ref_code = request.data.get('ref')  # Referral code
    
    if not id_token:
        return Response({
            'error': 'No token provided',
            'detail': 'The token field is required in the request body'
        }, status=status.HTTP_400_BAD_REQUEST)

    if registration_type == 'organization':
        roles_to_assign = ['client_admin', 'loan_officer']
    elif registration_type == 'individual':
        roles_to_assign = ['loan_officer']
    else:
        roles_to_assign = [requested_role] if requested_role else []

    roles_to_assign = [role_name for role_name in roles_to_assign if role_name]
    roles_to_assign = list(dict.fromkeys(roles_to_assign))

    if not roles_to_assign:
        return Response({
            'error': 'Role is required'
        }, status=status.HTTP_400_BAD_REQUEST)

    # Validate role
    valid_roles = set(Role.get_valid_role_names(use_cache=False))
    invalid_roles = [role_name for role_name in roles_to_assign if role_name not in valid_roles]
    if invalid_roles:
        return Response({
            'error': 'Invalid role',
            'detail': f"Invalid role(s): {', '.join(invalid_roles)}"
        }, status=status.HTTP_400_BAD_REQUEST)

    try:
        decoded_token = _verify_firebase_token(id_token)
        
        # Get user info from the decoded token
        # firebase_uid = decoded_token['uid']
        email = decoded_token.get('email', '')
        
        # Try different possible name fields in the token
        first_name = decoded_token.get('given_name', '')
        if not first_name:
            first_name = decoded_token.get('name', '').split(' ')[0] if decoded_token.get('name') else ''
            
        last_name = decoded_token.get('family_name', '')
        if not last_name:
            name_parts = decoded_token.get('name', '').split(' ')
            last_name = ' '.join(name_parts[1:]) if len(name_parts) > 1 else ''

        # Get or create user
        User = get_user_model()
        user_created = False
        referred_by_user = None
        
        # Handle referral code validation for new loan applicants
        if 'loan_applicant' in roles_to_assign:
            if not ref_code:
                # Check if user already exists
                if not User.objects.filter(email=email).exists():
                    return Response({
                        'error': 'Referral code required',
                        'detail': 'Referral code is required for new loan applicants'
                    }, status=422)  # 422 Unprocessable Entity
            else:
                # Validate referral code
                try:
                    loan_officer_user_id = LoanOfficerProfile.decrypt_code(ref_code)
                    if not loan_officer_user_id:
                        return Response({
                            'error': 'Invalid referral code',
                            'detail': 'The provided referral code is invalid'
                        }, status=422)  # 422 Unprocessable Entity
                    
                    referred_by_user = User.objects.get(
                        id=loan_officer_user_id,
                        loan_officer_profile__isnull=False
                    )
                    
                except User.DoesNotExist:
                    return Response({
                        'error': 'Invalid referral code',
                        'detail': 'Referral code does not correspond to a valid loan officer'
                    }, status=422)  # 422 Unprocessable Entity
                except Exception as e:
                    logger.error(f"Error processing referral code: {str(e)}")
                    return Response({
                        'error': 'Invalid referral code',
                        'detail': 'Error processing referral code'
                    }, status=422)  # 422 Unprocessable Entity
        
        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            if not email:
                return Response({
                    'error': 'Email not provided',
                    'detail': 'Firebase token does not contain an email address'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            username = generate_unique_username(first_name, last_name)
            
            with transaction.atomic():
                user = User.objects.create_user(
                    username=username,
                    email=email,
                    first_name=first_name,
                    last_name=last_name,
                    referred_by=referred_by_user  # Set the referring loan officer
                )
                user_created = True
                
                # Assign role
                role_map = {role_obj.name: role_obj for role_obj in Role.objects.filter(name__in=roles_to_assign)}
                for role_name in roles_to_assign:
                    role_obj = role_map.get(role_name)
                    if role_obj:
                        user.roles.add(role_obj)
                # Create loan application only for loan applicants
                if 'loan_applicant' in roles_to_assign:
                    create_loan_application(user)

                if registration_type in {'organization', 'individual'}:
                    _ensure_platform_company_profile_for_legacy_registration(
                        user=user,
                        client_account=None,
                        registration_type=registration_type,
                        company_name=(request.data.get('company_name') or request.data.get('companyName') or '').strip(),
                        product_slug=request.data.get('product_slug') or request.data.get('productSlug') or 'loan',
                        role_names=roles_to_assign,
                    )

        # Generate JWT tokens
        refresh = RefreshToken.for_user(user)
        access_token = refresh.access_token

        # Get user data
        user_data = get_user_data(user, include_loan_detail=False)
        
        # Add profile completion status for loan officers
        profile_complete = True
        if 'loan_officer' in [role.name for role in user.roles.all()]:
            try:
                loan_officer_profile = user.loan_officer_profile
                profile_complete = True
            except LoanOfficerProfile.DoesNotExist:
                profile_complete = False

        return Response({
            'access': str(access_token),
            'refresh': str(refresh),
            'user': user_data,
            'user_created': user_created,
            'profile_complete': profile_complete
        }, status=status.HTTP_200_OK)

    except Role.DoesNotExist:
        logger.error("One or more roles do not exist")
        return Response({
            'error': 'Invalid role',
            'detail': 'One or more roles do not exist in the system'
        }, status=status.HTTP_400_BAD_REQUEST)
    except Exception as e:
        if auth is not None:
            if isinstance(e, auth.InvalidIdTokenError):
                logger.error(f"Invalid token error: {str(e)}")
                return Response({
                    'error': 'Invalid Firebase token',
                    'detail': str(e)
                }, status=status.HTTP_401_UNAUTHORIZED)
            if isinstance(e, auth.ExpiredIdTokenError):
                logger.error(f"Token expired error: {str(e)}")
                return Response({
                    'error': 'Firebase token has expired',
                    'detail': str(e)
                }, status=status.HTTP_401_UNAUTHORIZED)
            if isinstance(e, auth.RevokedIdTokenError):
                logger.error(f"Token revoked error: {str(e)}")
                return Response({
                    'error': 'Firebase token has been revoked',
                    'detail': str(e)
                }, status=status.HTTP_401_UNAUTHORIZED)
        logger.error(f"Unexpected error in firebase auth: {str(e)}", exc_info=True)
        return Response({
            'error': 'Authentication failed',
            'detail': str(e)
        }, status=status.HTTP_400_BAD_REQUEST)

# @csrf_exempt
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def login_view(request):
    identifier = request.data.get('email') or request.data.get('username') or request.data.get('identifier')
    password = request.data.get('password')

    if not identifier or not password:
        return Response({'error': 'Username/email and password required'}, status=status.HTTP_400_BAD_REQUEST)

    User = get_user_model()
    user = User.objects.filter(
        Q(email__iexact=identifier) | Q(username__iexact=identifier)
    ).first()
    if not user:
        return Response({'error': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)

    if not user.check_password(password):
        return Response({'error': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)

    # Generate JWT token
    refresh = RefreshToken.for_user(user)
    access_token = refresh.access_token

    # Get user data
    user_data = get_user_data(user, include_loan_detail=False)

    return Response({
        'access': str(access_token),
        'refresh': str(refresh),
        'user': user_data
    }, status=status.HTTP_200_OK)

@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def register_view(request):
    # Extract request data
    first_name = request.data.get('first_name')
    last_name = request.data.get('last_name')
    password = request.data.get('password')
    email = request.data.get('email')
    requested_role = request.data.get('role')
    registration_type = request.data.get('registration_type') or request.data.get('registrationType')
    ref_code = request.data.get('ref')
    phone = request.data.get('phone')
    is_company_onboarding = registration_type == 'organization'
    
    # Initialize referral user
    referred_by_user = None

    # Basic validation
    if not email or not password:
        return Response({'error': 'Email and password required'}, status=status.HTTP_400_BAD_REQUEST)

    if registration_type == 'organization':
        roles_to_assign = ['client_admin', 'loan_officer']
    elif registration_type == 'individual':
        roles_to_assign = ['loan_officer']
    else:
        roles_to_assign = [requested_role] if requested_role else []

    roles_to_assign = [role_name for role_name in roles_to_assign if role_name]
    roles_to_assign = list(dict.fromkeys(roles_to_assign))

    if not roles_to_assign:
        return Response({'error': 'Role is required'}, status=status.HTTP_400_BAD_REQUEST)

    valid_roles = set(Role.get_valid_role_names(use_cache=False))
    invalid_roles = [role_name for role_name in roles_to_assign if role_name not in valid_roles]
    if invalid_roles:
        return Response({'error': f"Invalid role(s): {', '.join(invalid_roles)}"}, status=status.HTTP_400_BAD_REQUEST)

    if CustomUser.objects.filter(email=email).exists():
        return Response({'error': 'A user with that email already exists.'}, status=status.HTTP_400_BAD_REQUEST)
    
    # Handle loan applicant referral validation
    is_loan_applicant = 'loan_applicant' in roles_to_assign
    is_loan_officer = 'loan_officer' in roles_to_assign
    is_client_admin = 'client_admin' in roles_to_assign

    if is_loan_applicant:
        if not ref_code:
            return Response({'error': 'Referral code is required for loan applicants'}, status=422)
        
        try:
            loan_officer_user_id = LoanOfficerProfile.decrypt_code(ref_code)
            if not loan_officer_user_id:
                return Response({'error': 'Invalid referral code'}, status=422)

            referred_by_user = CustomUser.objects.get(
                id=loan_officer_user_id,
                loan_officer_profile__isnull=False
            )
        except CustomUser.DoesNotExist:
            return Response({'error': 'Referral code does not correspond to a valid loan officer'}, status=422)
        except Exception as e:
            logger.error(f"Error processing referral code: {str(e)}")
            return Response({'error': 'Error processing referral code'}, status=422)

    company_logo = request.data.get('company_logo') or request.data.get('companyLogo')

    # Prepare loan officer data
    loan_officer_data = {}
    if is_loan_officer and not is_company_onboarding:
        loan_officer_data = {
            'dre_number': request.data.get('dre_number'),
            'dre_expiry': request.data.get('dre_expiry'),
            'nmls_id': request.data.get('nmls_id'),
            'business_address': request.data.get('business_address'),
            'company_name': request.data.get('company_name'),
        }

    client_account = None
    if (is_client_admin or is_loan_officer) and company_logo:
        company_name = (request.data.get('company_name') or request.data.get('companyName') or '').strip()
        if not company_name:
            return Response({'error': 'Company name is required to set a company logo'}, status=status.HTTP_400_BAD_REQUEST)
        client_id = _generate_client_id(company_name)
        client_account = ClientAccount(
            client_id=client_id,
            name=company_name,
            logo_url=company_logo,
            is_active=True,
            verification_status='pending' if is_company_onboarding else 'approved',
            verified_at=None if is_company_onboarding else timezone.now()
        )
    elif is_client_admin:
        company_name = (request.data.get('company_name') or request.data.get('companyName') or '').strip()
        if not company_name:
            return Response({'error': 'Company name is required'}, status=status.HTTP_400_BAD_REQUEST)
        client_id = _generate_client_id(company_name)
        client_account = ClientAccount(
            client_id=client_id,
            name=company_name,
            is_active=True,
            verification_status='pending' if is_company_onboarding else 'approved',
            verified_at=None if is_company_onboarding else timezone.now()
        )

    # Generate unique username
    username = generate_unique_username(first_name, last_name)
    
    # Create user and related objects in transaction
    try:
        with transaction.atomic():
            if client_account:
                client_account.save()

            # Create user
            user = CustomUser.objects.create_user(
                username=username, 
                email=email, 
                password=password, 
                first_name=first_name, 
                last_name=last_name, 
                phone=phone,
                referred_by=referred_by_user,
                client_id=client_account.client_id if client_account else None,
                company_logo=company_logo if company_logo else None,
            )

            # Assign role
            role_map = {role_obj.name: role_obj for role_obj in Role.objects.filter(name__in=roles_to_assign)}
            for role_name in roles_to_assign:
                role_obj = role_map.get(role_name)
                if role_obj:
                    user.roles.add(role_obj)
            # Create loan officer profile
            if is_loan_officer and not is_company_onboarding:
                
                # Parse dre_expiry date
                dre_expiry_date = None
                if loan_officer_data.get('dre_expiry'):
                    try:
                        dre_expiry_date = datetime.strptime(loan_officer_data.get('dre_expiry'), '%Y-%m-%d').date()
                    except ValueError as date_error:
                        logger.error(f"Invalid dre_expiry format: {loan_officer_data.get('dre_expiry')}")
                        raise ValueError(f"Invalid date format for dre_expiry. Expected YYYY-MM-DD")
                
                LoanOfficerProfile.objects.create(
                    user=user,
                    dre_number=loan_officer_data.get('dre_number'),
                    dre_expiry=dre_expiry_date,
                    nmls_id=loan_officer_data.get('nmls_id'),
                    business_address=loan_officer_data.get('business_address'),
                    company_name=loan_officer_data.get('company_name')
                )

            # Create loan application
            if is_loan_applicant:
                create_loan_application(user)

            if registration_type in {'organization', 'individual'}:
                _ensure_platform_company_profile_for_legacy_registration(
                    user=user,
                    client_account=client_account,
                    registration_type=registration_type,
                    company_name=(request.data.get('company_name') or request.data.get('companyName') or '').strip(),
                    product_slug=request.data.get('product_slug') or request.data.get('productSlug') or 'loan',
                    role_names=roles_to_assign,
                )

    except Role.DoesNotExist:
        logger.error("One or more roles do not exist")
        return Response({'error': 'Invalid role'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception as e:
        logger.error(f"Error creating user account: {str(e)}", exc_info=True)
        return Response({'error': f'Error creating user account: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    # Generate JWT tokens
    refresh = RefreshToken.for_user(user)

    # Get user data
    user_data = get_user_data(user, include_loan_detail=False)

    return Response({
        'user': user_data,
        'refresh': str(refresh),
        'access': str(refresh.access_token)
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_user_by_admin(request):
    if not user_has_admin_role(request.user):
        return Response({'error': 'You do not have permission to create users'}, status=status.HTTP_403_FORBIDDEN)

    first_name = request.data.get('first_name', '')
    last_name = request.data.get('last_name', '')
    password = request.data.get('password')
    email = request.data.get('email')
    role = request.data.get('role')
    phone = request.data.get('phone')

    if not email or not password or not role:
        return Response({'error': 'Email, password, and role are required'}, status=status.HTTP_400_BAD_REQUEST)

    if CustomUser.objects.filter(email=email).exists():
        return Response({'error': 'A user with that email already exists.'}, status=status.HTTP_400_BAD_REQUEST)

    if not Role.is_valid_role(role, use_cache=False):
        return Response({'error': 'Invalid role'}, status=status.HTTP_400_BAD_REQUEST)

    if role == 'dokrunch_admin' and not request.user.roles.filter(name='dokrunch_admin').exists():
        return Response({'error': 'You do not have permission to assign that role'}, status=status.HTTP_403_FORBIDDEN)

    requester_roles = set(request.user.roles.values_list('name', flat=True))
    manageable_roles = _get_manageable_roles(requester_roles)
    if role not in manageable_roles:
        return Response({'error': 'You do not have permission to assign that role'}, status=status.HTTP_403_FORBIDDEN)

    requested_client_id = request.data.get('client_id') or request.query_params.get('client_id')
    client_id = None
    client_account = None
    if 'dokrunch_admin' in requester_roles:
        client_id = requested_client_id or request.user.client_id
    else:
        if request.user.client_id and requested_client_id and requested_client_id != request.user.client_id:
            return Response(
                {'error': 'Client mismatch', 'detail': 'client_id does not match your account'},
                status=status.HTTP_403_FORBIDDEN
            )
        client_id = request.user.client_id or requested_client_id
        if not client_id:
            return Response(
                {'error': 'Client context missing', 'detail': 'client_id is required to create users'},
                status=status.HTTP_400_BAD_REQUEST
            )

    if client_id:
        try:
            client_account = ClientAccount.objects.get(client_id=client_id)
        except ClientAccount.DoesNotExist:
            return Response(
                {'error': 'Client not configured', 'detail': 'Configure this client before adding users.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not client_account.is_active:
            return Response(
                {'error': 'Client inactive', 'detail': 'This client is currently inactive.'},
                status=status.HTTP_403_FORBIDDEN
            )
        if not request.user.client_id and 'client_admin' in requester_roles and 'dokrunch_admin' not in requester_roles:
            request.user.client_id = client_id
            request.user.save(update_fields=['client_id'])

    username = generate_unique_username(first_name, last_name)

    try:
        with transaction.atomic():
            seat_required = role_requires_seat(role)
            if client_account and seat_required:
                locked_account = ClientAccount.objects.select_for_update().get(id=client_account.id)
                current_count = get_seat_user_count(client_id)
                if current_count >= locked_account.user_limit:
                    return Response(
                        build_seat_limit_payload(current_count, locked_account.user_limit),
                        status=status.HTTP_403_FORBIDDEN
                    )
            user = CustomUser.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                phone=phone,
                client_id=client_id,
            )

            role_obj = Role.objects.get(name=role)
            user.roles.add(role_obj)
            maybe_assign_client_admin(user, role)

            if role == 'loan_applicant':
                create_loan_application(user)
            elif role == 'loan_officer':
                ensure_loan_officer_profile(
                    user,
                    client_account=client_account,
                    company_name=request.data.get('company_name'),
                    auto_approve=True
                )

    except Role.DoesNotExist:
        logger.error(f"Role '{role}' does not exist")
        return Response({'error': f'Invalid role: {role}'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception as e:
        logger.error(f"Error creating user account: {str(e)}", exc_info=True)
        return Response({'error': f'Error creating user account: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    user_data = get_user_data(user, include_loan_detail=False)

    create_and_send(
    user=user,
    message="Your account has been created",
    sender=request.user,
    ntype='system'
)

    return Response({'user': user_data}, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_users(request):
    if not user_has_admin_role(request.user):
        return Response({'error': 'You do not have permission to view users'}, status=status.HTTP_403_FORBIDDEN)

    requester_roles = set(request.user.roles.values_list('name', flat=True))
    client_id = None
    if 'dokrunch_admin' in requester_roles:
        client_id = request.query_params.get('client_id') or request.data.get('client_id')
    else:
        client_id = request.user.client_id
        if not client_id:
            return Response(
                {'error': 'Client context missing', 'detail': 'client_id is required to list users'},
                status=status.HTTP_400_BAD_REQUEST
            )

    query = (request.query_params.get('search') or request.query_params.get('q') or '').strip()
    role_filter = request.query_params.get('role') or request.query_params.get('roles')
    status_filter = request.query_params.get('status')
    sort_field = request.query_params.get('sort')
    sort_order = (request.query_params.get('order') or 'asc').lower()

    base_queryset = CustomUser.objects.all().prefetch_related('roles')
    if client_id:
        base_queryset = base_queryset.filter(client_id=client_id)
    queryset = base_queryset

    if query:
        queryset = queryset.filter(
            Q(email__icontains=query) |
            Q(first_name__icontains=query) |
            Q(last_name__icontains=query) |
            Q(username__icontains=query)
        )

    if role_filter and role_filter not in ['all', '']:
        role_values = [role.strip() for role in role_filter.split(',') if role.strip()]
        if role_values:
            queryset = queryset.filter(roles__name__in=role_values)

    if status_filter and status_filter not in ['all', '']:
        if status_filter == 'active':
            queryset = queryset.filter(is_active=True)
        elif status_filter == 'inactive':
            queryset = queryset.filter(is_active=False)

    queryset = queryset.distinct()

    sort_map = {
        'created_at': ['created_at'],
        'last_login': ['last_login'],
        'email': ['email'],
        'first_name': ['first_name'],
        'last_name': ['last_name'],
        'name': ['first_name', 'last_name'],
    }
    if sort_field in sort_map:
        fields = sort_map[sort_field]
        if sort_order == 'desc':
            fields = [f'-{field}' for field in fields]
        queryset = queryset.order_by(*fields)
    else:
        queryset = queryset.order_by('id')

    user_list = []

    for user in queryset:
        roles = [role.name for role in user.roles.all()]
        user_list.append({
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'role': roles,
            'is_active': user.is_active,
            'date_created': user.created_at.isoformat() if user.created_at else None,
            'mfa_enabled': user.mfa_enabled,
            'password_last_reset': user.password_last_reset.isoformat() if user.password_last_reset else None,
            'created_at': user.created_at.isoformat() if user.created_at else None,
            'last_login': user.last_login.isoformat() if user.last_login else None,
        })

    seat_limit = None
    seat_used = None
    seat_remaining = None
    total_count = base_queryset.distinct().count()
    if client_id:
        client_account = ClientAccount.objects.filter(client_id=client_id).first()
        if client_account:
            seat_limit = client_account.user_limit
            seat_used = get_seat_user_count(client_id)
            seat_remaining = max(seat_limit - seat_used, 0)

    return Response(
        {
            'count': len(user_list),
            'total_count': total_count,
            'seat_limit': seat_limit,
            'seat_used': seat_used,
            'seat_remaining': seat_remaining,
            'users': user_list,
        },
        status=status.HTTP_200_OK
    )


def _serialize_admin_user(user):
    roles = [role.name for role in user.roles.all()]
    return {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'role': roles,
        'is_active': user.is_active,
        'date_created': user.created_at.isoformat() if user.created_at else None,
        'mfa_enabled': user.mfa_enabled,
        'password_last_reset': user.password_last_reset.isoformat() if user.password_last_reset else None,
        'created_at': user.created_at.isoformat() if user.created_at else None,
        'last_login': user.last_login.isoformat() if user.last_login else None,
    }


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_user_detail(request, user_id):
    if not user_has_admin_role(request.user):
        return Response({'error': 'You do not have permission to manage users'}, status=status.HTTP_403_FORBIDDEN)

    requester_roles = set(request.user.roles.values_list('name', flat=True))

    try:
        user = CustomUser.objects.prefetch_related('roles').get(id=user_id)
    except CustomUser.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    if 'dokrunch_admin' not in requester_roles:
        requester_client_id = request.user.client_id
        if not requester_client_id or user.client_id != requester_client_id:
            return Response({'error': 'You do not have permission to manage this user'}, status=status.HTTP_403_FORBIDDEN)

    if request.method == 'PATCH':
        roles_payload = None
        final_roles = None
        existing_roles = set(user.roles.values_list('name', flat=True))
        roles_provided = 'roles' in request.data or 'role' in request.data
        is_active_provided = 'is_active' in request.data

        if not roles_provided and not is_active_provided:
            return Response(
                {'error': 'Provide is_active or roles to update'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if 'dokrunch_admin' in existing_roles and 'dokrunch_admin' not in requester_roles:
            return Response({'error': 'You do not have permission to manage this user'}, status=status.HTTP_403_FORBIDDEN)

        if roles_provided:
            role_payload = request.data.get('roles') or request.data.get('role')
            roles_payload = _normalize_roles_payload(role_payload)
            final_roles, error_response = _resolve_roles_for_update(
                requester_roles=requester_roles,
                requested_roles=roles_payload,
                existing_roles=existing_roles
            )
            if error_response:
                return error_response

            if user.id == request.user.id:
                if 'client_admin' in requester_roles and 'client_admin' not in final_roles:
                    return Response(
                        {'error': 'Cannot remove your own client admin role'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                if 'dokrunch_admin' in requester_roles and 'dokrunch_admin' not in final_roles:
                    return Response(
                        {'error': 'Cannot remove your own dokrunch admin role'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

        is_active = None
        if is_active_provided:
            is_active = request.data.get('is_active')
            if isinstance(is_active, str):
                is_active = is_active.lower() == 'true'
            is_active = bool(is_active)

            if user.id == request.user.id and is_active is False:
                return Response(
                    {'error': 'Cannot deactivate your own account'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        final_is_active = user.is_active if is_active is None else is_active

        if user.client_id and 'client_admin' in existing_roles and user.is_active:
            removing_client_admin = False
            if final_roles is not None and 'client_admin' not in final_roles:
                removing_client_admin = True
            if is_active_provided and not final_is_active:
                removing_client_admin = True
            if removing_client_admin:
                remaining_admins = _get_active_client_admin_count(user.client_id, exclude_user_ids=[user.id])
                if remaining_admins == 0:
                    return Response(
                        {'error': 'Cannot remove the last active client admin'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

        try:
            with transaction.atomic():
                if final_roles is not None and user.client_id:
                    existing_seat = _has_seat_role(existing_roles)
                    new_seat = _has_seat_role(final_roles)
                    if not existing_seat and new_seat:
                        client_account = ClientAccount.objects.select_for_update().get(client_id=user.client_id)
                        current_count = get_seat_user_count(user.client_id)
                        if current_count >= client_account.user_limit:
                            return Response(
                                build_seat_limit_payload(current_count, client_account.user_limit),
                                status=status.HTTP_403_FORBIDDEN
                            )

                if is_active_provided:
                    user.is_active = final_is_active

                if final_roles is not None:
                    role_objects = Role.objects.filter(name__in=final_roles)
                    user.roles.set(role_objects)
                    if 'loan_applicant' in final_roles and not hasattr(user, 'loan_application'):
                        create_loan_application(user)
                    if 'loan_officer' in final_roles:
                        client_account = None
                        if user.client_id:
                            client_account = ClientAccount.objects.filter(client_id=user.client_id).first()
                        ensure_loan_officer_profile(
                            user,
                            client_account=client_account,
                            company_name=request.data.get('company_name'),
                            auto_approve=True
                        )

                if is_active_provided and final_roles is not None:
                    user.save()
                elif final_roles is not None:
                    user.save()
                else:
                    user.save(update_fields=['is_active'])
        except ClientAccount.DoesNotExist:
            return Response(
                {'error': 'Client not configured', 'detail': 'Configure this client before adding users.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response({'user': _serialize_admin_user(user)}, status=status.HTTP_200_OK)

    if user.id == request.user.id:
        return Response({'error': 'Cannot delete your own account'}, status=status.HTTP_400_BAD_REQUEST)

    target_roles = set(user.roles.values_list('name', flat=True))
    if 'dokrunch_admin' in target_roles and 'dokrunch_admin' not in requester_roles:
        return Response({'error': 'You do not have permission to manage this user'}, status=status.HTTP_403_FORBIDDEN)

    if user.client_id and 'client_admin' in target_roles and user.is_active:
        remaining_admins = _get_active_client_admin_count(user.client_id, exclude_user_ids=[user.id])
        if remaining_admins == 0:
            return Response(
                {'error': 'Cannot remove the last active client admin'},
                status=status.HTTP_400_BAD_REQUEST
            )

    user.delete()
    return Response({'message': 'User deleted successfully'}, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def bulk_user_action(request):
    if not user_has_admin_role(request.user):
        return Response({'error': 'You do not have permission to manage users'}, status=status.HTTP_403_FORBIDDEN)

    action = (request.data.get('action') or '').strip().lower()
    user_ids = request.data.get('user_ids') or request.data.get('ids')
    if not isinstance(user_ids, list) or not user_ids:
        return Response({'error': 'user_ids must be a non-empty list'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        target_ids = [int(user_id) for user_id in user_ids]
    except (TypeError, ValueError):
        return Response({'error': 'user_ids must contain valid integers'}, status=status.HTTP_400_BAD_REQUEST)

    requester_roles = set(request.user.roles.values_list('name', flat=True))
    client_id, client_account, error_response = _get_client_scope(request)
    if error_response:
        return error_response

    target_users = list(
        CustomUser.objects.prefetch_related('roles')
        .filter(id__in=target_ids, client_id=client_id)
        .distinct()
    )
    if len(target_users) != len(set(target_ids)):
        return Response({'error': 'One or more users were not found in this client'}, status=status.HTTP_404_NOT_FOUND)

    if 'dokrunch_admin' not in requester_roles:
        for target_user in target_users:
            if target_user.roles.filter(name='dokrunch_admin').exists():
                return Response({'error': 'You do not have permission to manage this user'}, status=status.HTTP_403_FORBIDDEN)

    if action in ['deactivate', 'delete'] and request.user.id in target_ids:
        return Response({'error': 'Cannot perform this action on your own account'}, status=status.HTTP_400_BAD_REQUEST)

    if action not in ['activate', 'deactivate', 'delete', 'set_roles']:
        return Response({'error': 'Invalid action'}, status=status.HTTP_400_BAD_REQUEST)

    if action == 'set_roles':
        role_payload = request.data.get('roles') or request.data.get('role')
        requested_roles = _normalize_roles_payload(role_payload)
        if not requested_roles:
            return Response({'error': 'At least one role is required'}, status=status.HTTP_400_BAD_REQUEST)

        final_roles_map = {}
        seat_additions = 0
        removing_admin_ids = []

        for target_user in target_users:
            existing_roles = {role.name for role in target_user.roles.all()}
            final_roles, error_response = _resolve_roles_for_update(
                requester_roles=requester_roles,
                requested_roles=requested_roles,
                existing_roles=existing_roles
            )
            if error_response:
                return error_response

            if target_user.id == request.user.id:
                if 'client_admin' in requester_roles and 'client_admin' not in final_roles:
                    return Response(
                        {'error': 'Cannot remove your own client admin role'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                if 'dokrunch_admin' in requester_roles and 'dokrunch_admin' not in final_roles:
                    return Response(
                        {'error': 'Cannot remove your own dokrunch admin role'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

            if target_user.is_active and 'client_admin' in existing_roles and 'client_admin' not in final_roles:
                removing_admin_ids.append(target_user.id)

            if not _has_seat_role(existing_roles) and _has_seat_role(final_roles):
                seat_additions += 1

            final_roles_map[target_user.id] = final_roles

        if removing_admin_ids:
            remaining_admins = _get_active_client_admin_count(client_id, exclude_user_ids=removing_admin_ids)
            if remaining_admins == 0:
                return Response(
                    {'error': 'Cannot remove the last active client admin'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        try:
            with transaction.atomic():
                if seat_additions > 0 and client_account:
                    locked_account = ClientAccount.objects.select_for_update().get(id=client_account.id)
                    current_count = get_seat_user_count(client_id)
                    if current_count + seat_additions > locked_account.user_limit:
                        return Response(
                            build_seat_limit_payload(current_count, locked_account.user_limit),
                            status=status.HTTP_403_FORBIDDEN
                        )

                all_roles = set()
                for roles in final_roles_map.values():
                    all_roles.update(roles)
                role_lookup = {role.name: role for role in Role.objects.filter(name__in=all_roles)}

                for target_user in target_users:
                    final_roles = final_roles_map[target_user.id]
                    target_user.roles.set([role_lookup[role] for role in final_roles if role in role_lookup])
                    if 'loan_applicant' in final_roles and not hasattr(target_user, 'loan_application'):
                        create_loan_application(target_user)
                    if 'loan_officer' in final_roles:
                        ensure_loan_officer_profile(
                            target_user,
                            client_account=client_account,
                            company_name=request.data.get('company_name'),
                            auto_approve=True
                        )
        except ClientAccount.DoesNotExist:
            return Response(
                {'error': 'Client not configured', 'detail': 'Configure this client before adding users.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {'message': f'Updated roles for {len(target_users)} users'},
            status=status.HTTP_200_OK
        )

    if action in ['activate', 'deactivate']:
        next_status = action == 'activate'
        if not next_status:
            removing_admin_ids = [
                target_user.id
                for target_user in target_users
                if target_user.is_active and target_user.roles.filter(name='client_admin').exists()
            ]
            if removing_admin_ids:
                remaining_admins = _get_active_client_admin_count(client_id, exclude_user_ids=removing_admin_ids)
                if remaining_admins == 0:
                    return Response(
                        {'error': 'Cannot remove the last active client admin'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
        CustomUser.objects.filter(id__in=target_ids, client_id=client_id).update(is_active=next_status)
        return Response(
            {'message': f'{ "Activated" if next_status else "Deactivated" } {len(target_users)} users'},
            status=status.HTTP_200_OK
        )

    if action == 'delete':
        removing_admin_ids = [
            target_user.id
            for target_user in target_users
            if target_user.is_active and target_user.roles.filter(name='client_admin').exists()
        ]
        if removing_admin_ids:
            remaining_admins = _get_active_client_admin_count(client_id, exclude_user_ids=removing_admin_ids)
            if remaining_admins == 0:
                return Response(
                    {'error': 'Cannot remove the last active client admin'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        CustomUser.objects.filter(id__in=target_ids, client_id=client_id).delete()
        return Response({'message': f'Deleted {len(target_users)} users'}, status=status.HTTP_200_OK)

    return Response({'error': 'Invalid action'}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def organization_dashboard_metrics(request):
    if not user_has_admin_role(request.user):
        return Response({'error': 'You do not have permission to view organization metrics'}, status=status.HTTP_403_FORBIDDEN)

    client_id = getattr(request.user, 'client_id', None)

    users_qs = CustomUser.objects.all()
    loans_qs = LoanApplication.objects.filter(is_archived=False)
    files_qs = UploadedFile.objects.all()

    if client_id:
        users_qs = users_qs.filter(client_id=client_id)
        loans_qs = loans_qs.filter(user__client_id=client_id)
        files_qs = files_qs.filter(
            Q(host__client_id=client_id) | Q(loan_application__user__client_id=client_id)
        )

    total_members = users_qs.distinct().count()
    loan_officers = users_qs.filter(roles__name='loan_officer').distinct().count()
    client_admins = users_qs.filter(roles__name='client_admin').distinct().count()

    processed_statuses = ['completed', 'post_processed', 'validated', 'processed']
    pending_statuses = ['pending', 'processing']
    failed_statuses = ['error', 'invalid', 'failed']

    total_documents = files_qs.count()
    processed_documents = files_qs.filter(
        Q(status__in=processed_statuses) | Q(validated_status='approved')
    ).count()
    pending_documents = files_qs.filter(status__in=pending_statuses).count()
    failed_documents = files_qs.filter(
        Q(status__in=failed_statuses) | Q(validated_status='rejected')
    ).count()

    status_counts = dict(
        loans_qs.values('status').annotate(count=Count('status')).values_list('status', 'count')
    )
    closed_statuses = ['completed', 'approved', 'rejected', 'error']
    open_statuses = ['new', 'in_progress', 'verified']

    total_loans = loans_qs.count()
    closed_loans = loans_qs.filter(status__in=closed_statuses).count()
    open_loans = loans_qs.filter(status__in=open_statuses).count()

    status_label_map = {code: label for code, label in LoanApplication.STATUS_CHOICES}
    by_status = [
        {
            'status': status_code,
            'label': status_label_map.get(status_code, status_code),
            'count': count,
        }
        for status_code, count in status_counts.items()
    ]

    org_name = None
    loan_officer_profile = getattr(request.user, 'loan_officer_profile', None)
    if loan_officer_profile and loan_officer_profile.company_name:
        org_name = loan_officer_profile.company_name

    payload = {
        'organization': {
            'name': org_name,
            'client_id': client_id,
        },
        'members': {
            'total': total_members,
            'loan_officers': loan_officers,
            'client_admins': client_admins,
        },
        'documents': {
            'total': total_documents,
            'processed': processed_documents,
            'pending': pending_documents,
            'failed': failed_documents,
        },
        'loan_applications': {
            'total': total_loans,
            'open': open_loans,
            'closed': closed_loans,
            'by_status': by_status,
        },
        'as_of': timezone.now().isoformat(),
    }

    return Response(payload, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_notifications(request):
    notifications = (
        Notification.objects.select_related('sender', 'event').prefetch_related('role_targets')
        .filter(recipient=request.user)
        .order_by('-created_at')[:50]
    )
    payload = [serialize_notification(notification) for notification in notifications]
    return Response({'count': len(payload), 'notifications': payload}, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_notifications_read(request):
    notification_id = request.data.get('notification_id')
    notification_ids = request.data.get('notification_ids')
    mark_all = bool(request.data.get('mark_all'))

    notifications = Notification.objects.filter(recipient=request.user, is_read=False)

    if mark_all:
        pass
    elif notification_id is not None:
        notifications = notifications.filter(id=notification_id)
    elif notification_ids is not None:
        if not isinstance(notification_ids, list):
            return Response({'error': 'notification_ids must be a list'}, status=status.HTTP_400_BAD_REQUEST)
        notifications = notifications.filter(id__in=notification_ids)
    else:
        return Response(
            {'error': 'notification_id, notification_ids, or mark_all is required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    updated = notifications.update(is_read=True)
    return Response({'count': updated}, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def delete_notifications(request):
    notification_id = request.data.get('notification_id')
    notification_ids = request.data.get('notification_ids')

    if notification_id is None and notification_ids is None:
        return Response(
            {'error': 'notification_id or notification_ids is required'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if notification_ids is not None and not isinstance(notification_ids, list):
        return Response({'error': 'notification_ids must be a list'}, status=status.HTTP_400_BAD_REQUEST)

    queryset = Notification.objects.filter(recipient=request.user)

    if notification_id is not None:
        try:
            notification_id = int(notification_id)
        except (TypeError, ValueError):
            return Response({'error': 'notification_id must be an integer'}, status=status.HTTP_400_BAD_REQUEST)
        queryset = queryset.filter(id=notification_id)

    if notification_ids is not None:
        try:
            notification_ids = [int(raw_id) for raw_id in notification_ids]
        except (TypeError, ValueError):
            return Response({'error': 'notification_ids must contain integers'}, status=status.HTTP_400_BAD_REQUEST)
        queryset = queryset.filter(id__in=notification_ids)

    deleted_count = queryset.count()
    queryset.delete()
    return Response({'count': deleted_count}, status=status.HTTP_200_OK)


# @api_view(['GET'])
# @permission_classes([IsAuthenticated])
# def notification_recipients(request):
#     recipients = resolve_notification_recipients(request.user)
#     payload = [serialize_notification_recipient(user) for user in recipients]
#     return Response({'count': len(payload), 'recipients': payload}, status=status.HTTP_200_OK)


# @api_view(['POST'])
# @permission_classes([IsAuthenticated])
# def send_notification(request):
#     message = (request.data.get('message') or '').strip()
#     if not message:
#         return Response({'error': 'Message is required'}, status=status.HTTP_400_BAD_REQUEST)

#     allowed_recipients = resolve_notification_recipients(request.user)
#     if not allowed_recipients:
#         return Response({'error': 'No recipients available for this user'}, status=status.HTTP_400_BAD_REQUEST)

#     allowed_by_id = {user.id: user for user in allowed_recipients}
#     raw_ids = request.data.get('recipient_ids')
#     if raw_ids is None:
#         raw_ids = request.data.get('recipient_id')
#     recipient_ids = []
#     if raw_ids is not None:
#         if isinstance(raw_ids, list):
#             recipient_ids = [int(item) for item in raw_ids]
#         else:
#             recipient_ids = [int(raw_ids)]

#     if recipient_ids:
#         recipients = []
#         invalid_ids = []
#         for recipient_id in recipient_ids:
#             user = allowed_by_id.get(recipient_id)
#             if user:
#                 recipients.append(user)
#             else:
#                 invalid_ids.append(recipient_id)
#         if invalid_ids:
#             return Response({'error': 'Invalid recipient selection'}, status=status.HTTP_400_BAD_REQUEST)
#     else:
#         recipients = allowed_recipients

#     channel_layer = get_channel_layer()
#     created = []

#     for recipient in recipients:
#         notification = Notification.objects.create(
#             sender=request.user,
#             recipient=recipient,
#             message=message,
#         )
#         serialized = serialize_notification(notification)
#         created.append(serialized)

#         if channel_layer:
#             async_to_sync(channel_layer.group_send)(
#                 f"user_{recipient.id}",
#                 {'type': 'notification.message', 'notification': serialized}
#             )

#     return Response({'count': len(created), 'notifications': created}, status=status.HTTP_201_CREATED)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def send_notification(request):
    message = (request.data.get('message') or '').strip()
    role = request.data.get('role') or request.data.get('roles')
    client_id = request.data.get('client_id')
    user_ids = request.data.get('user_ids')
    recipient_id = request.data.get('recipient_id')
    event_code = request.data.get('event_code')
    event_context = request.data.get('event_context') or {}

    if not message and not event_code:
        return Response({'error': 'message or event_code is required'}, status=status.HTTP_400_BAD_REQUEST)

    if user_ids is not None and not isinstance(user_ids, list):
        return Response({'error': 'user_ids must be a list'}, status=status.HTTP_400_BAD_REQUEST)
    if recipient_id is not None and user_ids is not None:
        return Response({'error': 'recipient_id and user_ids cannot be combined'}, status=status.HTTP_400_BAD_REQUEST)

    if recipient_id is not None:
        try:
            recipient_id = int(recipient_id)
        except (TypeError, ValueError):
            return Response({'error': 'recipient_id must be an integer'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            recipient, resolved_client_id = resolve_direct_recipient(request.user, recipient_id)
        except PermissionError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_403_FORBIDDEN)

        if event_code:
            if not NotificationEvent.objects.filter(code=event_code).exists():
                return Response({'error': 'Invalid event_code'}, status=status.HTTP_400_BAD_REQUEST)
            if not isinstance(event_context, dict):
                return Response({'error': 'event_context must be an object/dictionary'}, status=status.HTTP_400_BAD_REQUEST)

            triggered = trigger_event(
                event_code=event_code,
                user=recipient,
                context=event_context,
                exact_recipient=True,
            )
            return Response({'count': 1 if triggered else 0}, status=status.HTTP_200_OK)

        notification = send_direct(
            sender=request.user,
            recipient=recipient,
            message=message,
            client_id=resolved_client_id,
        )
        return Response(
            {'count': 1, 'notifications': [serialize_notification(notification)]},
            status=status.HTTP_200_OK
        )

    if event_code:
        if not NotificationEvent.objects.filter(code=event_code).exists():
            return Response({'error': 'Invalid event_code'}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(event_context, dict):
            return Response({'error': 'event_context must be an object/dictionary'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            users, _, _ = resolve_broadcast_recipients(
                sender=request.user,
                role_targets=role,
                client_id=client_id,
                user_ids=user_ids,
            )
        except PermissionError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_403_FORBIDDEN)

        count = 0
        for user in users:
            if trigger_event(event_code=event_code, user=user, context=event_context, exact_recipient=True):
                count += 1

        return Response({'count': count}, status=status.HTTP_200_OK)

    try:
        count = send_broadcast(
            sender=request.user,
            message=message,
            role=role,
            client_id=client_id,
            user_ids=user_ids,
        )
    except PermissionError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_403_FORBIDDEN)

    return Response({'count': count}, status=status.HTTP_200_OK)


# Used in AuthContext to allow for login to persist.
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_auth(request):
    user = request.user
    selected_role = request.GET.get('selectedRole');
    # Get user data
    user_data = get_user_data(user, include_loan_detail=False)

    # If a selected role was provided, verify it's valid for this user
    user_roles = [role.name for role in user.roles.all()]
    if selected_role:
        if selected_role in user_roles:
            # Add the active role to the response
            user_data['activeRole'] = selected_role
            return Response({'user': user_data})
        else:
            # Return error if selected role is invalid
            return Response(
                {'error': 'Invalid role selection', 'message': 'The selected role is not assigned to this user'},
                status=403
            )
    print(user_data)
    
    # If no role was provided or validation passed
    return Response({'user': user_data})

@api_view(['POST', 'PUT', 'PATCH'])
@permission_classes([IsAuthenticated])
def complete_loan_officer_profile(request):
    """
    Complete or update loan officer profile for loan officers.
    - POST: create profile (first time)
    - PUT/PATCH: update existing profile
    """
    user = request.user
    
    # Ensure user has loan_officer role; auto-assign if missing
    user_roles = [role.name for role in user.roles.all()]
    if 'loan_officer' not in user_roles:
        role_obj = Role.objects.filter(name='loan_officer').first()
        if not role_obj:
            return Response({
                'error': 'Role not configured',
                'detail': 'Loan officer role is missing from the system'
            }, status=status.HTTP_400_BAD_REQUEST)
        user.roles.add(role_obj)
        user_roles.append('loan_officer')
    # Handle updates if profile already exists
    is_update = request.method in ['PUT', 'PATCH']
    profile_exists = hasattr(user, 'loan_officer_profile')
    if not is_update and profile_exists:
        return Response({
            'error': 'Profile already exists',
            'detail': 'Loan officer profile has already been completed'
        }, status=status.HTTP_400_BAD_REQUEST)
    if is_update and not profile_exists:
        return Response({
            'error': 'Profile not found',
            'detail': 'Complete the profile first before updating'
        }, status=status.HTTP_404_NOT_FOUND)
    
    # Extract loan officer data from request
    loan_officer_data = {
        'dre_number': request.data.get('dre_number'),
        'dre_expiry': request.data.get('dre_expiry'),
        'nmls_id': request.data.get('nmls_id'),
        'business_address': request.data.get('business_address'),
        'company_name': request.data.get('company_name'),
    }
    
    # Validate required fields (customize as needed)
    # required_fields = ['dre_number', 'company_name']
    # missing_fields = [field for field in required_fields if not loan_officer_data.get(field)]
    
    # if missing_fields:
    #     return Response({
    #         'error': 'Missing required fields',
    #         'detail': f'The following fields are required: {", ".join(missing_fields)}'
    #     }, status=status.HTTP_400_BAD_REQUEST)
    
    # Update user basic information if provided
    user_updated = False
    
    # Update first_name if provided
    first_name = request.data.get('first_name')
    if first_name and first_name != user.first_name:
        user.first_name = first_name
        user_updated = True
    
    # Update last_name if provided
    last_name = request.data.get('last_name')
    if last_name and last_name != user.last_name:
        user.last_name = last_name
        user_updated = True
    
    # Update phone if provided
    phone = request.data.get('phone')
    if phone and phone != user.phone:
        user.phone = phone
        user_updated = True
    
    # Save user if any fields were updated
    if user_updated:
        user.save()

    client_account = None
    is_company_verified = False
    if user.client_id:
        client_account = ClientAccount.objects.filter(
            client_id=user.client_id
        ).only('verification_status').first()
        is_company_verified = bool(
            client_account and client_account.verification_status == 'approved'
        )
    
    try:
        with transaction.atomic():
            # Parse dre_expiry date
            dre_expiry_date = None
            if loan_officer_data.get('dre_expiry'):
                try:
                    dre_expiry_date = datetime.strptime(loan_officer_data.get('dre_expiry'), '%Y-%m-%d').date()
                except ValueError as date_error:
                    logger.error(f"Invalid dre_expiry format: {loan_officer_data.get('dre_expiry')}")
                    return Response({
                        'error': 'Invalid date format',
                        'detail': 'dre_expiry must be in YYYY-MM-DD format'
                    }, status=status.HTTP_400_BAD_REQUEST)
            
            if is_update:
                # Update existing profile
                profile = user.loan_officer_profile
                profile.dre_number = loan_officer_data.get('dre_number', profile.dre_number)
                profile.dre_expiry = dre_expiry_date if loan_officer_data.get('dre_expiry') is not None else profile.dre_expiry
                profile.nmls_id = loan_officer_data.get('nmls_id', profile.nmls_id)
                profile.business_address = loan_officer_data.get('business_address', profile.business_address)
                profile.company_name = loan_officer_data.get('company_name', profile.company_name)
                if is_company_verified and profile.verification_status != 'approved':
                    profile.verification_status = 'approved'
                    profile.verified_at = timezone.now()
                profile.save()
                status_code = status.HTTP_200_OK
            else:
                # Create loan officer profile
                profile_kwargs = {
                    'user': user,
                    'dre_number': loan_officer_data.get('dre_number'),
                    'dre_expiry': dre_expiry_date,
                    'nmls_id': loan_officer_data.get('nmls_id'),
                    'business_address': loan_officer_data.get('business_address'),
                    'company_name': loan_officer_data.get('company_name'),
                }
                if is_company_verified:
                    profile_kwargs['verification_status'] = 'approved'
                    profile_kwargs['verified_at'] = timezone.now()
                profile = LoanOfficerProfile.objects.create(**profile_kwargs)
                status_code = status.HTTP_201_CREATED
            
            # Get updated user data
            user_data = get_user_data(user, include_loan_detail=False)
            
            return Response({
                'user': user_data
            }, status=status_code)
            
    except Exception as e:
        logger.error(f"Error creating/updating loan officer profile: {str(e)}", exc_info=True)
        return Response({
            'error': 'Error creating profile' if not is_update else 'Error updating profile',
            'detail': str(e)
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['GET'])
@permission_classes([AllowAny])
def get_loan_officer_profile(request):
    """
    Get loan officer profile from referral code
    """
    ref_code = request.GET.get('ref')
    
    if not ref_code:
        return Response({
            'error': 'Referral code required',
            'detail': 'The ref parameter is required'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        # Decrypt the referral code to get loan officer user ID
        loan_officer_user_id = LoanOfficerProfile.decrypt_code(ref_code)
        
        if not loan_officer_user_id:
            return Response({
                'error': 'Invalid referral code',
                'detail': 'The provided referral code is invalid'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Get the loan officer user and profile
        loan_officer_user = CustomUser.objects.select_related('loan_officer_profile').get(
            id=loan_officer_user_id,
            loan_officer_profile__isnull=False
        )
        
        loan_officer_profile = loan_officer_user.loan_officer_profile
        
        # Return loan officer profile data
        profile_data = {
            'loan_officer': {
                'first_name': loan_officer_user.first_name,
                'last_name': loan_officer_user.last_name,
                'email': loan_officer_user.email,
                'phone': loan_officer_user.phone,
                'full_name': loan_officer_user.full_name(),
            },
            'profile': {
                'dre_number': loan_officer_profile.dre_number,
                'dre_expiry': loan_officer_profile.dre_expiry.isoformat() if loan_officer_profile.dre_expiry else None,
                'nmls_id': loan_officer_profile.nmls_id,
                'business_address': loan_officer_profile.business_address,
                'company_name': loan_officer_profile.company_name,
            }
        }
        
        return Response(profile_data, status=status.HTTP_200_OK)
        
    except CustomUser.DoesNotExist:
        logger.error(f"Loan officer not found for referral code: {ref_code[:10]}...")
        return Response({
            'error': 'Invalid referral code',
            'detail': 'Referral code does not correspond to a valid loan officer'
        }, status=status.HTTP_404_NOT_FOUND)
        
    except Exception as e:
        logger.error(f"Error processing referral code: {str(e)}")
        return Response({
            'error': 'Error processing referral code',
            'detail': 'Unable to process the provided referral code'
        }, status=status.HTTP_400_BAD_REQUEST)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_menu_items_by_role(request):
    role_name = request.GET.get('role')
    
    if not role_name:
        return Response({'error': 'role parameter is required'}, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        role = Role.objects.get(name=role_name)
        menus = role.menus.all()
        serializer = MenuItemSerializer(menus, many=True)
        return Response(serializer.data)
    
    except Role.DoesNotExist:
        return Response({'error': 'Role not found'}, status=status.HTTP_404_NOT_FOUND)
    except Exception as e:
        return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_client_logo(request):
    user = request.user
    logo = request.data.get('url')
    if isinstance(logo, str) and not logo.strip():
        logo = None
    registration_type = request.data.get('registration_type') or request.data.get('registrationType')
    is_company_onboarding = registration_type == 'organization'
    company_name = (request.data.get('company_name') or request.data.get('companyName') or '').strip()
    if not logo and not company_name:
        return Response(
            {'error': 'Company details required', 'detail': 'Provide a logo or company name.'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if logo:
        user.company_logo = logo
    if not user.client_id:
        if user.roles.filter(name='loan_officer').exists():
            if not company_name:
                try:
                    company_name = user.loan_officer_profile.company_name
                except LoanOfficerProfile.DoesNotExist:
                    company_name = None
            if company_name:
                client_id = _generate_client_id(company_name)
                ClientAccount.objects.create(
                    client_id=client_id,
                    name=company_name,
                    logo_url=logo if logo else None,
                    is_active=True,
                    verification_status='pending' if is_company_onboarding else 'approved',
                    verified_at=None if is_company_onboarding else timezone.now()
                )
                user.client_id = client_id
                if is_company_onboarding:
                    client_admin_role = Role.objects.filter(name='client_admin').first()
                    if client_admin_role:
                        user.roles.add(client_admin_role)
            else:
                return Response(
                    {'error': 'Company name required', 'detail': 'Provide company_name to configure your client account.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        elif user.roles.filter(name='client_admin').exists():
            if not company_name:
                return Response(
                    {'error': 'Company name required', 'detail': 'Provide company_name to configure your client account.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            client_id = _generate_client_id(company_name)
            ClientAccount.objects.create(
                client_id=client_id,
                name=company_name,
                logo_url=logo if logo else None,
                is_active=True,
                verification_status='pending' if is_company_onboarding else 'approved',
                verified_at=None if is_company_onboarding else timezone.now()
            )
            user.client_id = client_id
    user.save()
    if user.client_id:
        client_account = ClientAccount.objects.filter(client_id=user.client_id).first()
        if client_account:
            if logo:
                client_account.logo_url = logo
            if company_name and client_account.name != company_name:
                client_account.name = company_name
            if logo or company_name:
                client_account.save()
    return Response({'message': 'Logo updated successfully'}, status=status.HTTP_200_OK)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def provide_user_data_cortus(request):
    user = request.user
    user_data = {
        'username': user.username,
        'email': user.email,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'role': [role.name for role in user.roles.all()],
        'company_logo': user.company_logo if user.company_logo else None
    }
    return Response({
        'user': user_data
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsAdminUser])
def update_loan_officer_verification(request, user_id):
    """
    Update the verification status of a loan officer.
    Only admin users can change verification status.
    
    Endpoint: POST /accounts/update-verification-status/{user_id}/
    
    Request body:
    {
        "verification_status": "approved|rejected|pending",
        "verification_note": "Optional notes for rejection or comments"
    }
    """
    try:
        user = CustomUser.objects.get(id=user_id)
        loan_officer_profile = user.loan_officer_profile
    except CustomUser.DoesNotExist:
        return Response(
            {'error': 'User not found'},
            status=status.HTTP_404_NOT_FOUND
        )
    except LoanOfficerProfile.DoesNotExist:
        return Response(
            {'error': 'User does not have a loan officer profile'},
            status=status.HTTP_404_NOT_FOUND
        )
    
    # Use serializer to validate the data
    serializer = LoanOfficerVerificationSerializer(
        loan_officer_profile,
        data=request.data,
        partial=True
    )
    
    if serializer.is_valid():
        # Update verified_at timestamp
        serializer.validated_data['verified_at'] = timezone.now()
        serializer.save()

        # Notify the loan officer about their verification status change
        create_and_send(
            user=user,
            message=f"Your verification status is now {loan_officer_profile.verification_status}",
            ntype='system',
        )

        return Response({
            'message': f'Loan officer verification status updated to {loan_officer_profile.verification_status}',
            'verification_status': loan_officer_profile.verification_status,
            'verified_at': loan_officer_profile.verified_at.isoformat() if loan_officer_profile.verified_at else None,
            'verification_note': loan_officer_profile.verification_note,
        }, status=status.HTTP_200_OK)

    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsAdminUser])
def get_all_loan_officers(request):
    """
    Get all loan officers with their verification status.
    Only admin users can access this endpoint.
    
    Query parameters:
    - verification_status: Filter by verification status (pending|approved|rejected)
    
    Endpoint: GET /accounts/loan-officers/
    """
    queryset = LoanOfficerProfile.objects.all().select_related('user')
    
    # Filter by verification status if provided
    verification_status = request.GET.get('verification_status')
    if verification_status:
        valid_statuses = [choice[0] for choice in LoanOfficerProfile.VERIFICATION_STATUS_CHOICES]
        if verification_status not in valid_statuses:
            return Response(
                {'error': f'Invalid verification_status. Must be one of: {", ".join(valid_statuses)}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        queryset = queryset.filter(verification_status=verification_status)
    
    from .serializers import LoanOfficerProfileSerializer
    serializer = LoanOfficerProfileSerializer(queryset, many=True)
    
    return Response({
        'count': queryset.count(),
        'loan_officers': serializer.data,
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_loan_officer_verification_status(request, user_id):
    """
    Get the verification status of a specific loan officer.
    Loan officers can view their own status, admins can view anyone's.
    
    Endpoint: GET /accounts/verification-status/{user_id}/
    """
    try:
        user = CustomUser.objects.get(id=user_id)
        loan_officer_profile = user.loan_officer_profile
    except CustomUser.DoesNotExist:
        return Response(
            {'error': 'User not found'},
            status=status.HTTP_404_NOT_FOUND
        )
    except LoanOfficerProfile.DoesNotExist:
        return Response(
            {'error': 'User does not have a loan officer profile'},
            status=status.HTTP_404_NOT_FOUND
        )
    
    # Check permissions: allow if user is viewing their own profile or is admin
    if request.user.id != user_id and not request.user.is_staff:
        return Response(
            {'error': 'You do not have permission to view this information'},
            status=status.HTTP_403_FORBIDDEN
        )
    
    return Response({
        'user_id': user.id,
        'username': user.username,
        'email': user.email,
        'name': user.full_name(),
        'verification_status': loan_officer_profile.verification_status,
        'verification_note': loan_officer_profile.verification_note,
        'verified_at': loan_officer_profile.verified_at.isoformat() if loan_officer_profile.verified_at else None,
    }, status=status.HTTP_200_OK)


def _normalize_roles_payload(role_payload):
    if role_payload is None:
        return []
    if isinstance(role_payload, str):
        return [role_payload]
    return list(role_payload)


def _generate_client_id(company_name):
    base = re.sub(r'[^a-z0-9]+', '', (company_name or '').lower())
    base = base[:6] if base else 'client'
    for _ in range(10):
        suffix = uuid.uuid4().hex[:6]
        candidate = f"{base}{suffix}"
        if not ClientAccount.objects.filter(client_id=candidate).exists():
            return candidate
    return uuid.uuid4().hex[:12]


def _get_client_scope(request):
    user = request.user
    user_roles = set(user.roles.values_list('name', flat=True))
    if 'client_admin' not in user_roles and 'dokrunch_admin' not in user_roles:
        return None, None, Response(
            {'error': 'Access denied', 'detail': 'Client admin role required'},
            status=status.HTTP_403_FORBIDDEN
        )

    requested_client_id = request.query_params.get('client_id') or request.data.get('client_id')
    if 'dokrunch_admin' in user_roles:
        client_id = requested_client_id or user.client_id
    else:
        if user.client_id:
            if requested_client_id and requested_client_id != user.client_id:
                return None, None, Response(
                    {'error': 'Client mismatch', 'detail': 'client_id does not match your account'},
                    status=status.HTTP_403_FORBIDDEN
                )
            client_id = user.client_id
        else:
            client_id = requested_client_id

    if not client_id:
        return None, None, Response(
            {'error': 'Client context missing', 'detail': 'client_id is required to manage users'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        client_account = ClientAccount.objects.get(client_id=client_id)
    except ClientAccount.DoesNotExist:
        return None, None, Response(
            {
                'error': 'Client not configured',
                'detail': 'Configure this client in Django admin to set the user limit.'
            },
            status=status.HTTP_400_BAD_REQUEST
        )

    if not client_account.is_active:
        return None, None, Response(
            {'error': 'Client inactive', 'detail': 'This client is currently inactive.'},
            status=status.HTTP_403_FORBIDDEN
        )

    if not user.client_id and 'client_admin' in user_roles and 'dokrunch_admin' not in user_roles:
        user.client_id = client_id
        user.save(update_fields=['client_id'])

    return client_id, client_account, None


def _get_client_loan_queryset(client_id):
    return LoanApplication.objects.filter(
        Q(user__client_id=client_id) |
        Q(user__referred_by__client_id=client_id) |
        Q(created_by__client_id=client_id)
    ).distinct()


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def client_metrics(request):
    client_id, client_account, error_response = _get_client_scope(request)
    if error_response:
        return error_response

    closed_statuses = ['completed', 'rejected', 'error']

    user_queryset = CustomUser.objects.filter(client_id=client_id)
    total_users = user_queryset.count()
    active_users = user_queryset.filter(is_active=True).count()

    loan_queryset = _get_client_loan_queryset(client_id)
    total_loans = loan_queryset.count()
    open_loans = loan_queryset.exclude(status__in=closed_statuses).count()
    closed_loans = loan_queryset.filter(status__in=closed_statuses).count()

    document_queryset = UploadedFile.objects.filter(
        Q(loan_application__in=loan_queryset) |
        Q(host__client_id=client_id)
    ).distinct()
    documents_processed = document_queryset.filter(status='completed').count()
    documents_total = document_queryset.count()

    credits_limit = None
    credits_spent = 0
    credits_remaining = None
    try:
        from pricing.usage import build_usage_payload, get_assignment_for_client_id

        assignment = get_assignment_for_client_id(client_id)
        usage_payload = build_usage_payload(assignment) if assignment else {}
        usage_metrics = usage_payload.get('metrics') or {}
        usage_context = usage_payload.get('usage_context') or {}
        credits_limit = (
            usage_metrics.get('documentCreditsLimit')
            or (usage_context.get('limits') or {}).get('max_loan_applications')
        )
        credits_spent = (
            usage_metrics.get('documentCreditsUsed')
            or usage_context.get('current_document_credits')
            or usage_context.get('current_loan_applications')
            or 0
        )
        if credits_limit is not None:
            credits_remaining = (
                usage_metrics.get('documentCreditsRemaining')
                if usage_metrics.get('documentCreditsRemaining') is not None
                else max(int(credits_limit) - int(credits_spent), 0)
            )
    except Exception:
        credits_limit = None
        credits_spent = 0
        credits_remaining = None

    return Response(
        {
            'seat_limit': client_account.user_limit,
            'total_users': total_users,
            'active_users': active_users,
            'inactive_users': total_users - active_users,
            'total_loans': total_loans,
            'open_loans': open_loans,
            'closed_loans': closed_loans,
            'documents_processed': documents_processed,
            'documents_total': documents_total,
            'credits_limit': credits_limit,
            'credits_spent': credits_spent,
            'credits_remaining': credits_remaining,
            'pending_credit_cost': 0,
        },
        status=status.HTTP_200_OK
    )


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_client_seat_limit(request):
    if not request.user.roles.filter(name='dokrunch_admin').exists():
        return Response(
            {'error': 'Access denied', 'detail': 'Super admin role required'},
            status=status.HTTP_403_FORBIDDEN
        )

    client_id = request.data.get('client_id') or request.query_params.get('client_id')
    if not client_id:
        return Response(
            {'error': 'Client context missing', 'detail': 'client_id is required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        client_account = ClientAccount.objects.get(client_id=client_id)
    except ClientAccount.DoesNotExist:
        return Response(
            {'error': 'Client not found', 'detail': 'No client account matches the provided client_id'},
            status=status.HTTP_404_NOT_FOUND
        )

    seat_limit = request.data.get('user_limit')
    if seat_limit is None:
        seat_limit = request.data.get('seat_limit')

    if seat_limit is None:
        return Response(
            {'error': 'Seat limit required', 'detail': 'user_limit (or seat_limit) is required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        seat_limit = int(seat_limit)
    except (TypeError, ValueError):
        return Response(
            {'error': 'Invalid seat limit', 'detail': 'user_limit must be an integer'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if seat_limit < 1:
        return Response(
            {'error': 'Invalid seat limit', 'detail': 'user_limit must be at least 1'},
            status=status.HTTP_400_BAD_REQUEST
        )

    current_count = get_seat_user_count(client_id)
    client_account.user_limit = seat_limit
    client_account.save(update_fields=['user_limit', 'updated_at'])


    create_and_send(
    user=request.user,
    message="Seat limit reached. Upgrade required.",
    ntype='system'
)

    return Response(
        {
            'client_id': client_id,
            'seat_limit': seat_limit,
            'total_count': current_count,
            'over_limit': current_count > seat_limit
        },
        status=status.HTTP_200_OK
    )


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def client_users(request):
    client_id, client_account, error_response = _get_client_scope(request)
    if error_response:
        return error_response

    assignable_roles = sorted(
        Role.objects.exclude(name='dokrunch_admin').values_list('name', flat=True)
    )

    if request.method == 'GET':
        query = (request.query_params.get('q') or '').strip()
        role_filter = request.query_params.get('role')
        status_filter = request.query_params.get('status')

        base_queryset = CustomUser.objects.filter(client_id=client_id).prefetch_related('roles')
        queryset = base_queryset

        if query:
            queryset = queryset.filter(
                Q(email__icontains=query) |
                Q(first_name__icontains=query) |
                Q(last_name__icontains=query) |
                Q(username__icontains=query)
            )

        if role_filter and role_filter != 'all':
            queryset = queryset.filter(roles__name=role_filter)

        if status_filter and status_filter != 'all':
            if status_filter == 'active':
                queryset = queryset.filter(is_active=True)
            elif status_filter == 'inactive':
                queryset = queryset.filter(is_active=False)

        queryset = queryset.distinct().order_by('first_name', 'last_name', 'email')
        serializer = ClientUserSerializer(queryset, many=True)
        total_count = base_queryset.count()
        active_count = base_queryset.filter(is_active=True).count()
        return Response(
            {
                'count': queryset.count(),
                'total_count': total_count,
                'active_count': active_count,
                'inactive_count': total_count - active_count,
                'seat_limit': client_account.user_limit,
                'users': serializer.data,
                'role_options': assignable_roles
            },
            status=status.HTTP_200_OK
        )

    email = (request.data.get('email') or '').strip().lower()
    if not email:
        return Response({'error': 'Email is required'}, status=status.HTTP_400_BAD_REQUEST)

    if CustomUser.objects.filter(email=email).exists():
        return Response({'error': 'A user with that email already exists.'}, status=status.HTTP_400_BAD_REQUEST)

    first_name = (request.data.get('first_name') or '').strip()
    last_name = (request.data.get('last_name') or '').strip()
    phone = (request.data.get('phone') or '').strip()
    password = request.data.get('password')
    is_active = request.data.get('is_active', True)

    if password is None or password == '':
        return Response({'error': 'Password is required'}, status=status.HTTP_400_BAD_REQUEST)

    if isinstance(is_active, str):
        is_active = is_active.lower() == 'true'

    role_payload = request.data.get('roles') or request.data.get('role')
    requested_roles = _normalize_roles_payload(role_payload)
    if not requested_roles:
        return Response({'error': 'At least one role is required'}, status=status.HTTP_400_BAD_REQUEST)

    unknown_roles = [role for role in requested_roles if role not in assignable_roles]
    if unknown_roles:
        return Response(
            {'error': 'Invalid roles', 'detail': f'Roles not allowed: {", ".join(unknown_roles)}'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if not first_name and not last_name:
        username_seed = email.split('@')[0] if email else 'user'
        username = generate_unique_username(username_seed, '')
    else:
        username = generate_unique_username(first_name, last_name)

    role_objects = Role.objects.filter(name__in=requested_roles)
    seat_required = any(role in SEAT_ROLE_NAMES for role in requested_roles)

    try:
        with transaction.atomic():
            locked_account = ClientAccount.objects.select_for_update().get(id=client_account.id)
            if seat_required:
                current_count = get_seat_user_count(client_id)
                if current_count >= locked_account.user_limit:
                    return Response(
                        build_seat_limit_payload(current_count, locked_account.user_limit),
                        status=status.HTTP_403_FORBIDDEN
                    )
            user = CustomUser.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                phone=phone,
                client_id=client_id,
                is_active=is_active
            )
            user.roles.set(role_objects)

            if 'loan_applicant' in requested_roles:
                create_loan_application(user)
    except Exception as e:
        logger.error(f"Error creating client user: {str(e)}", exc_info=True)
        return Response({'error': 'Failed to create user', 'detail': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    serializer = ClientUserSerializer(user)
    return Response({'user': serializer.data}, status=status.HTTP_201_CREATED)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def client_user_detail(request, user_id):
    client_id, client_account, error_response = _get_client_scope(request)
    if error_response:
        return error_response

    try:
        user = CustomUser.objects.prefetch_related('roles').get(id=user_id, client_id=client_id)
    except CustomUser.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    requested_roles = None
    if 'roles' in request.data or 'role' in request.data:
        role_payload = request.data.get('roles') or request.data.get('role')
        requested_roles = _normalize_roles_payload(role_payload)
        if not requested_roles:
            return Response({'error': 'At least one role is required'}, status=status.HTTP_400_BAD_REQUEST)

        assignable_roles = sorted(
            Role.objects.exclude(name='dokrunch_admin').values_list('name', flat=True)
        )
        unknown_roles = [role for role in requested_roles if role not in assignable_roles]
        if unknown_roles:
            return Response(
                {'error': 'Invalid roles', 'detail': f'Roles not allowed: {", ".join(unknown_roles)}'},
                status=status.HTTP_400_BAD_REQUEST
            )

    is_active = None
    if 'is_active' in request.data:
        is_active = request.data.get('is_active')
        if isinstance(is_active, str):
            is_active = is_active.lower() == 'true'

    if user.id == request.user.id:
        if is_active is False:
            return Response(
                {'error': 'Cannot deactivate your own account'},
                status=status.HTTP_400_BAD_REQUEST
            )
        if requested_roles and 'client_admin' not in requested_roles:
            return Response(
                {'error': 'Cannot remove your own client admin role'},
                status=status.HTTP_400_BAD_REQUEST
            )

    email = request.data.get('email')
    if email is not None:
        email = email.strip().lower()
        if not email:
            return Response({'error': 'Email cannot be empty'}, status=status.HTTP_400_BAD_REQUEST)
        if CustomUser.objects.filter(email=email).exclude(id=user.id).exists():
            return Response({'error': 'A user with that email already exists.'}, status=status.HTTP_400_BAD_REQUEST)
        user.email = email

    first_name = request.data.get('first_name')
    if first_name is not None:
        user.first_name = first_name.strip()

    last_name = request.data.get('last_name')
    if last_name is not None:
        user.last_name = last_name.strip()

    phone = request.data.get('phone')
    if phone is not None:
        user.phone = phone.strip()

    if is_active is not None:
        user.is_active = is_active

    if requested_roles is not None:
        role_objects = Role.objects.filter(name__in=requested_roles)
        user.roles.set(role_objects)
        if 'loan_applicant' in requested_roles and not hasattr(user, 'loan_application'):
            create_loan_application(user)

    password = request.data.get('password')
    if password:
        user.set_password(password)

    user.save()
    serializer = ClientUserSerializer(user)
    return Response({'user': serializer.data}, status=status.HTTP_200_OK)
