from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any, Callable

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from accounts.models import Role
from products.models import Product, ProductRecord, UserProductRoleAssignment, WorkspaceProduct
from products.modules.nexus.models import (
    NexusBOLHeader,
    NexusBOLLine,
    NexusCurrency,
    NexusGRNHeader,
    NexusGRNLine,
    NexusInvoiceHeader,
    NexusInvoiceLine,
    NexusMatchingBundle,
    NexusMatchingLine,
    NexusMaterial,
    NexusPODHeader,
    NexusPODLine,
    NexusPOHeader,
    NexusPOLine,
    NexusPOLineSchedule,
    NexusRMAHeader,
    NexusRMALine,
    NexusSupplier,
    NexusUnitOfMeasure,
    NexusWorkflow,
)
from products.registry import ensure_default_products
from workspaces.models import Workspace, WorkspaceMembership


ZERO = Decimal("0")
ONE = Decimal("1")
HUNDRED = Decimal("100")
MATCHED = "MATCHED"
EXCEPTION = "EXCEPTION"
THREE_WAY = "3-Way"
FOUR_WAY = "4-Way"
DEFAULT_PASSWORD = "Demo12345!"


@dataclass(frozen=True)
class ScenarioConfig:
    key: str
    title: str
    po_number: str
    bol_number: str
    grn_number: str
    invoice_number: str
    rma_number: str | None
    qty_ordered: Decimal
    unit_price: Decimal
    qty_shipped: Decimal
    qty_received: Decimal
    qty_accepted: Decimal
    qty_rejected: Decimal
    qty_invoiced: Decimal
    qty_delivered: Decimal
    discrepancy_flag: bool
    return_qty: Decimal

    @property
    def total_value(self) -> Decimal:
        return (self.qty_ordered * self.unit_price).quantize(Decimal("0.01"))


SCENARIOS = {
    "mismatch_return": ScenarioConfig(
        key="mismatch_return",
        title="Nexus ORM Mismatch + Return Demo",
        po_number="PO-ABC-001",
        bol_number="BOL-ABC-001",
        grn_number="GRN-ABC-001",
        invoice_number="INV-ABC-001",
        rma_number="RMA-ABC-001",
        qty_ordered=Decimal("100.0000"),
        unit_price=Decimal("1000.0000"),
        qty_shipped=Decimal("100.0000"),
        qty_received=Decimal("95.0000"),
        qty_accepted=Decimal("90.0000"),
        qty_rejected=Decimal("5.0000"),
        qty_invoiced=Decimal("100.0000"),
        qty_delivered=Decimal("95.0000"),
        discrepancy_flag=True,
        return_qty=Decimal("5.0000"),
    ),
    "perfect_match": ScenarioConfig(
        key="perfect_match",
        title="Nexus ORM Perfect Match Demo",
        po_number="PO-ABC-002",
        bol_number="BOL-ABC-002",
        grn_number="GRN-ABC-002",
        invoice_number="INV-ABC-002",
        rma_number=None,
        qty_ordered=Decimal("100.0000"),
        unit_price=Decimal("1000.0000"),
        qty_shipped=Decimal("100.0000"),
        qty_received=Decimal("100.0000"),
        qty_accepted=Decimal("100.0000"),
        qty_rejected=Decimal("0.0000"),
        qty_invoiced=Decimal("100.0000"),
        qty_delivered=Decimal("100.0000"),
        discrepancy_flag=False,
        return_qty=Decimal("0.0000"),
    ),
}


@dataclass
class ScenarioArtifacts:
    workspace: Workspace
    user: Any
    product: Product
    product_record: ProductRecord
    workflow: NexusWorkflow
    supplier: NexusSupplier
    material: NexusMaterial
    po: NexusPOHeader
    po_line: NexusPOLine
    schedule: NexusPOLineSchedule
    bol: NexusBOLHeader
    bol_line: NexusBOLLine
    grn: NexusGRNHeader
    grn_line: NexusGRNLine
    invoice: NexusInvoiceHeader
    invoice_line: NexusInvoiceLine
    pod: NexusPODHeader
    pod_line: NexusPODLine
    rma: NexusRMAHeader | None
    rma_line: NexusRMALine | None
    scenario: ScenarioConfig


