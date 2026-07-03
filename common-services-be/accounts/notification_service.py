from .models import Notification, CustomUser, NotificationEvent, NotificationTemplate, Role
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from django.db import transaction
from django.utils import timezone
from core.models import UploadedFile


DEFAULT_EVENT_MESSAGES = {
    'loan_submitted': "Your loan application has been successfully received. We'll begin processing shortly.",
    'docs_completed': 'All required documents have been received and are under review.',
    'docs_missing': 'We need additional documents or corrections. Please review and upload the requested items.',
    'data_processed': 'Your documents have been processed and structured successfully.',
    'validation_passed': 'All submitted information is consistent and verified across documents.',
    'validation_failed': 'Discrepancies detected across documents. Review required.',
    'underwriting_started': 'Your application is now under underwriting review.',
    'conditional_approval': 'Your loan is conditionally approved. Please fulfill the listed conditions.',
    'conditions_cleared': 'All conditions have been satisfied. Your loan is moving to final approval.',
    'loan_approved': 'Congratulations! Your loan has been approved.',
    'closing_generated': 'Your closing disclosure is ready. Please review and acknowledge.',
    'loan_funded': 'Your loan has been successfully funded.',
    'audit_triggered': 'Loan file moved to audit for compliance verification.',
    'audit_failed': 'Post-funding discrepancies identified. Action required.',
}

ALLOWED_NOTIFICATION_TYPES = {'event', 'broadcast', 'manual'}
LEGACY_TYPE_MAP = {
    'system': 'manual',
    'targeted': 'manual',
}

CROSS_DOCUMENT_ERROR_TYPES = {
    'cross_document',
    'cross_document_validation',
    'discrepancy',
}

FAILED_UPLOAD_STATUSES = {'error', 'failed', 'timeout'}

EVENT_SOURCE_LABELS = {
    'loan_submitted': 'LOS / DoKrunch',
    'docs_completed': 'DoKrunch',
    'docs_missing': 'DoKrunch',
    'data_processed': 'DoKrunch',
    'validation_passed': 'DoKrunch',
    'validation_failed': 'DoKrunch',
    'underwriting_started': 'LOS',
    'conditional_approval': 'LOS',
    'conditions_cleared': 'DoKrunch',
    'loan_approved': 'LOS',
    'closing_generated': 'LOS',
    'loan_funded': 'LOS',
    'audit_triggered': 'DoKrunch',
    'audit_failed': 'DoKrunch',
}
EVENT_ROLE_TARGETS = {
    'data_processed': ('loan_officer', 'processor', 'loan_assistant', 'closer'),
    'validation_passed': ('underwriter',),
    'validation_failed': ('loan_officer', 'processor', 'loan_assistant', 'closer'),
    'audit_triggered': ('compliance_officer',),
    'audit_failed': ('loan_officer', 'processor', 'loan_assistant', 'closer', 'compliance_officer'),
}
APPLICANT_EVENT_CODES = {
    'loan_submitted',
    'docs_completed',
    'docs_missing',
    'underwriting_started',
    'conditional_approval',
    'conditions_cleared',
    'loan_approved',
    'closing_generated',
    'loan_funded',
}


def _safe_context_text(value):
    if value is None:
        return ''
    return str(value).strip()


def build_event_message(event_code, context=None, fallback=None):
    context = context or {}
    document_name = _safe_context_text(
        context.get('document_name') or context.get('doc_name') or context.get('file_name')
    )
    document_type = _safe_context_text(context.get('document_type'))
    loan_id = _safe_context_text(context.get('loan_id'))
    borrower_name = _safe_context_text(context.get('borrower_name'))
    reason = _safe_context_text(context.get('reason') or context.get('notes'))
    issue_count = context.get('issue_count')
    approved_count = context.get('approved_count')
    total_count = context.get('total_count')

    document_label = document_name or document_type or 'document'
    loan_label = f" for loan {loan_id}" if loan_id else ''
    borrower_label = f" for {borrower_name}" if borrower_name else ''

    if event_code == 'docs_missing':
        base = f"Action needed: {document_label}{loan_label}{borrower_label} requires updates or re-upload."
        if reason:
            return f"{base} Reason: {reason}"
        return base

    if event_code == 'docs_completed':
        if approved_count and total_count and approved_count == total_count and total_count > 1:
            return (
                f"All {total_count} required documents{loan_label}{borrower_label} have been approved "
                "and are ready for the next review step."
            )
        return f"{document_label}{loan_label}{borrower_label} has been approved and is ready for review."

    if event_code == 'data_processed':
        return f"{document_label}{loan_label}{borrower_label} has been processed and structured successfully."

    if event_code == 'validation_failed':
        if issue_count:
            return (
                f"Discrepancies were detected in {document_label}{loan_label}{borrower_label}. "
                f"{issue_count} issue(s) need review."
            )
        return f"Discrepancies were detected in {document_label}{loan_label}{borrower_label}. Review required."

    if event_code == 'validation_passed':
        return f"{document_label}{loan_label}{borrower_label} passed validation successfully."

    return fallback or DEFAULT_EVENT_MESSAGES.get(event_code, '')


