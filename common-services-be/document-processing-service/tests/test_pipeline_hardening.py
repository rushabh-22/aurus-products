import asyncio
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import BackgroundTasks

from app.api.endpoints import documents as document_endpoints
from app.models.schemas import DocumentProcessRequest, ProcessingStatus
from app.core.config import settings
from app.models.document_models import resolve_document_type_by_name
from app.services.document_extraction_azure import AzureDocumentIntelligenceClient
from app.services import document_processor as document_processor_module
from app.services.document_classifier import DocumentClassifier
from app.services.document_processor import DocumentProcessor
from app.services.result_validator import normalize_result_for_schema, validate_results


class AzureDocumentIntelligenceClientTests(unittest.TestCase):
    @patch("app.services.document_extraction_azure.extract_key_value_pairs", return_value={"ok": True})
    @patch("app.services.document_extraction_azure.httpx.Client")
    def test_prebuilt_document_uses_downloaded_bytes(self, http_client_cls, _extract_key_value_pairs):
        http_client = MagicMock()
        http_client.__enter__.return_value = http_client
        http_client.__exit__.return_value = None
        response = MagicMock()
        response.content = b"%PDF-1.4"
        response.raise_for_status.return_value = None
        http_client.get.return_value = response
        http_client_cls.return_value = http_client

        client = AzureDocumentIntelligenceClient()
        client.endpoint = "https://example.cognitiveservices.azure.com"
        client.key = "test-key"
        client.client = MagicMock()
        client.client_old = MagicMock()
        client.admin_client = MagicMock()

        result_payload = MagicMock()
        result_payload.key_value_pairs = []

        with patch.object(client, "_poll_with_custom_intervals", return_value=result_payload):
            result = client.analyze_document("http://frontend:3000/api/uploads/test-id", "prebuilt-document")

        http_client.get.assert_called_once_with("http://frontend:3000/api/uploads/test-id")
        client.client_old.begin_analyze_document.assert_called_once_with("prebuilt-document", b"%PDF-1.4")
        self.assertEqual(result, {"ok": True})

    @patch("app.services.document_extraction_azure.extract_field_values", return_value={"InvoiceId": "INV-001"})
    @patch("app.services.document_extraction_azure.AnalyzeDocumentRequest")
    @patch("app.services.document_extraction_azure.httpx.Client")
    def test_custom_model_uses_bytes_source_request(
        self,
        http_client_cls,
        analyze_request_cls,
        _extract_field_values,
    ):
        http_client = MagicMock()
        http_client.__enter__.return_value = http_client
        http_client.__exit__.return_value = None
        response = MagicMock()
        response.content = b"invoice-image"
        response.raise_for_status.return_value = None
        http_client.get.return_value = response
        http_client_cls.return_value = http_client

        client = AzureDocumentIntelligenceClient()
        client.endpoint = "https://example.cognitiveservices.azure.com"
        client.key = "test-key"
        client.client = MagicMock()
        client.client_old = MagicMock()
        client.admin_client = MagicMock()

        request_payload = MagicMock()
        analyze_request_cls.return_value = request_payload

        result_document = {"fields": {"InvoiceId": {"valueString": "INV-001"}}}
        result_payload = MagicMock()
        result_payload.documents = [result_document]

        with patch.object(client, "_poll_with_custom_intervals", return_value=result_payload):
            result = client.analyze_document("http://frontend:3000/api/uploads/test-id", "custom-model")

        analyze_request_cls.assert_called_once_with(bytes_source=b"invoice-image")
        client.client.begin_analyze_document.assert_called_once_with("custom-model", request_payload)
        self.assertEqual(result, {"InvoiceId": "INV-001"})