def _printer(out: Callable[[str], None] | None) -> Callable[[str], None]:
    return out if out is not None else print


def _quantize_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"))


def _as_decimal(value: Decimal | None) -> Decimal:
    return value if value is not None else ZERO


def ensure_demo_context(
    *,
    workspace_slug: str = "nexus-orm-demo",
    workspace_name: str = "Nexus ORM Demo Workspace",
    user_email: str = "nexus.orm.demo@demo.local",
) -> dict[str, Any]:
    """Create the minimum app context needed to attach Nexus records to a workspace."""
    ensure_default_products()

    User = get_user_model()
    user, _ = User.objects.get_or_create(
        email=user_email,
        defaults={
            "username": user_email,
            "first_name": "Nexus",
            "last_name": "ORM Demo",
            "is_staff": True,
        },
    )
    changed_fields = []
    if user.username != user_email:
        user.username = user_email
        changed_fields.append("username")
    if user.first_name != "Nexus":
        user.first_name = "Nexus"
        changed_fields.append("first_name")
    if user.last_name != "ORM Demo":
        user.last_name = "ORM Demo"
        changed_fields.append("last_name")
    if not user.is_staff:
        user.is_staff = True
        changed_fields.append("is_staff")
    if not user.check_password(DEFAULT_PASSWORD):
        user.set_password(DEFAULT_PASSWORD)
        changed_fields.append("password")
    if changed_fields:
        user.save()

    workspace, _ = Workspace.objects.update_or_create(
        slug=workspace_slug,
        defaults={
            "name": workspace_name,
            "status": "active",
            "metadata": {"source": "products.modules.nexus.orm_demo"},
            "created_by": user,
        },
    )
    WorkspaceMembership.objects.update_or_create(
        user=user,
        workspace=workspace,
        defaults={"membership_type": "owner", "is_active": True},
    )

    product = Product.objects.get(slug="nexus")
    WorkspaceProduct.objects.update_or_create(
        workspace=workspace,
        product=product,
        defaults={
            "is_enabled": True,
            "config": {"source": "products.modules.nexus.orm_demo"},
            "created_by": user,
        },
    )

    role, _ = Role.objects.get_or_create(
        product=product,
        name="nexus_admin",
        defaults={"code": "nexus-admin", "priority": 10, "is_seed": True},
    )
    UserProductRoleAssignment.objects.update_or_create(
        user=user,
        workspace=workspace,
        product=product,
        role=role,
        defaults={"is_active": True},
    )

    return {
        "workspace": workspace,
        "user": user,
        "product": product,
    }


def _ensure_master_data(*, workspace: Workspace) -> tuple[NexusUnitOfMeasure, NexusCurrency, NexusSupplier, NexusMaterial]:
    uom, _ = NexusUnitOfMeasure.objects.update_or_create(
        uom_code="EA",
        defaults={"description": "Each"},
    )
    currency, _ = NexusCurrency.objects.update_or_create(
        currency_code="USD",
        defaults={"currency_name": "US Dollar", "exchange_rate": Decimal("1.000000")},
    )
    supplier, _ = NexusSupplier.objects.update_or_create(
        workspace=workspace,
        supplier_code="SUP-ABC-001",
        defaults={
            "name": "ABC Electronics",
            "country": "US",
            "contact_email": "ops@abcelectronics.test",
            "payment_terms": "Net 30",
            "currency": currency,
            "status": "Active",
        },
    )
    material, _ = NexusMaterial.objects.update_or_create(
        workspace=workspace,
        material_code="MAT-LAPTOP-001",
        defaults={
            "description": "Laptop",
            "category": "Electronics",
            "uom": uom,
            "unit_price": Decimal("1000.0000"),
            "status": "Active",
        },
    )
    return uom, currency, supplier, material


