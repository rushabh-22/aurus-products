from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0005_merge_0004_add_mortgage_statement_type_0004_unsupported_document_ticket'),
    ]

    operations = [
        migrations.AddField(
            model_name='uploadedfile',
            name='upload_batch_id',
            field=models.CharField(blank=True, db_index=True, max_length=64, null=True),
        ),
        migrations.AddField(
            model_name='uploadedfile',
            name='batch_notified',
            field=models.BooleanField(default=False),
        ),
    ]
