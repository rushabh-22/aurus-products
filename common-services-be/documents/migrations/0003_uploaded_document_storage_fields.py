from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0002_processing_task_orchestration"),
    ]

    operations = [
        migrations.AddField(
            model_name="uploadeddocument",
            name="source_file_url",
            field=models.URLField(blank=True, default=""),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="uploadeddocument",
            name="storage_key",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="uploadeddocument",
            name="storage_metadata",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="uploadeddocument",
            name="storage_provider",
            field=models.CharField(default="passthrough", max_length=30),
        ),
    ]
