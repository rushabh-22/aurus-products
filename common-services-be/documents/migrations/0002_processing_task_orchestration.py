from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("documents", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="processingtask",
            name="idempotency_key",
            field=models.CharField(blank=True, db_index=True, max_length=100),
        ),
        migrations.AddField(
            model_name="processingtask",
            name="request_payload",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="processingtask",
            name="callback_token",
            field=models.CharField(blank=True, db_index=True, max_length=100),
        ),
        migrations.AddField(
            model_name="processingtask",
            name="remote_status",
            field=models.CharField(blank=True, max_length=50),
        ),
        migrations.AddField(
            model_name="processingtask",
            name="completed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
