import uuid

from django.conf import settings
from django.db import models

from products.models import ProductRecord
from workspaces.models import Workspace


class NexusTimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class NexusWorkflow(models.Model):
    STATUS_CHOICES = [
        ("new", "New"),
        ("active", "Active"),
        ("completed", "Completed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_workflows",
    )
    product_record = models.OneToOneField(
        ProductRecord,
        on_delete=models.CASCADE,
        related_name="nexus_workflow",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_nexus_workflows",
    )
    title = models.CharField(max_length=255)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="new")
    data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return self.title


class NexusPurchaseOrder(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_purchase_orders",
    )
    workflow = models.ForeignKey(
        NexusWorkflow,
        on_delete=models.CASCADE,
        related_name="purchase_orders",
    )
    product_record = models.ForeignKey(
        ProductRecord,
        on_delete=models.CASCADE,
        related_name="nexus_purchase_orders",
    )
    uploaded_document = models.OneToOneField(
        "documents.UploadedDocument",
        on_delete=models.CASCADE,
        related_name="nexus_purchase_order",
    )
    normalized_payload = models.JSONField(default=dict, blank=True)
    po_number = models.CharField(max_length=120, blank=True, db_index=True)
    po_title = models.CharField(max_length=255, blank=True)
    quote_ref = models.CharField(max_length=255, blank=True)
    date_issued = models.DateField(null=True, blank=True)
    company_name = models.CharField(max_length=255, blank=True)
    company_address = models.TextField(blank=True)
    company_phone = models.CharField(max_length=80, blank=True)
    company_website = models.CharField(max_length=255, blank=True)
    company_ein = models.CharField(max_length=32, blank=True)
    vendor_name = models.CharField(max_length=255, blank=True, db_index=True)
    vendor_id = models.CharField(max_length=120, blank=True)
    vendor_address = models.TextField(blank=True)
    vendor_phone = models.CharField(max_length=80, blank=True)
    vendor_email = models.CharField(max_length=255, blank=True)
    ship_to_name = models.CharField(max_length=255, blank=True)
    ship_to_address = models.TextField(blank=True)
    ship_to_attention = models.CharField(max_length=255, blank=True)
    bill_to_name = models.CharField(max_length=255, blank=True)
    bill_to_department = models.CharField(max_length=255, blank=True)
    bill_to_address = models.TextField(blank=True)
    buyer_name = models.CharField(max_length=255, blank=True)
    requisitioner_name = models.CharField(max_length=255, blank=True)
    payment_terms = models.TextField(blank=True)
    incoterms = models.CharField(max_length=120, blank=True)
    required_delivery_date = models.DateField(null=True, blank=True)
    currency = models.CharField(max_length=12, blank=True)
    subtotal = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    freight_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    tax_rate = models.DecimalField(max_digits=8, decimal_places=4, null=True, blank=True)
    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    total_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    total_currency = models.CharField(max_length=12, blank=True)
    special_instructions = models.TextField(blank=True)
    authorized_by = models.CharField(max_length=255, blank=True)
    authorization_date = models.DateField(null=True, blank=True)
    authorized_by_title = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["workspace", "po_number"], name="nexus_po_ws_num_idx"),
            models.Index(fields=["product_record", "updated_at"], name="nexus_po_record_upd_idx"),
        ]

    def __str__(self):
        return self.po_number or self.uploaded_document.name


class NexusPurchaseOrderLineItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    purchase_order = models.ForeignKey(
        NexusPurchaseOrder,
        on_delete=models.CASCADE,
        related_name="line_items",
    )
    position = models.PositiveIntegerField(default=0)
    line_number = models.IntegerField(null=True, blank=True)
    part_number = models.CharField(max_length=120, blank=True)
    description = models.TextField(blank=True)
    quantity = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    uom = models.CharField(max_length=32, blank=True)
    unit_price = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    extended_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["position", "line_number", "created_at"]

    def __str__(self):
        if self.line_number is not None:
            return f"{self.purchase_order.po_number or self.purchase_order_id} line {self.line_number}"
        return f"{self.purchase_order.po_number or self.purchase_order_id} item {self.position}"


