from django.db import migrations


def update_purchase_order_model_id(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").update(model="purchase-order")


def revert_purchase_order_model_id(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").update(model="purchase-order-extraction")


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0007_update_purchase_order_model"),
    ]

    operations = [
        migrations.RunPython(update_purchase_order_model_id, revert_purchase_order_model_id),
    ]