def create_scenario(
    case_key: str = "mismatch_return",
    *,
    workspace_slug: str = "nexus-orm-demo",
    workspace_name: str = "Nexus ORM Demo Workspace",
    user_email: str = "nexus.orm.demo@demo.local",
) -> ScenarioArtifacts:
    """Insert a full deterministic scenario using only Django ORM."""
    scenario = SCENARIOS[case_key]
    context = ensure_demo_context(
        workspace_slug=workspace_slug,
        workspace_name=workspace_name,
        user_email=user_email,
    )
    workspace = context["workspace"]
    user = context["user"]
    product = context["product"]

    with transaction.atomic():
        product_record, _ = ProductRecord.objects.update_or_create(
            workspace=workspace,
            product=product,
            external_ref=scenario.po_number,
            defaults={
                "title": scenario.title,
                "status": "active",
                "metadata": {"scenario": scenario.key, "source": "nexus.orm_demo"},
                "created_by": user,
            },
        )
        workflow, _ = NexusWorkflow.objects.update_or_create(
            product_record=product_record,
            defaults={
                "workspace": workspace,
                "created_by": user,
                "title": scenario.title,
                "status": "active",
                "data": {
                    "scenario": scenario.key,
                    "supplier_name": "ABC Electronics",
                    "material_description": "Laptop",
                    "po_number": scenario.po_number,
                    "document_lifecycle": {
                        "bol": scenario.bol_number,
                        "grn": scenario.grn_number,
                        "invoice": scenario.invoice_number,
                        "rma": scenario.rma_number,
                    },
                },
            },
        )

        uom, currency, supplier, material = _ensure_master_data(workspace=workspace)

        po, _ = NexusPOHeader.objects.update_or_create(
            workspace=workspace,
            po_number=scenario.po_number,
            defaults={
                "workflow": workflow,
                "supplier": supplier,
                "quote": None,
                "issue_date": date(2026, 4, 2),
                "expected_delivery": date(2026, 4, 10),
                "currency": currency,
                "total_value": scenario.total_value,
                "incoterms": "DAP",
                "status": "Issued",
            },
        )
        po_line, _ = NexusPOLine.objects.update_or_create(
            po=po,
            line_number=1,
            defaults={
                "material": material,
                "quantity_ordered": scenario.qty_ordered,
                "uom": uom,
                "unit_price": scenario.unit_price,
                "line_value": scenario.total_value,
                "delivery_address": "ABC Main Warehouse, Austin, TX",
                "status": "Open",
            },
        )
        schedule, _ = NexusPOLineSchedule.objects.update_or_create(
            po_line=po_line,
            schedule_number=1,
            defaults={
                "scheduled_date": date(2026, 4, 10),
                "scheduled_qty": scenario.qty_ordered,
                "status": "Planned",
            },
        )

        bol, _ = NexusBOLHeader.objects.update_or_create(
            workspace=workspace,
            bol_number=scenario.bol_number,
            defaults={
                "po": po,
                "ship_date": date(2026, 4, 5),
                "carrier": "FreightX",
                "vessel_or_truck": "Truck-42",
                "origin_port": "San Jose",
                "dest_port": "Austin",
                "status": "Delivered",
            },
        )
        bol_line, _ = NexusBOLLine.objects.update_or_create(
            bol=bol,
            line_number=1,
            defaults={
                "po_line": po_line,
                "material": material,
                "quantity_shipped": scenario.qty_shipped,
                "uom": uom,
                "gross_weight": Decimal("250.0000"),
                "package_type": "Pallet",
                "container_number": f"CONT-{scenario.key.upper()}",
            },
        )

        grn, _ = NexusGRNHeader.objects.update_or_create(
            workspace=workspace,
            grn_number=scenario.grn_number,
            defaults={
                "po": po,
                "receipt_date": date(2026, 4, 8),
                "warehouse_location": "WH-01",
                "received_by": "Mia Receiver",
                "status": "Posted",
            },
        )
        grn_line, _ = NexusGRNLine.objects.update_or_create(
            grn=grn,
            line_number=1,
            defaults={
                "po_line": po_line,
                "material": material,
                "quantity_received": scenario.qty_received,
                "quantity_accepted": scenario.qty_accepted,
                "quantity_rejected": scenario.qty_rejected,
                "uom": uom,
                "batch_number": f"BATCH-{scenario.key.upper()}",
                "rejection_reason": "Transit damage" if scenario.qty_rejected > ZERO else "",
            },
        )

        invoice, _ = NexusInvoiceHeader.objects.update_or_create(
            workspace=workspace,
            invoice_number=scenario.invoice_number,
            defaults={
                "po": po,
                "supplier": supplier,
                "invoice_date": date(2026, 4, 9),
                "due_date": date(2026, 5, 9),
                "currency": currency,
                "total_amount": scenario.total_value,
                "tax_amount": ZERO,
                "payment_status": "Unpaid",
            },
        )
        invoice_line, _ = NexusInvoiceLine.objects.update_or_create(
            invoice=invoice,
            line_number=1,
            defaults={
                "po_line": po_line,
                "material": material,
                "quantity_invoiced": scenario.qty_invoiced,
                "uom": uom,
                "unit_price": scenario.unit_price,
                "line_amount": _quantize_money(scenario.qty_invoiced * scenario.unit_price),
            },
        )

        pod, _ = NexusPODHeader.objects.update_or_create(
            workspace=workspace,
            bol=bol,
            defaults={
                "grn": grn,
                "delivery_date": date(2026, 4, 8),
                "signed_by": "Noah Dock Lead",
                "delivery_status": "Exception" if scenario.discrepancy_flag else "Complete",
                "notes": "5 units marked damaged during delivery." if scenario.discrepancy_flag else "Delivered in full.",
            },
        )
        pod_line, _ = NexusPODLine.objects.update_or_create(
            pod=pod,
            line_number=1,
            defaults={
                "bol_line": bol_line,
                "material": material,
                "quantity_delivered": scenario.qty_delivered,
                "uom": uom,
                "condition": "Damaged" if scenario.discrepancy_flag else "Good",
                "discrepancy_flag": scenario.discrepancy_flag,
            },
        )

        rma = None
        rma_line = None
        if scenario.rma_number:
            rma, _ = NexusRMAHeader.objects.update_or_create(
                workspace=workspace,
                rma_number=scenario.rma_number,
                defaults={
                    "po": po,
                    "grn": grn,
                    "raised_date": date(2026, 4, 10),
                    "status": "Approved",
                    "approved_by": "Quinn QA Lead",
                },
            )
            rma_line, _ = NexusRMALine.objects.update_or_create(
                rma=rma,
                line_number=1,
                defaults={
                    "grn_line": grn_line,
                    "material": material,
                    "return_qty": scenario.return_qty,
                    "uom": uom,
                    "reason_code": "DEFECTIVE",
                    "disposition": "Return to supplier",
                },
            )

    return ScenarioArtifacts(
        workspace=workspace,
        user=user,
        product=product,
        product_record=product_record,
        workflow=workflow,
        supplier=supplier,
        material=material,
        po=po,
        po_line=po_line,
        schedule=schedule,
        bol=bol,
        bol_line=bol_line,
        grn=grn,
        grn_line=grn_line,
        invoice=invoice,
        invoice_line=invoice_line,
        pod=pod,
        pod_line=pod_line,
        rma=rma,
        rma_line=rma_line,
        scenario=scenario,
    )