class NexusUnitOfMeasure(NexusTimestampedModel):
    uom_code = models.CharField(primary_key=True, max_length=20)
    description = models.CharField(max_length=100)

    class Meta:
        db_table = "nexus_unit_of_measure"
        ordering = ["uom_code"]

    def __str__(self):
        return self.uom_code


class NexusCurrency(NexusTimestampedModel):
    currency_code = models.CharField(primary_key=True, max_length=10)
    currency_name = models.CharField(max_length=100)
    exchange_rate = models.DecimalField(max_digits=18, decimal_places=6, null=True, blank=True)

    class Meta:
        db_table = "nexus_currency"
        ordering = ["currency_code"]

    def __str__(self):
        return self.currency_code


class NexusSupplier(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_suppliers",
    )
    supplier_code = models.CharField(max_length=50, db_index=True)
    name = models.CharField(max_length=255)
    country = models.CharField(max_length=100, blank=True)
    contact_email = models.EmailField(blank=True)
    payment_terms = models.CharField(max_length=100, blank=True)
    currency = models.ForeignKey(
        NexusCurrency,
        on_delete=models.PROTECT,
        related_name="suppliers",
        db_column="currency_code",
        to_field="currency_code",
        null=True,
        blank=True,
    )
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_supplier"
        ordering = ["name", "supplier_code"]
        constraints = [
            models.UniqueConstraint(fields=["workspace", "supplier_code"], name="nexus_supplier_ws_code_uniq"),
        ]
        indexes = [
            models.Index(fields=["workspace", "name"], name="nexus_supplier_ws_name_idx"),
        ]

    def __str__(self):
        return self.name or self.supplier_code


class NexusMaterial(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_materials",
    )
    material_code = models.CharField(max_length=50, db_index=True)
    description = models.CharField(max_length=500)
    category = models.CharField(max_length=100, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="materials",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    unit_price = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_material"
        ordering = ["material_code"]
        constraints = [
            models.UniqueConstraint(fields=["workspace", "material_code"], name="nexus_material_ws_code_uniq"),
        ]
        indexes = [
            models.Index(fields=["workspace", "category"], name="nexus_material_ws_cat_idx"),
        ]

    def __str__(self):
        return self.material_code


class NexusQuotationHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_quotation_headers",
    )
    supplier = models.ForeignKey(
        NexusSupplier,
        on_delete=models.PROTECT,
        related_name="quotation_headers",
    )
    quote_number = models.CharField(max_length=100, db_index=True)
    issue_date = models.DateField(null=True, blank=True)
    valid_until = models.DateField(null=True, blank=True)
    currency = models.ForeignKey(
        NexusCurrency,
        on_delete=models.PROTECT,
        related_name="quotation_headers",
        db_column="currency_code",
        to_field="currency_code",
        null=True,
        blank=True,
    )
    total_value = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_quotation_header"
        ordering = ["-issue_date", "quote_number"]
        indexes = [
            models.Index(fields=["workspace", "quote_number"], name="nexus_quote_ws_num_idx"),
        ]

    def __str__(self):
        return self.quote_number


class NexusQuotationLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quote = models.ForeignKey(
        NexusQuotationHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="quotation_lines",
    )
    line_number = models.IntegerField()
    quantity = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="quotation_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    unit_price = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    line_value = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        db_table = "nexus_quotation_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["quote", "line_number"], name="nexus_quote_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.quote.quote_number} line {self.line_number}"


class NexusPOHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_po_headers",
    )
    workflow = models.ForeignKey(
        NexusWorkflow,
        on_delete=models.SET_NULL,
        related_name="po_headers",
        null=True,
        blank=True,
    )
    supplier = models.ForeignKey(
        NexusSupplier,
        on_delete=models.PROTECT,
        related_name="po_headers",
    )
    quote = models.ForeignKey(
        NexusQuotationHeader,
        on_delete=models.SET_NULL,
        related_name="po_headers",
        null=True,
        blank=True,
    )
    po_number = models.CharField(max_length=100, db_index=True)
    issue_date = models.DateField(null=True, blank=True)
    expected_delivery = models.DateField(null=True, blank=True)
    currency = models.ForeignKey(
        NexusCurrency,
        on_delete=models.PROTECT,
        related_name="po_headers",
        db_column="currency_code",
        to_field="currency_code",
        null=True,
        blank=True,
    )
    total_value = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    incoterms = models.CharField(max_length=20, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_po_header"
        ordering = ["-issue_date", "po_number"]
        indexes = [
            models.Index(fields=["workspace", "po_number"], name="nexus_po_header_ws_num_idx"),
        ]

    def __str__(self):
        return self.po_number


class NexusPOLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    po = models.ForeignKey(
        NexusPOHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="po_lines",
    )
    line_number = models.IntegerField()
    quantity_ordered = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="po_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    unit_price = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    line_value = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    delivery_address = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_po_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["po", "line_number"], name="nexus_po_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.po.po_number} line {self.line_number}"


class NexusPOLineSchedule(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    po_line = models.ForeignKey(
        NexusPOLine,
        on_delete=models.CASCADE,
        related_name="schedules",
    )
    schedule_number = models.IntegerField()
    scheduled_date = models.DateField(null=True, blank=True)
    scheduled_qty = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_po_line_schedule"
        ordering = ["schedule_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["po_line", "schedule_number"], name="nexus_po_sched_num_uniq"),
        ]

    def __str__(self):
        return f"{self.po_line} schedule {self.schedule_number}"


class NexusInvoiceHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_invoice_headers",
    )
    po = models.ForeignKey(
        NexusPOHeader,
        on_delete=models.CASCADE,
        related_name="invoice_headers",
    )
    supplier = models.ForeignKey(
        NexusSupplier,
        on_delete=models.PROTECT,
        related_name="invoice_headers",
    )
    invoice_number = models.CharField(max_length=100, db_index=True)
    invoice_date = models.DateField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    currency = models.ForeignKey(
        NexusCurrency,
        on_delete=models.PROTECT,
        related_name="invoice_headers",
        db_column="currency_code",
        to_field="currency_code",
        null=True,
        blank=True,
    )
    total_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    tax_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    payment_status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_invoice_header"
        ordering = ["-invoice_date", "invoice_number"]
        indexes = [
            models.Index(fields=["workspace", "invoice_number"], name="nexus_inv_ws_num_idx"),
        ]

    def __str__(self):
        return self.invoice_number


class NexusInvoiceLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice = models.ForeignKey(
        NexusInvoiceHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    po_line = models.ForeignKey(
        NexusPOLine,
        on_delete=models.CASCADE,
        related_name="invoice_lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="invoice_lines",
    )
    line_number = models.IntegerField()
    quantity_invoiced = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="invoice_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    unit_price = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    line_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)

    class Meta:
        db_table = "nexus_invoice_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["invoice", "line_number"], name="nexus_inv_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.invoice.invoice_number} line {self.line_number}"


class NexusGRNHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_grn_headers",
    )
    po = models.ForeignKey(
        NexusPOHeader,
        on_delete=models.CASCADE,
        related_name="grn_headers",
    )
    grn_number = models.CharField(max_length=100, db_index=True)
    receipt_date = models.DateField(null=True, blank=True)
    warehouse_location = models.CharField(max_length=255, blank=True)
    received_by = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_grn_header"
        ordering = ["-receipt_date", "grn_number"]
        indexes = [
            models.Index(fields=["workspace", "grn_number"], name="nexus_grn_ws_num_idx"),
        ]

    def __str__(self):
        return self.grn_number


class NexusGRNLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    grn = models.ForeignKey(
        NexusGRNHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    po_line = models.ForeignKey(
        NexusPOLine,
        on_delete=models.CASCADE,
        related_name="grn_lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="grn_lines",
    )
    line_number = models.IntegerField()
    quantity_received = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    quantity_accepted = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    quantity_rejected = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="grn_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    batch_number = models.CharField(max_length=100, blank=True)
    rejection_reason = models.TextField(blank=True)

    class Meta:
        db_table = "nexus_grn_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["grn", "line_number"], name="nexus_grn_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.grn.grn_number} line {self.line_number}"


class NexusBOLHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_bol_headers",
    )
    po = models.ForeignKey(
        NexusPOHeader,
        on_delete=models.CASCADE,
        related_name="bol_headers",
    )
    bol_number = models.CharField(max_length=100, db_index=True)
    ship_date = models.DateField(null=True, blank=True)
    carrier = models.CharField(max_length=255, blank=True)
    vessel_or_truck = models.CharField(max_length=255, blank=True)
    origin_port = models.CharField(max_length=100, blank=True)
    dest_port = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_bol_header"
        ordering = ["-ship_date", "bol_number"]
        indexes = [
            models.Index(fields=["workspace", "bol_number"], name="nexus_bol_ws_num_idx"),
        ]

    def __str__(self):
        return self.bol_number


class NexusBOLLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bol = models.ForeignKey(
        NexusBOLHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    po_line = models.ForeignKey(
        NexusPOLine,
        on_delete=models.CASCADE,
        related_name="bol_lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="bol_lines",
    )
    line_number = models.IntegerField()
    quantity_shipped = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="bol_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    gross_weight = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    package_type = models.CharField(max_length=100, blank=True)
    container_number = models.CharField(max_length=100, blank=True)

    class Meta:
        db_table = "nexus_bol_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["bol", "line_number"], name="nexus_bol_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.bol.bol_number} line {self.line_number}"


class NexusPODHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_pod_headers",
    )
    bol = models.OneToOneField(
        NexusBOLHeader,
        on_delete=models.CASCADE,
        related_name="pod_header",
    )
    grn = models.OneToOneField(
        NexusGRNHeader,
        on_delete=models.CASCADE,
        related_name="pod_header",
    )
    delivery_date = models.DateField(null=True, blank=True)
    signed_by = models.CharField(max_length=255, blank=True)
    delivery_status = models.CharField(max_length=20, blank=True, db_index=True)
    notes = models.TextField(blank=True)

    class Meta:
        db_table = "nexus_pod_header"
        ordering = ["-delivery_date", "created_at"]

    def __str__(self):
        return f"POD for {self.bol.bol_number}"


class NexusPODLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pod = models.ForeignKey(
        NexusPODHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    bol_line = models.ForeignKey(
        NexusBOLLine,
        on_delete=models.CASCADE,
        related_name="pod_lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="pod_lines",
    )
    line_number = models.IntegerField()
    quantity_delivered = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="pod_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    condition = models.CharField(max_length=50, blank=True)
    discrepancy_flag = models.BooleanField(default=False)

    class Meta:
        db_table = "nexus_pod_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["pod", "line_number"], name="nexus_pod_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.pod} line {self.line_number}"


class NexusRMAHeader(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_rma_headers",
    )
    po = models.ForeignKey(
        NexusPOHeader,
        on_delete=models.CASCADE,
        related_name="rma_headers",
    )
    grn = models.ForeignKey(
        NexusGRNHeader,
        on_delete=models.CASCADE,
        related_name="rma_headers",
    )
    rma_number = models.CharField(max_length=100, db_index=True)
    raised_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, blank=True, db_index=True)
    approved_by = models.CharField(max_length=100, blank=True)

    class Meta:
        db_table = "nexus_rma_header"
        ordering = ["-raised_date", "rma_number"]
        indexes = [
            models.Index(fields=["workspace", "rma_number"], name="nexus_rma_ws_num_idx"),
        ]

    def __str__(self):
        return self.rma_number