class DocumentProcessorCallbackTests(unittest.TestCase):
    def test_resolve_callback_url_rewrites_localhost_inside_docker(self):
        processor = DocumentProcessor()
        original_backend_url = settings.DOKRUNCH_BACKEND_URL
        settings.DOKRUNCH_BACKEND_URL = "http://localhost:8000"
        try:
            document_processor_module._backend_service_is_resolvable.cache_clear()
            with patch("app.services.document_processor.socket.gethostbyname", return_value="172.18.0.10"):
                callback_url = processor._resolve_callback_url(
                    {"callback_url": "http://localhost:8000/api/documents/tasks/test-id/callback/"}
                )
        finally:
            document_processor_module._backend_service_is_resolvable.cache_clear()
            settings.DOKRUNCH_BACKEND_URL = original_backend_url

        self.assertEqual(callback_url, "http://backend:8000/api/documents/tasks/test-id/callback/")

    def test_resolve_generated_callback_url_uses_backend_service_name(self):
        processor = DocumentProcessor()
        original_backend_url = settings.DOKRUNCH_BACKEND_URL
        settings.DOKRUNCH_BACKEND_URL = "http://localhost:8000"
        try:
            document_processor_module._backend_service_is_resolvable.cache_clear()
            with patch("app.services.document_processor.socket.gethostbyname", return_value="172.18.0.10"):
                callback_url = processor._resolve_callback_url({"platform_task_id": "task-123"})
        finally:
            document_processor_module._backend_service_is_resolvable.cache_clear()
            settings.DOKRUNCH_BACKEND_URL = original_backend_url

        self.assertEqual(callback_url, "http://backend:8000/api/documents/tasks/task-123/callback/")


class DocumentProcessEndpointTests(unittest.TestCase):
    def test_async_process_reuses_platform_task_id_without_local_task_table(self):
        request = DocumentProcessRequest(
            file_url="http://frontend:3000/api/uploads/test-id",
            async_processing=True,
            options={"platform_task_id": "task-123"},
            document_type="Purchase Order",
            model_id="purchase-order",
        )
        background_tasks = BackgroundTasks()

        response = asyncio.run(document_endpoints.process_document(request, background_tasks))

        self.assertEqual(response.task_id, "task-123")
        self.assertEqual(response.status, ProcessingStatus.PENDING)
        self.assertEqual(len(background_tasks.tasks), 1)

    def test_sync_process_returns_processor_payload_without_local_task_table(self):
        request = DocumentProcessRequest(
            file_url="http://frontend:3000/api/uploads/test-id",
            async_processing=False,
            options={"platform_task_id": "task-456"},
            document_type="Purchase Order",
            model_id="purchase-order",
        )
        expected_payload = {
            "task_id": "task-456",
            "status": ProcessingStatus.COMPLETED,
            "doc_type": "Purchase Order",
            "model_id": "purchase-order",
            "extracted_data": {"po_number": "PO-001"},
            "validated_data": {"po_number": "PO-001"},
            "raw_result_data": {"analyzeResult": {"modelId": "purchase-order"}},
            "validated_status": "approved",
            "validation_errors": [],
            "processing_time": 1.25,
        }

        with patch.object(
            document_endpoints.processor,
            "process_document_background",
            new=AsyncMock(return_value=expected_payload),
        ) as process_mock:
            response = asyncio.run(document_endpoints.process_document(request, BackgroundTasks()))

        self.assertEqual(response.task_id, "task-456")
        self.assertEqual(response.status, ProcessingStatus.COMPLETED)
        self.assertEqual(response.doc_type, "Purchase Order")
        self.assertEqual(response.model_id, "purchase-order")
        self.assertEqual(response.extracted_data, {"po_number": "PO-001"})
        self.assertEqual(response.raw_result_data, {"analyzeResult": {"modelId": "purchase-order"}})
        process_mock.assert_called_once()


class DocumentProcessorModelSelectionTests(unittest.TestCase):
    def test_purchase_order_requested_type_uses_purchase_order_model(self):
        processor = DocumentProcessor()
        document_type = type("DocumentTypeStub", (), {"name": "Purchase Order", "model": "prebuilt-document"})()

        model_name = processor._resolve_model_name(document_type, requested_document_type="PO")

        self.assertEqual(model_name, "purchase-order")

    def test_goods_receipt_requested_type_uses_goods_receipt_model(self):
        processor = DocumentProcessor()
        document_type = type("DocumentTypeStub", (), {"name": "Goods Receipt Note", "model": "prebuilt-document"})()

        model_name = processor._resolve_model_name(document_type, requested_document_type="GRN")

        self.assertEqual(model_name, "goods-receipt-model")

    def test_goods_received_requested_type_uses_goods_receipt_model(self):
        processor = DocumentProcessor()
        document_type = type("DocumentTypeStub", (), {"name": "Goods Receipt Note", "model": "prebuilt-document"})()

        model_name = processor._resolve_model_name(document_type, requested_document_type="Goods Received Note")

        self.assertEqual(model_name, "goods-receipt-model")

    def test_selected_goods_receipt_model_without_label_resolves_goods_receipt_note(self):
        processor = DocumentProcessor()
        db = MagicMock()
        query = MagicMock()
        filter_result = MagicMock()
        filter_result.first.return_value = None
        query.filter.return_value = filter_result
        query.all.return_value = []
        db.query.return_value = query

        resolved = asyncio.run(
            processor._resolve_document_type(
                db=db,
                file_url="http://frontend:3000/api/uploads/test-id",
                file_format="pdf",
                file_name="warehouse-scan.pdf",
                requested_document_type="",
                selected_model_id="goods-receipt-model",
                selected_model_label="",
            )
        )

        self.assertIsNotNone(resolved)
        self.assertEqual(resolved.name, "Goods Receipt Note")


