from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0005_add_purchase_order_document_type"),
    ]

    operations = [
        migrations.AddField(
            model_name="processingtask",
            name="raw_result_data",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="uploadeddocument",
            name="raw_extracted_payload",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
