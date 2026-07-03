from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0005_merge_0004_add_mortgage_statement_type_0004_unsupported_document_ticket"),
    ]

    operations = [
        migrations.AddField(
            model_name="uploadedfile",
            name="file_size_bytes",
            field=models.BigIntegerField(default=0),
        ),
    ]
