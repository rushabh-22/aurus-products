from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('loan_application', '0011_add_all_borrowers_data'),
    ]

    operations = [
        migrations.AddField(
            model_name='loanapplication',
            name='origination_date',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='loanapplication',
            name='expiration_date',
            field=models.DateField(blank=True, null=True),
        ),
    ]
