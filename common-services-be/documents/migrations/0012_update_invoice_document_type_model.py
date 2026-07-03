from django.db import migrations


def update_invoice_document_type_model(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    invoice_document_type, _ = DocumentType.objects.get_or_create(
        name="Invoice",
        defaults={"model": "invoice-nexus"},
    )
    if invoice_document_type.model != "invoice-nexus":
        invoice_document_type.model = "invoice-nexus"
        invoice_document_type.save(update_fields=["model"])


def restore_invoice_document_type_model(apps, schema_editor):
    DocumentType = apps.get_model("documents", "DocumentType")
    invoice_document_type, _ = DocumentType.objects.get_or_create(
        name="Invoice",
        defaults={"model": "prebuilt-invoice"},
    )
    if invoice_document_type.model != "prebuilt-invoice":
        invoice_document_type.model = "prebuilt-invoice"
        invoice_document_type.save(update_fields=["model"])


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0011_add_bill_of_lading_document_type"),
    ]

    operations = [
        migrations.RunPython(update_invoice_document_type_model, restore_invoice_document_type_model),
    ]