class DocumentTypeAliasResolutionTests(unittest.TestCase):
    def test_goods_received_note_alias_resolves_to_goods_receipt_note_without_catalog_row(self):
        db = MagicMock()
        query = MagicMock()
        filter_result = MagicMock()
        filter_result.first.return_value = None
        query.filter.return_value = filter_result
        query.all.return_value = []
        db.query.return_value = query

        resolved = resolve_document_type_by_name(db, "Goods Received Note")

        self.assertIsNotNone(resolved)
        self.assertEqual(resolved.name, "Goods Receipt Note")

    def test_bill_of_lading_alias_resolves_without_catalog_row(self):
        db = MagicMock()
        query = MagicMock()
        filter_result = MagicMock()
        filter_result.first.return_value = None
        query.filter.return_value = filter_result
        query.all.return_value = []
        db.query.return_value = query

        resolved = resolve_document_type_by_name(db, "BOL")

        self.assertIsNotNone(resolved)
        self.assertEqual(resolved.name, "Bill of Lading")


class DocumentClassifierImageSourceTests(unittest.TestCase):
    def _empty_document_type_db(self):
        db = MagicMock()
        query = MagicMock()
        filter_result = MagicMock()
        filter_result.first.return_value = None
        query.filter.return_value = filter_result
        query.all.return_value = []
        db.query.return_value = query
        return db

    @patch("app.services.document_classifier.httpx.AsyncClient")
    def test_prepare_image_source_downloads_internal_image_url_as_data_uri(self, http_client_cls):
        http_client = MagicMock()
        http_client.__aenter__ = AsyncMock(return_value=http_client)
        http_client.__aexit__ = AsyncMock(return_value=False)
        response = MagicMock()
        response.content = b"\xff\xd8\xff\xdb"
        response.headers = {"content-type": "image/jpeg"}
        response.raise_for_status.return_value = None
        http_client.get = AsyncMock(return_value=response)
        http_client_cls.return_value = http_client

        classifier = DocumentClassifier()

        prepared = asyncio.run(classifier._prepare_image_source("http://frontend:3000/api/uploads/test-id"))

        self.assertTrue(prepared.startswith("data:image/jpeg;base64,"))
        http_client.get.assert_called_once_with("http://frontend:3000/api/uploads/test-id")

    def test_build_classification_prompts_include_expected_procurement_document_types(self):
        classifier = DocumentClassifier()
        db = self._empty_document_type_db()

        system_prompt, user_prompt = classifier._build_classification_prompts(
            db,
            file_name="warehouse-receipt.pdf",
        )

        self.assertIn("Purchase Order", system_prompt)
        self.assertIn("Goods Receipt Note", system_prompt)
        self.assertIn("Bill of Lading", system_prompt)
        self.assertIn("Invoice requests payment", system_prompt)
        self.assertIn('["Other", "Purchase Order", "Goods Receipt Note", "Bill of Lading"', user_prompt)
        self.assertIn("Invoice", user_prompt)
        self.assertIn("File name hint: warehouse-receipt.pdf", user_prompt)

    @patch("app.services.document_classifier.httpx.AsyncClient")
    def test_classify_file_returns_other_when_openai_is_unavailable(self, http_client_cls):
        http_client = MagicMock()
        http_client.__aenter__ = AsyncMock(return_value=http_client)
        http_client.__aexit__ = AsyncMock(return_value=False)
        response = MagicMock()
        response.status_code = 200
        response.content = b"%PDF-1.4 fake"
        response.headers = {"content-type": "application/pdf"}
        http_client.get = AsyncMock(return_value=response)
        http_client_cls.return_value = http_client

        classifier = DocumentClassifier()
        classifier.client = None
        db = self._empty_document_type_db()

        resolved = asyncio.run(
            classifier.classify_file(
                "http://frontend:3000/api/uploads/test-id",
                db,
                file_name="vendor-invoice.pdf",
            )
        )

        self.assertEqual(resolved.name, "Other")
        http_client.get.assert_called_once_with("http://frontend:3000/api/uploads/test-id")

    @patch("app.services.document_classifier.httpx.AsyncClient")
    def test_classify_file_image_uses_gpt_classifier(self, http_client_cls):
        http_client = MagicMock()
        http_client.__aenter__ = AsyncMock(return_value=http_client)
        http_client.__aexit__ = AsyncMock(return_value=False)
        response = MagicMock()
        response.status_code = 200
        response.content = b"\xff\xd8\xff\xdb"
        response.headers = {"content-type": "image/jpeg"}
        http_client.get = AsyncMock(return_value=response)
        http_client_cls.return_value = http_client

        classifier = DocumentClassifier()
        classifier.client = MagicMock()
        db = self._empty_document_type_db()
        expected = type("DocumentTypeStub", (), {"name": "Invoice", "id": "invoice"})()

        with patch.object(
            classifier,
            "_classify_image_bytes",
            new=AsyncMock(return_value=expected),
        ) as classify_image_bytes_mock:
            resolved = asyncio.run(
                classifier.classify_file(
                    "http://frontend:3000/api/uploads/test-id",
                    db,
                    file_name="invoice-scan.jpg",
                )
            )

        self.assertIs(resolved, expected)
        classify_image_bytes_mock.assert_awaited_once()
        http_client.get.assert_called_once_with("http://frontend:3000/api/uploads/test-id")

    def test_classify_document_routes_pdf_to_classify_file(self):
        classifier = DocumentClassifier()
        db = self._empty_document_type_db()
        expected = type("DocumentTypeStub", (), {"name": "Purchase Order", "id": "po"})()

        with patch.object(
            classifier,
            "classify_file",
            new=AsyncMock(return_value=expected),
        ) as classify_file_mock:
            resolved = asyncio.run(
                classifier.classify_document(
                    "http://frontend:3000/api/uploads/test-id",
                    db,
                    file_format="pdf",
                    file_name="po-scan.pdf",
                )
            )

        self.assertIs(resolved, expected)
        classify_file_mock.assert_awaited_once_with(
            "http://frontend:3000/api/uploads/test-id",
            db,
            file_name="po-scan.pdf",
        )

    @patch("app.services.document_classifier.convert_from_bytes")
    @patch("app.services.document_classifier.httpx.AsyncClient")
    def test_classify_file_multi_page_uses_majority_vote(self, http_client_cls, convert_from_bytes_mock):
        http_client = MagicMock()
        http_client.__aenter__ = AsyncMock(return_value=http_client)
        http_client.__aexit__ = AsyncMock(return_value=False)
        response = MagicMock()
        response.status_code = 200
        response.content = b"%PDF-1.4 fake"
        response.headers = {"content-type": "application/pdf"}
        http_client.get = AsyncMock(return_value=response)
        http_client_cls.return_value = http_client

        def _fake_image(payload: bytes):
            image = MagicMock()
            image.save.side_effect = lambda buffer, format="PNG", data=payload: buffer.write(data)
            return image

        convert_from_bytes_mock.return_value = [
            _fake_image(b"page-1"),
            _fake_image(b"page-2"),
            _fake_image(b"page-3"),
        ]

        classifier = DocumentClassifier()
        classifier.client = MagicMock()
        db = self._empty_document_type_db()
        po = type("DocumentTypeStub", (), {"name": "Purchase Order", "id": "po"})()
        grn = type("DocumentTypeStub", (), {"name": "Goods Receipt Note", "id": "grn"})()

        with patch.object(
            classifier,
            "classify_image",
            new=AsyncMock(side_effect=[po, po, grn]),
        ) as classify_image_mock:
            resolved = asyncio.run(
                classifier.classify_file(
                    "http://frontend:3000/api/uploads/test-id",
                    db,
                    file_name="mixed-pages.pdf",
                )
            )

        self.assertEqual(getattr(resolved, "name", ""), "Purchase Order")
        self.assertEqual(classify_image_mock.await_count, 3)