def has_cross_document_discrepancy(validation_errors):
    if not validation_errors:
        return False

    for error in validation_errors:
        if isinstance(error, dict):
            error_type = str(error.get('type') or '').strip().lower()
            error_data = str(error.get('data') or '').strip().lower()
            if error_type in CROSS_DOCUMENT_ERROR_TYPES:
                return True
            if 'across documents' in error_data or 'cross document' in error_data:
                return True
            continue

        text = str(error).strip().lower()
        if 'across documents' in text or 'cross document' in text:
            return True

    return False


def finalize_upload_batch_notification(uploaded_file):
    if not uploaded_file:
        return

    batch_id = uploaded_file.upload_batch_id
    if batch_id:
        scope = UploadedFile.objects.filter(upload_batch_id=batch_id)
    else:
        scope = UploadedFile.objects.filter(id=uploaded_file.id)

    with transaction.atomic():
        locked_files = list(scope.select_for_update())
        if not locked_files:
            return

        if any(file_obj.batch_notified for file_obj in locked_files):
            return

        total_files = len(locked_files)
        batch_sizes = [file_obj.upload_batch_size for file_obj in locked_files if file_obj.upload_batch_size]
        expected_total_files = max([total_files, *batch_sizes]) if batch_sizes else total_files
        if total_files < expected_total_files:
            return

        successful_files = sum(1 for file_obj in locked_files if file_obj.status == 'completed')
        failed_files = sum(1 for file_obj in locked_files if file_obj.status in FAILED_UPLOAD_STATUSES)
        pending_files = expected_total_files - successful_files - failed_files

        if pending_files > 0:
            return

        recipient = uploaded_file.loan_application.user if uploaded_file.loan_application else uploaded_file.host
        if not recipient:
            return

        if failed_files == 0:
            summary_message = (
                f"Your upload is complete. All {successful_files} of {expected_total_files} files were processed successfully."
            )
        else:
            summary_message = (
                f"Your upload is complete. {successful_files} of {expected_total_files} files were processed successfully, "
                f"and {failed_files} failed. Please review failed files and re-upload if needed."
            )

        create_and_send(
            user=recipient,
            message=summary_message,
            sender=None,
            ntype='event',
            channel='system',
        )

        scope.update(batch_notified=True)


def _get_notification_client_id(user):
    if not user:
        return None
    if getattr(user, 'client_id', None):
        return user.client_id
    referred_by = getattr(user, 'referred_by', None)
    if referred_by and getattr(referred_by, 'client_id', None):
        return referred_by.client_id
    return None


def _build_sender_payload(sender=None, event=None):
    if sender:
        return {
            'id': sender.id,
            'name': sender.username,
        }

    source_name = 'System'
    if event and getattr(event, 'code', None):
        source_name = EVENT_SOURCE_LABELS.get(event.code, source_name)

    return {
        'id': None,
        'name': source_name,
    }


def _resolve_event_recipients(anchor_user, event_code):
    if not anchor_user:
        return []

    if event_code in APPLICANT_EVENT_CODES:
        return [anchor_user]

    role_targets = EVENT_ROLE_TARGETS.get(event_code)
    if not role_targets:
        return [anchor_user]

    client_id = _get_notification_client_id(anchor_user)
    if not client_id:
        return []

    # The referring loan officer (if any) — only THEY should receive
    # notifications scoped to their own applicant, not every LO in the org.
    referred_by = getattr(anchor_user, 'referred_by', None)

    # Split role targets: loan_officer is scoped to the referrer only;
    # all other roles are resolved org-wide as before.
    other_roles = [r for r in role_targets if r != 'loan_officer']

    recipients = []

    # Add the specific referring loan officer (if loan_officer is a target)
    if 'loan_officer' in role_targets and referred_by:
        recipients.append(referred_by)

    # Add same-org staff for the remaining role targets
    if other_roles:
        staff = list(
            CustomUser.objects.filter(
                client_id=client_id,
                roles__name__in=other_roles,
            ).distinct()
        )
        recipients.extend(staff)

    # Deduplicate while preserving order
    seen = set()
    unique = []
    for r in recipients:
        if r.id not in seen:
            seen.add(r.id)
            unique.append(r)
    return unique