def validate_relationships(
    artifacts: ScenarioArtifacts,
    *,
    include_matching: bool = False,
) -> list[dict[str, Any]]:
    """Check that every document is anchored to the same PO and line graph."""
    checks = [
        {
            "label": "PO -> Supplier",
            "ok": artifacts.po.supplier_id == artifacts.supplier.id,
            "details": f"{artifacts.po.po_number} -> {artifacts.po.supplier.name}",
        },
        {
            "label": "PO -> Workflow",
            "ok": artifacts.po.workflow_id == artifacts.workflow.id,
            "details": f"{artifacts.po.po_number} -> {artifacts.workflow.title}",
        },
        {
            "label": "PO_LINE -> PO",
            "ok": artifacts.po_line.po_id == artifacts.po.id,
            "details": f"line {artifacts.po_line.line_number} -> {artifacts.po.po_number}",
        },
        {
            "label": "PO_LINE_SCHEDULE -> PO_LINE",
            "ok": artifacts.schedule.po_line_id == artifacts.po_line.id,
            "details": f"schedule {artifacts.schedule.schedule_number} -> line {artifacts.po_line.line_number}",
        },
        {
            "label": "BOL_LINE -> PO_LINE",
            "ok": artifacts.bol_line.po_line_id == artifacts.po_line.id,
            "details": f"{artifacts.bol.bol_number} -> line {artifacts.po_line.line_number}",
        },
        {
            "label": "GRN_LINE -> PO_LINE",
            "ok": artifacts.grn_line.po_line_id == artifacts.po_line.id,
            "details": f"{artifacts.grn.grn_number} -> line {artifacts.po_line.line_number}",
        },
        {
            "label": "INVOICE_LINE -> PO_LINE",
            "ok": artifacts.invoice_line.po_line_id == artifacts.po_line.id,
            "details": f"{artifacts.invoice.invoice_number} -> line {artifacts.po_line.line_number}",
        },
        {
            "label": "POD_LINE -> BOL_LINE",
            "ok": artifacts.pod_line.bol_line_id == artifacts.bol_line.id,
            "details": f"POD line {artifacts.pod_line.line_number} -> BOL line {artifacts.bol_line.line_number}",
        },
        {
            "label": "POD_HEADER -> GRN_HEADER",
            "ok": artifacts.pod.grn_id == artifacts.grn.id,
            "details": f"{artifacts.pod} -> {artifacts.grn.grn_number}",
        },
        {
            "label": "RMA_LINE -> GRN_LINE",
            "ok": artifacts.rma_line is None or artifacts.rma_line.grn_line_id == artifacts.grn_line.id,
            "details": (
                f"{artifacts.rma.rma_number} -> line {artifacts.grn_line.line_number}"
                if artifacts.rma is not None and artifacts.rma_line is not None
                else "no return required"
            ),
        },
    ]
    if include_matching:
        matching_line = NexusMatchingLine.objects.filter(bundle__po=artifacts.po, po_line=artifacts.po_line).first()
        checks.append(
            {
                "label": "MATCHING_LINE -> all document lines",
                "ok": (
                    matching_line is not None
                    and matching_line.po_line_id == artifacts.po_line.id
                    and matching_line.invoice_line_id == artifacts.invoice_line.id
                    and matching_line.grn_line_id == artifacts.grn_line.id
                    and matching_line.pod_line_id == artifacts.pod_line.id
                ),
                "details": "matching line references PO, Invoice, GRN, and POD lines",
            }
        )
    return checks


