from django.db.models.signals import m2m_changed, post_delete, post_save
from django.dispatch import receiver

from accounts.models import ClientAccount, CustomUser, LoanOfficerProfile
from pricing.billing import sync_assignment_subscription_billing
from pricing.models import ClientPlanAssignment
from pricing.usage import sync_usage_for_client_id


def _sync_client_assignment(client_account):
    if client_account is None:
        return

    assignment = (
        ClientPlanAssignment.objects.select_related("client_account", "plan", "subscription")
        .filter(client_account=client_account)
        .first()
    )
    if assignment is not None:
        sync_assignment_subscription_billing(assignment)


@receiver(post_save, sender=ClientAccount)
def sync_subscription_on_client_account_save(sender, instance, **kwargs):
    _sync_client_assignment(instance)
    sync_usage_for_client_id(getattr(instance, "client_id", None))


@receiver(post_save, sender=LoanOfficerProfile)
def sync_subscription_on_profile_save(sender, instance, **kwargs):
    client_id = getattr(instance.user, "client_id", None)
    if not client_id:
        return

    client_account = ClientAccount.objects.filter(client_id=client_id).first()
    _sync_client_assignment(client_account)
    sync_usage_for_client_id(client_id)


def _sync_usage_for_user(user):
    client_id = getattr(user, "client_id", None)
    if client_id:
        sync_usage_for_client_id(client_id)


@receiver(post_save, sender=CustomUser)
def sync_subscription_usage_on_user_save(sender, instance, **kwargs):
    _sync_usage_for_user(instance)


@receiver(post_delete, sender=CustomUser)
def sync_subscription_usage_on_user_delete(sender, instance, **kwargs):
    _sync_usage_for_user(instance)


@receiver(m2m_changed, sender=CustomUser.roles.through)
def sync_subscription_usage_on_role_change(sender, instance, action, **kwargs):
    if action in {"post_add", "post_remove", "post_clear"}:
        _sync_usage_for_user(instance)
