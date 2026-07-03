def apply_document_result(uploaded_document, normalized_payload=None):
    product_record = uploaded_document.product_record
    if product_record is None or not hasattr(product_record, "loan_application"):
        return None

    loan_application = product_record.loan_application
    data = dict(loan_application.data or {})
    documents = data.setdefault("documents", {})
    documents[str(uploaded_document.id)] = {
        "name": uploaded_document.name,
        "status": uploaded_document.status,
        "doc_type": getattr(uploaded_document.document_type, "name", None),
        "result": normalized_payload or uploaded_document.extracted_payload or {},
    }
    loan_application.data = data
    loan_application.save(update_fields=["data", "updated_at"])

    metadata = dict(product_record.metadata or {})
    metadata["last_document_id"] = str(uploaded_document.id)
    product_record.metadata = metadata
    product_record.save(update_fields=["metadata", "updated_at"])
    return loan_application