def run_matching(po_id: Any) -> dict[str, Any]:
    """Compute 3-way and 4-way matching for a single PO and persist the result."""
    po = (
        NexusPOHeader.objects.select_related("workspace", "supplier", "workflow")
        .prefetch_related(
            "lines__invoice_lines",
            "lines__grn_lines__rma_lines",
            "lines__bol_lines__pod_lines",
        )
        .get(id=po_id)
    )
    po_line = po.lines.select_related("material").get(line_number=1)
    invoice_line = po_line.invoice_lines.select_related("invoice").get(line_number=1)
    grn_line = po_line.grn_lines.select_related("grn").get(line_number=1)
    bol_line = po_line.bol_lines.select_related("bol").get(line_number=1)
    pod_line = bol_line.pod_lines.select_related("pod").get(line_number=1)
    rma_line = grn_line.rma_lines.first()

    po_qty = _as_decimal(po_line.quantity_ordered)
    grn_qty = _as_decimal(grn_line.quantity_received)
    invoice_qty = _as_decimal(invoice_line.quantity_invoiced)
    pod_qty = _as_decimal(pod_line.quantity_delivered)
    unit_price = _as_decimal(po_line.unit_price)
    rma_qty = _as_decimal(rma_line.return_qty if rma_line else ZERO)

    variance_qty = abs(po_qty - grn_qty)
    variance_amount = _quantize_money(variance_qty * unit_price)

    three_way_issue = variance_qty > ZERO or invoice_qty != grn_qty
    three_way_status = EXCEPTION if three_way_issue else MATCHED

    pod_issue = pod_line.discrepancy_flag or pod_qty != grn_qty
    four_way_status = EXCEPTION if three_way_issue or pod_issue else MATCHED

    exception_codes = []
    if po_qty != grn_qty:
        exception_codes.append("PO_GT_RECEIVED" if po_qty > grn_qty else "PO_LT_RECEIVED")
    if invoice_qty != grn_qty:
        exception_codes.append("INVOICE_GT_RECEIVED" if invoice_qty > grn_qty else "INVOICE_LT_RECEIVED")
    if pod_issue:
        exception_codes.append("POD_DISCREPANCY")
    if rma_qty and rma_qty != _as_decimal(grn_line.quantity_rejected):
        exception_codes.append("RMA_REJECT_MISMATCH")
    exception_code = "+".join(exception_codes)

    bundle, _ = NexusMatchingBundle.objects.update_or_create(
        po=po,
        defaults={
            "workspace": po.workspace,
            "match_type": FOUR_WAY,
            "match_status": four_way_status,
            "last_updated": timezone.now(),
            "created_by": po.workflow.created_by.email if po.workflow and po.workflow.created_by else "system",
        },
    )
    matching_line, _ = NexusMatchingLine.objects.update_or_create(
        bundle=bundle,
        po_line=po_line,
        defaults={
            "invoice_line": invoice_line,
            "grn_line": grn_line,
            "pod_line": pod_line,
            "variance_qty": variance_qty,
            "variance_amount": variance_amount,
            "variance_flag": "Exception" if four_way_status == EXCEPTION else "Matched",
            "exception_code": exception_code,
            "resolution_status": "Open" if four_way_status == EXCEPTION else "Resolved",
        },
    )

    relationship_checks = validate_relationships(
        ScenarioArtifacts(
            workspace=po.workspace,
            user=po.workflow.created_by if po.workflow else None,
            product=po.workflow.product_record.product if po.workflow else None,
            product_record=po.workflow.product_record if po.workflow else None,
            workflow=po.workflow,
            supplier=po.supplier,
            material=po_line.material,
            po=po,
            po_line=po_line,
            schedule=po_line.schedules.get(schedule_number=1),
            bol=bol_line.bol,
            bol_line=bol_line,
            grn=grn_line.grn,
            grn_line=grn_line,
            invoice=invoice_line.invoice,
            invoice_line=invoice_line,
            pod=pod_line.pod,
            pod_line=pod_line,
            rma=rma_line.rma if rma_line else None,
            rma_line=rma_line,
            scenario=SCENARIOS["mismatch_return"] if po.po_number == "PO-ABC-001" else SCENARIOS["perfect_match"],
        ),
        include_matching=True,
    )

    return {
        "po_id": str(po.id),
        "po_number": po.po_number,
        "bundle_id": str(bundle.id),
        "matching_line_id": str(matching_line.id),
        "po_qty": po_qty,
        "grn_qty": grn_qty,
        "invoice_qty": invoice_qty,
        "pod_qty": pod_qty,
        "rma_qty": rma_qty,
        "variance_qty": variance_qty,
        "variance_amount": variance_amount,
        "three_way_status": three_way_status,
        "four_way_status": four_way_status,
        "discrepancy_flag": pod_line.discrepancy_flag,
        "invoice_gt_received": invoice_qty > grn_qty,
        "rejected_qty_handled": rma_qty == _as_decimal(grn_line.quantity_rejected),
        "line_mapping_valid": all(check["ok"] for check in relationship_checks),
        "exception_code": exception_code,
        "matching_line": matching_line,
    }


