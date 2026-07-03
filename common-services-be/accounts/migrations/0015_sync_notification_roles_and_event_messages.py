from django.db import migrations, models


EVENT_MESSAGES = [
    ('loan_submitted', "Your loan application has been successfully received. We'll begin processing shortly."),
    ('docs_completed', 'All required documents have been received and are under review.'),
    ('docs_missing', 'We need additional documents or corrections. Please review and upload the requested items.'),
    ('data_processed', 'Your documents have been processed and structured successfully.'),
    ('validation_passed', 'All submitted information is consistent and verified across documents.'),
    ('validation_failed', 'Discrepancies detected across documents. Review required.'),
    ('underwriting_started', 'Your application is now under underwriting review.'),
    ('conditional_approval', 'Your loan is conditionally approved. Please fulfill the listed conditions.'),
    ('conditions_cleared', 'All conditions have been satisfied. Your loan is moving to final approval.'),
    ('loan_approved', 'Congratulations! Your loan has been approved.'),
    ('closing_generated', 'Your closing disclosure is ready. Please review and acknowledge.'),
    ('loan_funded', 'Your loan has been successfully funded.'),
    ('audit_triggered', 'Loan file moved to audit for compliance verification.'),
    ('audit_failed', 'Post-funding discrepancies identified. Action required.'),
]


def seed_event_templates(apps, schema_editor):
    NotificationEvent = apps.get_model('accounts', 'NotificationEvent')
    NotificationTemplate = apps.get_model('accounts', 'NotificationTemplate')

    for code, message in EVENT_MESSAGES:
        event, _ = NotificationEvent.objects.get_or_create(
            code=code,
            defaults={'description': message},
        )

        if event.description != message:
            event.description = message
            event.save(update_fields=['description'])

        NotificationTemplate.objects.update_or_create(
            event=event,
            channel='system',
            defaults={
                'body': message,
                'subject': None,
                'is_active': True,
            },
        )


def noop_reverse(apps, schema_editor):
    return


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0014_notificationevent_notification_channel_and_more'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='notification',
            name='role_target',
        ),
        migrations.AddField(
            model_name='notification',
            name='role_targets',
            field=models.ManyToManyField(blank=True, related_name='notifications', to='accounts.role'),
        ),
        migrations.AlterField(
            model_name='notificationevent',
            name='code',
            field=models.CharField(
                choices=EVENT_MESSAGES,
                max_length=100,
                unique=True,
            ),
        ),
        migrations.RunPython(seed_event_templates, reverse_code=noop_reverse),
    ]
