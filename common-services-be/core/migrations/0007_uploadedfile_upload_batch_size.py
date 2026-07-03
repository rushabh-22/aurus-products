from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0006_uploadedfile_upload_batch_id_and_batch_notified'),
    ]

    operations = [
        migrations.AddField(
            model_name='uploadedfile',
            name='upload_batch_size',
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
    ]