def _print_scenario_header(printer: Callable[[str], None], artifacts: ScenarioArtifacts) -> None:
    printer("")
    printer(f"=== {artifacts.scenario.title.upper()} ===")
    printer(f"Workspace: {artifacts.workspace.slug}")
    printer(f"Demo User: {artifacts.user.email}")
    printer(f"Supplier: {artifacts.supplier.name}")
    printer(f"Material: {artifacts.material.description}")


def _print_lifecycle(printer: Callable[[str], None], artifacts: ScenarioArtifacts) -> None:
    printer("")
    printer("=== DOCUMENT LIFECYCLE ===")
    printer(f"PO {artifacts.po.po_number}: ordered {artifacts.scenario.qty_ordered} units @ {artifacts.scenario.unit_price}")
    printer(f"BOL {artifacts.bol.bol_number}: shipped {artifacts.scenario.qty_shipped} units")
    printer(
        f"GRN {artifacts.grn.grn_number}: received {artifacts.scenario.qty_received}, "
        f"accepted {artifacts.scenario.qty_accepted}, rejected {artifacts.scenario.qty_rejected}"
    )
    printer(f"Invoice {artifacts.invoice.invoice_number}: billed {artifacts.scenario.qty_invoiced} units")
    printer(
        f"POD for {artifacts.bol.bol_number}: delivered {artifacts.scenario.qty_delivered}, "
        f"discrepancy_flag={artifacts.scenario.discrepancy_flag}"
    )
    if artifacts.rma is not None and artifacts.rma_line is not None:
        printer(f"RMA {artifacts.rma.rma_number}: returned {artifacts.rma_line.return_qty} defective units")