def send_ws(user_id, payload):
    channel_layer = get_channel_layer()
    if channel_layer:
        async_to_sync(channel_layer.group_send)(
            f"user_{user_id}",
            {
                "type": "notification.message",
                "notification": payload,
            },
        )


def _normalize_notification_type(ntype):
    mapped_type = LEGACY_TYPE_MAP.get(ntype, ntype)
    if mapped_type in ALLOWED_NOTIFICATION_TYPES:
        return mapped_type
    return 'manual'


def _normalize_role_targets(role_targets):
    if not role_targets:
        return []
    if isinstance(role_targets, str):
        return [role_targets]
    return [role for role in role_targets if role]


def create_and_send(user, message, sender=None, ntype='manual', channel='system', **kwargs):
    role_target = kwargs.pop('role_target', None)
    role_targets = kwargs.pop('role_targets', None)
    event = kwargs.get('event')

    notif = Notification.objects.create(
        recipient=user,
        sender=sender,
        message=message,
        type=_normalize_notification_type(ntype),
        channel=channel,
        is_sent=True,
        sent_at=timezone.now(),
        **kwargs,
    )

    combined_targets = _normalize_role_targets(role_targets)
    if role_target:
        combined_targets.extend(_normalize_role_targets(role_target))
    if combined_targets:
        notif.role_targets.set(Role.objects.filter(name__in=combined_targets).distinct())

    payload = {
        'id': notif.id,
        'message': notif.message,
        'created_at': notif.created_at.isoformat(),
        'is_read': notif.is_read,
        'type': notif.type,
        'channel': notif.channel,
        'event': notif.event.code if notif.event_id else None,
        'client_id': notif.client_id,
        'role_targets': list(notif.role_targets.values_list('name', flat=True)),
        'sender': _build_sender_payload(sender=sender, event=event or notif.event),
        'recipient_id': notif.recipient_id,
    }

    if channel == 'system':
        send_ws(user.id, payload)

    return notif


def resolve_broadcast_recipients(sender, role_targets=None, client_id=None, user_ids=None):
    sender_roles = set(sender.roles.values_list('name', flat=True))
    normalized_role_targets = _normalize_role_targets(role_targets)
    requested_user_ids = set(user_ids or [])

    users = CustomUser.objects.none()

    if 'dokrunch_admin' in sender_roles:
        users = CustomUser.objects.all()
        if client_id:
            users = users.filter(client_id=client_id)
        resolved_client_id = client_id
    elif 'client_admin' in sender_roles:
        if not sender.client_id:
            raise PermissionError('Client admin user is missing client context.')
        if client_id and client_id != sender.client_id:
            raise PermissionError('Client admin can notify only users within the same client.')
        users = CustomUser.objects.filter(client_id=sender.client_id)

        # If also a loan officer, include referred applicants who may
        # not share the same client_id (linked via referred_by only).
        if 'loan_officer' in sender_roles:
            referred_applicants = CustomUser.objects.filter(
                referred_by=sender,
                roles__name='loan_applicant',
            )
            users = (users | referred_applicants)

        resolved_client_id = sender.client_id
    elif 'loan_officer' in sender_roles:
        if client_id and sender.client_id and client_id != sender.client_id:
            raise PermissionError('Loan officer can notify only users within their own client context.')

        resolved_client_id = sender.client_id or client_id
        if not resolved_client_id:
            raise PermissionError(
                'Loan officer broadcast requires a client context. '
                'Your account is missing a client_id.'
            )

        applicant_users = CustomUser.objects.filter(
            referred_by=sender,
            roles__name='loan_applicant',
        )
        staff_users = CustomUser.objects.filter(
            client_id=resolved_client_id,
        ).exclude(roles__name='loan_applicant')

        users = (applicant_users | staff_users).distinct()
    else:
        raise PermissionError('Not allowed')

    if normalized_role_targets:
        users = users.filter(roles__name__in=normalized_role_targets)

    if requested_user_ids:
        users = users.filter(id__in=requested_user_ids)

    users = users.distinct()

    if requested_user_ids:
        resolved_ids = set(users.values_list('id', flat=True))
        invalid_ids = sorted(requested_user_ids - resolved_ids)
        if invalid_ids:
            raise PermissionError('Some selected recipients are outside your allowed notification scope.')

    return users, resolved_client_id, normalized_role_targets


