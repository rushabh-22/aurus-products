import uuid

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0009_add_purchase_order_schema"),
        ("nexus_product", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="NexusPurchaseOrder",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("normalized_payload", models.JSONField(blank=True, default=dict)),
                ("po_number", models.CharField(blank=True, db_index=True, max_length=120)),
                ("po_title", models.CharField(blank=True, max_length=255)),
                ("quote_ref", models.CharField(blank=True, max_length=255)),
                ("date_issued", models.DateField(blank=True, null=True)),
                ("company_name", models.CharField(blank=True, max_length=255)),
                ("company_address", models.TextField(blank=True)),
                ("company_phone", models.CharField(blank=True, max_length=80)),
                ("company_website", models.CharField(blank=True, max_length=255)),
                ("company_ein", models.CharField(blank=True, max_length=32)),
                ("vendor_name", models.CharField(blank=True, db_index=True, max_length=255)),
                ("vendor_id", models.CharField(blank=True, max_length=120)),
                ("vendor_address", models.TextField(blank=True)),
                ("vendor_phone", models.CharField(blank=True, max_length=80)),
                ("vendor_email", models.CharField(blank=True, max_length=255)),
                ("ship_to_name", models.CharField(blank=True, max_length=255)),
                ("ship_to_address", models.TextField(blank=True)),
                ("ship_to_attention", models.CharField(blank=True, max_length=255)),
                ("bill_to_name", models.CharField(blank=True, max_length=255)),
                ("bill_to_department", models.CharField(blank=True, max_length=255)),
                ("bill_to_address", models.TextField(blank=True)),
                ("buyer_name", models.CharField(blank=True, max_length=255)),
                ("requisitioner_name", models.CharField(blank=True, max_length=255)),
                ("payment_terms", models.TextField(blank=True)),
                ("incoterms", models.CharField(blank=True, max_length=120)),
                ("required_delivery_date", models.DateField(blank=True, null=True)),
                ("currency", models.CharField(blank=True, max_length=12)),
                ("subtotal", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("freight_amount", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("tax_rate", models.DecimalField(blank=True, decimal_places=4, max_digits=8, null=True)),
                ("tax_amount", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("total_amount", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("total_currency", models.CharField(blank=True, max_length=12)),
                ("special_instructions", models.TextField(blank=True)),
                ("authorized_by", models.CharField(blank=True, max_length=255)),
                ("authorization_date", models.DateField(blank=True, null=True)),
                ("authorized_by_title", models.CharField(blank=True, max_length=255)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "product_record",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="nexus_purchase_orders",
                        to="products.productrecord",
                    ),
                ),
                (
                    "uploaded_document",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="nexus_purchase_order",
                        to="documents.uploadeddocument",
                    ),
                ),
                (
                    "workflow",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="purchase_orders",
                        to="nexus_product.nexusworkflow",
                    ),
                ),
                (
                    "workspace",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="nexus_purchase_orders",
                        to="workspaces.workspace",
                    ),
                ),
            ],
            options={
                "ordering": ["-updated_at"],
                "indexes": [
                    models.Index(fields=["workspace", "po_number"], name="nexus_po_ws_num_idx"),
                    models.Index(fields=["product_record", "updated_at"], name="nexus_po_record_upd_idx"),
                ],
            },
        ),
        migrations.CreateModel(
            name="NexusPurchaseOrderLineItem",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("position", models.PositiveIntegerField(default=0)),
                ("line_number", models.IntegerField(blank=True, null=True)),
                ("part_number", models.CharField(blank=True, max_length=120)),
                ("description", models.TextField(blank=True)),
                ("quantity", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("uom", models.CharField(blank=True, max_length=32)),
                ("unit_price", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("extended_amount", models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "purchase_order",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="line_items",
                        to="nexus_product.nexuspurchaseorder",
                    ),
                ),
            ],
            options={"ordering": ["position", "line_number", "created_at"]},
        ),
    ]