def _print_relationships(printer: Callable[[str], None], checks: list[dict[str, Any]]) -> None:
    printer("")
    printer("=== FK VALIDATION ===")
    for check in checks:
        status = "OK" if check["ok"] else "ERROR"
        printer(f"{status}: {check['label']} | {check['details']}")


def _print_matching(printer: Callable[[str], None], result: dict[str, Any]) -> None:
    printer("")
    printer("=== MATCHING RESULT ===")
    printer(f"PO Quantity: {result['po_qty']}")
    printer(f"GRN Quantity: {result['grn_qty']}")
    printer(f"Invoice Quantity: {result['invoice_qty']}")
    printer(f"POD Quantity: {result['pod_qty']}")
    printer(f"Variance Qty: {result['variance_qty']}")
    printer(f"Variance Amount: {result['variance_amount']}")
    printer(f"3-Way Status: {result['three_way_status']}")
    printer(f"4-Way Status: {result['four_way_status']}")
    printer(f"Discrepancy Flag: {result['discrepancy_flag']}")
    printer(f"Exception Code: {result['exception_code'] or 'NONE'}")


def _print_edge_checks(printer: Callable[[str], None], result: dict[str, Any]) -> None:
    printer("")
    printer("=== EDGE CHECKS ===")
    printer(f"Invoice > Received: {result['invoice_gt_received']}")
    printer(f"Rejected Qty Handled In RMA: {result['rejected_qty_handled']}")
    printer(f"Line-Level Mapping Correct: {result['line_mapping_valid']}")


def _print_verdict(
    printer: Callable[[str], None],
    checks: list[dict[str, Any]],
    result: dict[str, Any],
) -> None:
    schema_ok = all(check["ok"] for check in checks)
    matching_ok = (
        result["variance_qty"] == Decimal("5.0000")
        and result["three_way_status"] == EXCEPTION
        and result["four_way_status"] == EXCEPTION
        and result["discrepancy_flag"] is True
    ) if result["po_number"] == "PO-ABC-001" else (
        result["variance_qty"] == ZERO
        and result["three_way_status"] == MATCHED
        and result["four_way_status"] == MATCHED
        and result["discrepancy_flag"] is False
    )

    printer("")
    printer("=== VALIDATION SUMMARY ===")
    printer("FK relationships valid" if schema_ok else "FK relationships invalid")
    if result["po_number"] == "PO-ABC-001":
        printer("Mismatch detected correctly" if matching_ok else "Mismatch logic incorrect")
    else:
        printer("Perfect match detected correctly" if matching_ok else "Perfect match logic incorrect")
    printer("")
    printer("Final Verdict:")
    printer(f"Schema correct {'✅' if schema_ok else '❌'}")
    printer(f"Matching logic correct {'✅' if matching_ok else '❌'}")


def run_demo(
    *,
    include_perfect_match: bool = False,
    workspace_slug: str = "nexus-orm-demo",
    workspace_name: str = "Nexus ORM Demo Workspace",
    user_email: str = "nexus.orm.demo@demo.local",
    out: Callable[[str], None] | None = None,
) -> list[dict[str, Any]]:
    """Create one or two ORM scenarios, validate them, and print a demo-friendly report."""
    printer = _printer(out)
    case_keys = ["mismatch_return"]
    if include_perfect_match:
        case_keys.append("perfect_match")

    results = []
    for case_key in case_keys:
        artifacts = create_scenario(
            case_key,
            workspace_slug=workspace_slug,
            workspace_name=workspace_name,
            user_email=user_email,
        )
        checks = validate_relationships(artifacts)
        result = run_matching(artifacts.po.id)
        matching_checks = validate_relationships(artifacts, include_matching=True)

        _print_scenario_header(printer, artifacts)
        _print_lifecycle(printer, artifacts)
        _print_relationships(printer, checks)
        _print_matching(printer, result)
        _print_edge_checks(printer, result)
        _print_verdict(printer, matching_checks, result)

        results.append(
            {
                "scenario": case_key,
                "po_number": artifacts.po.po_number,
                "checks": matching_checks,
                "matching": result,
            }
        )
    return results
