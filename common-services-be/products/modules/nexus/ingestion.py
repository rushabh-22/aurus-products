from products.models import ProductRecord

from .models import NexusWorkflow


def ensure_ingestion_record(*, workspace, product, user, title="", external_ref=""):
    resolved_title = str(title or "").strip() or "Nexus Document Intake"
    product_record = ProductRecord.objects.create(
        workspace=workspace,
        product=product,
        external_ref=external_ref or "",
        title=resolved_title,
        created_by=user,
    )
    NexusWorkflow.objects.create(
        workspace=workspace,
        product_record=product_record,
        created_by=user,
        title=resolved_title,
        status="new",
        data={},
    )
    return product_record
