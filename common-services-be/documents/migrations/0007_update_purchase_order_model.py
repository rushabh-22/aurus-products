from django.db import migrations


def update_purchase_order_model(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").update(model="purchase-order-extraction")


def revert_purchase_order_model(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").update(model="prebuilt-document")


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0006_processing_task_raw_result_data_and_more"),
    ]

    operations = [
        migrations.RunPython(update_purchase_order_model, revert_purchase_order_model),
    ]