class DocumentSchemaNormalizationTests(unittest.TestCase):
    def test_purchase_order_schema_normalizes_labeled_azure_fields(self):
        schema = {
            "fields": [
                {"name": "po_number", "type": "string", "strip_prefixes": ["PO No."]},
                {"name": "date_issued", "type": "date", "strip_prefixes": ["Date Issued"]},
                {"name": "subtotal", "type": "money", "extract_pattern": r"(\$[\d,]+(?:\.\d{2})?)"},
                {
                    "name": "authorized_by",
                    "type": "string",
                    "strip_prefixes": ["Authorized By"],
                    "fallback_field": "authorized_by_title",
                },
                {"name": "authorized_by_title", "type": "string"},
                {
                    "name": "order_meta",
                    "type": "object",
                    "unwrap_singleton_array": True,
                    "fields": [
                        {"name": "buyer_name", "type": "string"},
                        {"name": "currency", "type": "string"},
                    ],
                },
            ]
        }
        extracted = {
            "po_number": "PO No. PO-MHG-2026-0818",
            "date_issued": "Date Issued March 8, 2026",
            "subtotal": "Subtotal\n$24,195.00",
            "authorized_by": "Authorized By:",
            "authorized_by_title": "R. Santos, F&B; Procurement Mgr.",
            "order_meta": [{"buyer_name": "R. Santos, F&B; Procurement Mgr.", "currency": "USD"}],
        }

        normalized = normalize_result_for_schema(extracted, schema)
        validated, errors = validate_results(normalized, schema)

        self.assertEqual(validated["po_number"], "PO-MHG-2026-0818")
        self.assertEqual(validated["date_issued"], "2026-03-08")
        self.assertEqual(validated["subtotal"], 24195.0)
        self.assertEqual(validated["authorized_by"], "R. Santos, F&B; Procurement Mgr.")
        self.assertEqual(validated["authorized_by_title"], "R. Santos, F&B; Procurement Mgr.")
        self.assertEqual(validated["order_meta"]["buyer_name"], "R. Santos, F&B; Procurement Mgr.")
        self.assertEqual(validated["order_meta"]["currency"], "USD")
        self.assertEqual(errors, [])

    def test_goods_receipt_schema_normalizes_labeled_azure_fields(self):
        schema = {
            "fields": [
                {"name": "grn_title", "type": "string", "fallback_field": "go_title"},
                {"name": "grn_number", "type": "string", "strip_prefixes": ["GRN No."]},
                {"name": "receipt_date", "type": "date", "strip_prefixes": ["Receipt Date"]},
                {
                    "name": "inspection_badge",
                    "type": "string",
                    "strip_prefixes": ["Badge"],
                    "fallback_field": "inspection_dock",
                },
                {
                    "name": "order_meta",
                    "type": "object",
                    "unwrap_singleton_array": True,
                    "fields": [
                        {"name": "po_number", "type": "string"},
                        {"name": "supplier_name", "type": "string"},
                    ],
                },
                {
                    "name": "line_items",
                    "type": "list",
                    "item_schema": {
                        "type": "object",
                        "fields": [
                            {"name": "po_line_number", "type": "integer"},
                            {"name": "quantity_received", "type": "integer"},
                            {"name": "variation_quantity", "type": "integer"},
                        ],
                    },
                },
            ]
        }
        extracted = {
            "go_title": "GOODS RECEIPT NOTE",
            "grn_number": "GRN No. MIM-2026-0318",
            "receipt_date": "Receipt Date March 28, 2026",
            "inspection_dock": "Badge: MIM-R-0412",
            "order_meta": [{"po_number": "PO-2026-00847", "supplier_name": "PrecisionForge Components"}],
            "line_items": [{"po_line_number": "10", "quantity_received": "198", "variation_quantity": "-2"}],
        }

        normalized = normalize_result_for_schema(extracted, schema)
        validated, errors = validate_results(normalized, schema)

        self.assertEqual(validated["grn_title"], "GOODS RECEIPT NOTE")
        self.assertEqual(validated["grn_number"], "MIM-2026-0318")
        self.assertEqual(validated["receipt_date"], "2026-03-28")
        self.assertEqual(validated["inspection_badge"], "MIM-R-0412")
        self.assertEqual(validated["order_meta"]["po_number"], "PO-2026-00847")
        self.assertEqual(validated["order_meta"]["supplier_name"], "PrecisionForge Components")
        self.assertEqual(validated["line_items"][0]["po_line_number"], 10)
        self.assertEqual(validated["line_items"][0]["quantity_received"], 198)
        self.assertEqual(validated["line_items"][0]["variation_quantity"], -2)
        self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
