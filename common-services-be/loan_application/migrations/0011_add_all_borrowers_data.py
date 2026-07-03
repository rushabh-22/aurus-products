from django.db import migrations, models
import loan_application.model_helpers


class Migration(migrations.Migration):

    dependencies = [
        ('loan_application', '0010_add_created_by_fk_safe'),
    ]

    operations = [
        migrations.AddField(
            model_name='loanappformdata',
            name='all_borrowers_data',
            field=models.JSONField(
                blank=True,
                null=True,
                default=loan_application.model_helpers.get_default_all_borrowers_data,
                help_text='All borrowers data (per borrower, per page)'
            ),
        ),
    ]
