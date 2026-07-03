def apply_document_result(uploaded_document, normalized_payload=None):
    product_record = uploaded_document.product_record
    if product_record is None or not hasattr(product_record, "supply_workflow"):
        return None

    workflow = product_record.supply_workflow
    data = dict(workflow.data or {})
    extracted_documents = data.setdefault("documents", {})
    extracted_documents[str(uploaded_document.id)] = normalized_payload or uploaded_document.extracted_payload or {}
    workflow.data = data
    workflow.save(update_fields=["data", "updated_at"])
    return workflow
