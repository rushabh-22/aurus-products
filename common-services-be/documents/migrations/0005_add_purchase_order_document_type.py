from django.db import migrations


def add_purchase_order_document_type(apps, schema_editor):
    DocumentCategory = apps.get_model("documents", "DocumentCategory")
    DocumentType = apps.get_model("documents", "DocumentType")

    procurement_category, _ = DocumentCategory.objects.get_or_create(
        name="Procurement",
        defaults={"icon": "shopping-cart"},
    )
    purchase_order, _ = DocumentType.objects.get_or_create(
        name="Purchase Order",
        defaults={"model": "prebuilt-document", "schema": None},
    )
    purchase_order.categories.add(procurement_category)


def remove_purchase_order_document_type(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    DocumentType.objects.filter(name="Purchase Order").delete()


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0004_document_batch_and_source_connections"),
    ]

    operations = [
        migrations.RunPython(add_purchase_order_document_type, remove_purchase_order_document_type),
    ]
