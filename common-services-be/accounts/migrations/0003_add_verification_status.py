# Generated migration for adding verification_status field to LoanOfficerProfile

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0002_create_default_roles'),
    ]

    operations = [
        migrations.AddField(
            model_name='loanofficerprofile',
            name='verification_status',
            field=models.CharField(
                choices=[('pending', 'Pending'), ('approved', 'Approved'), ('rejected', 'Rejected')],
                default='pending',
                max_length=20
            ),
        ),
        migrations.AddField(
            model_name='loanofficerprofile',
            name='verification_note',
            field=models.TextField(
                blank=True,
                null=True,
                help_text='Admin notes for rejection reason or additional comments'
            ),
        ),
        migrations.AddField(
            model_name='loanofficerprofile',
            name='verified_at',
            field=models.DateTimeField(
                blank=True,
                null=True,
                help_text='Timestamp when verification status was last updated'
            ),
        ),
    ]