def resolve_direct_recipients(sender):
    sender_roles = set(sender.roles.values_list('name', flat=True))
    if 'dokrunch_admin' in sender_roles:
        return CustomUser.objects.none(), None

    sender_client_id = _get_notification_client_id(sender)
    if not sender_client_id:
        return CustomUser.objects.none(), None

    if 'loan_applicant' in sender_roles:
        referred_by = getattr(sender, 'referred_by', None)
        if referred_by:
            return CustomUser.objects.filter(id=referred_by.id), sender_client_id
        return CustomUser.objects.none(), sender_client_id

    if 'client_admin' in sender_roles:
        same_client = CustomUser.objects.filter(client_id=sender_client_id).exclude(id=sender.id)
        platform_admins = CustomUser.objects.filter(roles__name='dokrunch_admin')
        recipients = (same_client | platform_admins)

        # If also a loan officer, include referred applicants who may
        # not share the same client_id (they are linked via referred_by).
        if 'loan_officer' in sender_roles:
            referred_applicants = CustomUser.objects.filter(
                referred_by=sender,
                roles__name='loan_applicant',
            )
            recipients = recipients | referred_applicants

        return recipients.exclude(id=sender.id).distinct(), sender_client_id

    if 'loan_officer' in sender_roles:
        applicant_recipients = CustomUser.objects.filter(
            referred_by=sender,
            roles__name='loan_applicant',
        )
        peer_recipients = CustomUser.objects.filter(
            client_id=sender_client_id,
        ).exclude(
            roles__name='loan_applicant',
        )
        recipients = (applicant_recipients | peer_recipients).exclude(id=sender.id).distinct()
        return recipients, sender_client_id

    return CustomUser.objects.none(), sender_client_id


def resolve_direct_recipient(sender, recipient_id):
    sender_roles = set(sender.roles.values_list('name', flat=True))
    if 'dokrunch_admin' in sender_roles:
        raise PermissionError('Super admin direct messaging is disabled. Use broadcast instead.')

    allowed_recipients, sender_client_id = resolve_direct_recipients(sender)
    if not sender_client_id:
        raise PermissionError('Direct notifications are allowed only within the same client admin scope.')

    recipient = allowed_recipients.filter(id=recipient_id).prefetch_related('roles').first()
    if not recipient:
        raise PermissionError('Recipient is outside your allowed direct notification scope.')

    return recipient, sender_client_id


def send_broadcast(sender, message, role=None, client_id=None, user_ids=None):
    users, resolved_client_id, role_targets = resolve_broadcast_recipients(
        sender=sender,
        role_targets=role,
        client_id=client_id,
        user_ids=user_ids,
    )

    sent_count = 0
    for user in users:
        create_and_send(
            user=user,
            message=message,
            sender=sender,
            ntype='broadcast',
            client_id=resolved_client_id,
            role_targets=role_targets,
        )
        sent_count += 1

    return sent_count


def send_direct(sender, recipient, message, client_id=None):
    return create_and_send(
        user=recipient,
        message=message,
        sender=sender,
        ntype='manual',
        client_id=client_id,
        role_targets=list(recipient.roles.values_list('name', flat=True)),
    )


def trigger_event(event_code, user, context=None, exact_recipient=False):
    context = context or {}

    try:
        event = NotificationEvent.objects.get(code=event_code)
    except NotificationEvent.DoesNotExist:
        return False

    recipients = [user] if exact_recipient else _resolve_event_recipients(user, event_code)
    if not recipients:
        return False

    templates = NotificationTemplate.objects.filter(event=event, is_active=True)

    if not templates.exists():
        default_message = build_event_message(event_code, context=context, fallback=DEFAULT_EVENT_MESSAGES.get(event_code))
        if not default_message:
            return False
        for recipient in recipients:
            create_and_send(
                user=recipient,
                message=default_message,
                sender=None,
                ntype='event',
                channel='system',
                event=event,
            )
        return True

    for template in templates:
        message = template.body
        for key, value in context.items():
            message = message.replace(f"{{{{{key}}}}}", str(value))
        if message == template.body:
            message = build_event_message(event_code, context=context, fallback=template.body)

        for recipient in recipients:
            create_and_send(
                user=recipient,
                message=message,
                sender=None,
                ntype='event',
                channel=template.channel,
                event=event,
                client_id=_get_notification_client_id(recipient),
                role_targets=list(recipient.roles.values_list('name', flat=True)),
            )
    return True