class NexusRMALine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    rma = models.ForeignKey(
        NexusRMAHeader,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    grn_line = models.ForeignKey(
        NexusGRNLine,
        on_delete=models.CASCADE,
        related_name="rma_lines",
    )
    material = models.ForeignKey(
        NexusMaterial,
        on_delete=models.PROTECT,
        related_name="rma_lines",
    )
    line_number = models.IntegerField()
    return_qty = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    uom = models.ForeignKey(
        NexusUnitOfMeasure,
        on_delete=models.PROTECT,
        related_name="rma_lines",
        db_column="uom_code",
        to_field="uom_code",
        null=True,
        blank=True,
    )
    reason_code = models.CharField(max_length=50, blank=True)
    disposition = models.CharField(max_length=50, blank=True)

    class Meta:
        db_table = "nexus_rma_line"
        ordering = ["line_number", "created_at"]
        constraints = [
            models.UniqueConstraint(fields=["rma", "line_number"], name="nexus_rma_line_num_uniq"),
        ]

    def __str__(self):
        return f"{self.rma.rma_number} line {self.line_number}"


class NexusMatchingBundle(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_matching_bundles",
    )
    po = models.OneToOneField(
        NexusPOHeader,
        on_delete=models.CASCADE,
        related_name="matching_bundle",
    )
    match_type = models.CharField(max_length=10, blank=True)
    match_status = models.CharField(max_length=20, blank=True, db_index=True)
    last_updated = models.DateTimeField(null=True, blank=True)
    created_by = models.CharField(max_length=100, blank=True)

    class Meta:
        db_table = "nexus_matching_bundle"
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.po.po_number} bundle"


class NexusMatchingLine(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bundle = models.ForeignKey(
        NexusMatchingBundle,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    po_line = models.ForeignKey(
        NexusPOLine,
        on_delete=models.CASCADE,
        related_name="matching_lines",
    )
    invoice_line = models.ForeignKey(
        NexusInvoiceLine,
        on_delete=models.CASCADE,
        related_name="matching_lines",
        null=True,
        blank=True,
    )
    grn_line = models.ForeignKey(
        NexusGRNLine,
        on_delete=models.CASCADE,
        related_name="matching_lines",
        null=True,
        blank=True,
    )
    pod_line = models.ForeignKey(
        NexusPODLine,
        on_delete=models.CASCADE,
        related_name="matching_lines",
        null=True,
        blank=True,
    )
    variance_qty = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    variance_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    variance_flag = models.CharField(max_length=20, blank=True)
    exception_code = models.CharField(max_length=50, blank=True)
    resolution_status = models.CharField(max_length=20, blank=True, db_index=True)

    class Meta:
        db_table = "nexus_matching_line"
        ordering = ["po_line__line_number", "created_at"]

    def __str__(self):
        return f"{self.bundle} / line {self.po_line.line_number}"


class NexusSupplierScorecard(NexusTimestampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name="nexus_supplier_scorecards",
    )
    supplier = models.ForeignKey(
        NexusSupplier,
        on_delete=models.CASCADE,
        related_name="scorecards",
    )
    period = models.CharField(max_length=20)
    on_time_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    quality_score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    lead_time_avg = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    variance_violations = models.IntegerField(default=0)
    total_pos = models.IntegerField(default=0)
    fill_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)

    class Meta:
        db_table = "nexus_supplier_scorecard"
        ordering = ["-period", "supplier__name"]
        constraints = [
            models.UniqueConstraint(fields=["workspace", "supplier", "period"], name="nexus_scorecard_period_uniq"),
        ]

    def __str__(self):
        return f"{self.supplier} / {self.period}"
