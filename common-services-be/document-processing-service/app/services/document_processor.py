import asyncio
import json
import logging
import socket
import time
from functools import lru_cache
from typing import Any, Dict, Optional
from urllib.parse import urlparse, urlunparse

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.document_models import DocumentType, resolve_document_type_by_name
from app.models.schemas import ProcessingStatus
from app.services.address_parser import AddressParser
from app.services.db_locks import acquire_slot, release_slot
from app.services.document_classifier import classifier
from app.services.document_extraction_azure import azure_client
from app.services.result_validator import normalize_result_for_schema, validate_results
from app.services.salary_calculator import SalaryCalculator


logger = logging.getLogger(__name__)

FALLBACK_DOCUMENT_MODELS = {
    "bank check": "prebuilt-check.us",
    "bank statement": "prebuilt-bankStatement.us",
    "paystub": "prebuilt-payStub.us",
    "invoice": "invoice-nexus",
    "invoices": "invoice-nexus",
    "inv": "invoice-nexus",
    "purchase order": "purchase-order",
    "po": "purchase-order",
    "goods receipt note": "goods-receipt-model",
    "goods receipt notes": "goods-receipt-model",
    "goods receipt": "goods-receipt-model",
    "goods received note": "goods-receipt-model",
    "goods received notes": "goods-receipt-model",
    "goods received": "goods-receipt-model",
    "grn": "goods-receipt-model",
    "bill of lading": "BillofLading",
    "bill of ladings": "BillofLading",
    "billoflading": "BillofLading",
    "bol": "BillofLading",
    "contract": "prebuilt-contract",
    "driver's license": "prebuilt-idDocument",
    "drivers license": "prebuilt-idDocument",
    "passport": "prebuilt-idDocument",
    "identification card": "prebuilt-idDocument",
    "residency permit": "prebuilt-idDocument",
    "social security card": "prebuilt-idDocument",
    "military id": "prebuilt-idDocument",
    "receipt": "prebuilt-receipt",
    "w2": "prebuilt-tax.us.w2",
    "us tax form w-2": "prebuilt-tax.us.w2",
    "w4": "prebuilt-tax.us.w4",
    "us tax form w-4": "prebuilt-tax.us.w4",
    "us tax form 1040": "prebuilt-tax.us.1040",
    "other": "prebuilt-document",
}

MODEL_ID_DOCUMENT_TYPES = {
    "invoice-nexus": "Invoice",
    "prebuilt-invoice": "Invoice",
    "purchase-order": "Purchase Order",
    "goods-receipt-model": "Goods Receipt Note",
    "BillofLading": "Bill of Lading",
    "bill_of_lading": "Bill of Lading",
    "bill-of-lading": "Bill of Lading",
    "billoflading": "Bill of Lading",
}

class CustomJSONEncoder(json.JSONEncoder):
    def default(self, obj):
        if hasattr(obj, "__dict__"):
            return obj.__dict__
        return super().default(obj)


def _normalize_document_type_label(value: Optional[str]) -> str:
    return " ".join(str(value or "").strip().lower().replace("-", " ").replace("_", " ").split())


def _resolve_document_type_model_override(value: Optional[str]) -> str:
    return FALLBACK_DOCUMENT_MODELS.get(_normalize_document_type_label(value), "")


def _resolve_document_type_label_from_model_id(value: Optional[str]) -> str:
    return MODEL_ID_DOCUMENT_TYPES.get(str(value or "").strip(), "")


@lru_cache(maxsize=1)
def _backend_service_is_resolvable() -> bool:
    try:
        socket.gethostbyname("backend")
        return True
    except OSError:
        return False


def _resolve_backend_origin(origin: str) -> str:
    parsed = urlparse(str(origin or "").strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return ""

    hostname = parsed.hostname or ""
    if hostname not in {"localhost", "127.0.0.1"}:
        return f"{parsed.scheme}://{parsed.netloc}"

    if not _backend_service_is_resolvable():
        return f"{parsed.scheme}://{parsed.netloc}"

    default_port = 443 if parsed.scheme == "https" else 80
    port = parsed.port or default_port
    internal_netloc = "backend" if port == default_port else f"backend:{port}"
    return f"{parsed.scheme}://{internal_netloc}"


def _rewrite_backend_callback_url(url: str) -> str:
    parsed = urlparse(str(url or "").strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return str(url or "").strip()

    resolved_origin = _resolve_backend_origin(f"{parsed.scheme}://{parsed.netloc}")
    if not resolved_origin:
        return str(url or "").strip()

    resolved = urlparse(resolved_origin)
    return urlunparse(
        (
            resolved.scheme,
            resolved.netloc,
            parsed.path,
            parsed.params,
            parsed.query,
            parsed.fragment,
        )
    )


class DocumentProcessor:
    def __init__(self):
        self.classifier = classifier
        self.salary_calculator = SalaryCalculator()
        self.address_parser = AddressParser()

    async def process_document_background(
        self,
        task_id: str,
        file_url: str,
        file_format: Optional[str] = None,
        document_type: Optional[str] = None,
        model_id: Optional[str] = None,
        options: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        db: Session = SessionLocal()
        start_time = time.time()

        try:
            result = await self._process_document_with_recovery(
                task_id=task_id,
                file_url=file_url,
                file_format=file_format,
                document_type=document_type,
                model_id=model_id,
                options=options,
                db=db,
                start_time=start_time,
            )
            await self._send_platform_callback(options, result)
            return result
        except Exception as e:
            logger.error(f"Unexpected error processing task {task_id}: {e}")
            await self._handle_task_failure(db, task_id, str(e))
            failure_payload = {
                "task_id": task_id,
                "status": ProcessingStatus.FAILED,
                "error_message": str(e),
                "remote_status": ProcessingStatus.FAILED,
            }
            await self._send_platform_callback(options, failure_payload)
            return failure_payload
        finally:
            db.close()

    async def _process_document_with_recovery(
        self,
        *,
        task_id: str,
        file_url: str,
        file_format: Optional[str],
        document_type: Optional[str],
        model_id: Optional[str],
        options: Optional[Dict[str, Any]],
        db: Session,
        start_time: float,
    ) -> Dict[str, Any]:
        slot_id = None

        try:
            slot_id = await asyncio.to_thread(acquire_slot, db)

            doc_type_obj = await self._resolve_document_type(
                db=db,
                file_url=file_url,
                file_format=file_format,
                file_name=str((options or {}).get("document_name") or "").strip(),
                requested_document_type=document_type,
                selected_model_id=model_id,
                selected_model_label=str((options or {}).get("azure_model_label") or "").strip(),
            )
            doc_type_name = (getattr(doc_type_obj, "name", "") or "Other").strip() or "Other"
            doc_type_lower = doc_type_name.lower()
            model = self._resolve_model_name(
                doc_type_obj,
                requested_document_type=document_type,
                explicit_model_id=model_id,
            )
            resolved_model = model

            try:
                analysis_payload = await self._analyze_document_with_retry(file_url, model)
            except Exception:
                if model != "prebuilt-document":
                    logger.warning(
                        "Azure analysis with model '%s' failed for task %s; retrying with prebuilt-document.",
                        model,
                        task_id,
                    )
                    resolved_model = "prebuilt-document"
                    analysis_payload = await self._analyze_document_with_retry(file_url, resolved_model)
                else:
                    raise

            result = dict((analysis_payload or {}).get("extracted_data") or {})
            raw_result_data = (analysis_payload or {}).get("raw_result_data")

            if doc_type_lower == "paystub":
                try:
                    salary_payload = await self.salary_calculator.calculate_salary(paystub_data=result)
                    if isinstance(salary_payload, str):
                        salary_json = json.loads(salary_payload) if salary_payload else {}
                    elif isinstance(salary_payload, dict):
                        salary_json = salary_payload
                    else:
                        salary_json = {}
                except Exception as e:
                    logger.error(f"Error during salary calculation: {str(e)}")
                    salary_json = {}

                if isinstance(salary_json, dict):
                    result.update(salary_json)

            try:
                await self._parse_and_attach_addresses(doc_type_lower, result)
            except Exception as e:
                logger.error(f"Error during address parsing: {str(e)}")

            validation_errors = []
            validated_status = None
            schema = getattr(doc_type_obj, "schema", None)
            if schema:
                try:
                    result = normalize_result_for_schema(result, schema, raw_result_data)
                    result, validation_errors = validate_results(result, schema)
                    validated_status = "rejected" if validation_errors else "approved"
                except Exception as validation_error:
                    logger.error(f"Error during schema validation for task {task_id}: {validation_error}")
                    validation_errors = [
                        {
                            "type": "validation",
                            "data": f"Schema validation failed: {validation_error}",
                        }
                    ]
                    validated_status = "rejected"

            processing_time = time.time() - start_time

            logger.info(f"Task {task_id} completed successfully in {processing_time:.2f}s")

            return {
                "task_id": task_id,
                "status": ProcessingStatus.COMPLETED,
                "doc_type": doc_type_name,
                "model_id": resolved_model,
                "extracted_data": result,
                "validated_data": result,
                "raw_result_data": raw_result_data,
                "validated_status": validated_status,
                "validation_errors": validation_errors,
                "processing_time": processing_time,
                "remote_status": ProcessingStatus.COMPLETED,
            }

        except Exception as e:
            logger.error(f"Error in document processing for task {task_id}: {e}")
            raise
        finally:
            if slot_id is not None:
                try:
                    await asyncio.to_thread(release_slot, db, slot_id)
                except Exception as e:
                    logger.error(f"Error releasing slot {slot_id}: {e}")

    async def _resolve_document_type(
        self,
        *,
        db: Session,
        file_url: str,
        file_format: Optional[str],
        file_name: Optional[str],
        requested_document_type: Optional[str],
        selected_model_id: Optional[str] = None,
        selected_model_label: Optional[str] = None,
    ) -> DocumentType:
        requested = str(requested_document_type or "").strip()
        if requested:
            resolved = resolve_document_type_by_name(db, requested) or self.classifier.resolve_document_type(db, requested)
            if getattr(resolved, "name", "").strip().lower() != "other":
                return resolved
            return DocumentType(
                id="requested",
                name=requested,
                model=FALLBACK_DOCUMENT_MODELS.get(requested.lower(), "prebuilt-document"),
            )

        selected_model_name = str(selected_model_id or "").strip()
        selected_label = str(selected_model_label or "").strip() or _resolve_document_type_label_from_model_id(selected_model_name)
        if (
            selected_model_name
            and selected_label
            and not selected_model_name.startswith("prebuilt-")
        ):
            resolved = resolve_document_type_by_name(db, selected_label)
            if resolved and getattr(resolved, "name", "").strip():
                return resolved
            return DocumentType(
                id="selected-model",
                name=selected_label,
                model=selected_model_name,
            )

        resolved = await self._classify_with_retry(file_url, db, file_format, file_name=file_name)
        if resolved is not None:
            return resolved
        return self.classifier.get_fallback_document_type(db)

    def _resolve_model_name(self, document_type, *, requested_document_type=None, explicit_model_id=None) -> str:
        explicit = str(explicit_model_id or "").strip()
        if explicit:
            return explicit

        model_override = _resolve_document_type_model_override(requested_document_type) or _resolve_document_type_model_override(
            getattr(document_type, "name", "")
        )
        if model_override:
            return model_override

        if document_type is None:
            return "prebuilt-document"

        model_name = str(getattr(document_type, "model", "") or "").strip()
        doc_type_name = str(getattr(document_type, "name", "") or "").strip()
        if doc_type_name.lower() == "other":
            return "prebuilt-document"
        if model_name:
            return model_name
        if requested_document_type:
            return FALLBACK_DOCUMENT_MODELS.get(requested_document_type.strip().lower(), "prebuilt-document")
        if doc_type_name:
            return FALLBACK_DOCUMENT_MODELS.get(doc_type_name.lower(), "prebuilt-document")
        return "prebuilt-document"

    async def _classify_with_retry(self, file_url, db, file_format, file_name=None, max_retries=3):
        for attempt in range(max_retries):
            try:
                return await self.classifier.classify_document(
                    file_url=file_url,
                    db=db,
                    file_format=file_format,
                    file_name=file_name,
                )
            except Exception as e:
                logger.warning(f"Classification failed on attempt {attempt + 1}: {e}")
                if attempt == max_retries - 1:
                    raise
                await asyncio.sleep(2 ** attempt)

    async def _analyze_document_with_retry(self, file_url, model, max_retries=3):
        for attempt in range(max_retries):
            try:
                return await asyncio.to_thread(
                    azure_client.analyze_document,
                    file_url,
                    model,
                    True,
                )
            except Exception as e:
                logger.warning(f"Azure analysis failed on attempt {attempt + 1}: {e}")
                if attempt == max_retries - 1:
                    raise
                await asyncio.sleep(5 * (attempt + 1))

    async def _handle_task_failure(self, db: Session, task_id: str, error_message: str):
        logger.info(f"Marked task {task_id} as failed in callback payload: {error_message}")

    def _resolve_callback_url(self, options: Optional[Dict[str, Any]]) -> str:
        resolved_options = options or {}
        callback_url = str(resolved_options.get("callback_url") or "").strip()
        if callback_url:
            return _rewrite_backend_callback_url(callback_url)

        platform_task_id = str(resolved_options.get("platform_task_id") or "").strip()
        if not platform_task_id:
            return ""

        backend_origin = _resolve_backend_origin(settings.DOKRUNCH_BACKEND_URL)
        if not backend_origin:
            return ""
        return f"{backend_origin.rstrip('/')}/api/documents/tasks/{platform_task_id}/callback/"

    async def _send_platform_callback(self, options: Optional[Dict[str, Any]], payload: Dict[str, Any]) -> None:
        callback_url = self._resolve_callback_url(options)
        if not callback_url:
            return

        callback_token = str((options or {}).get("callback_token") or "").strip()
        request_body = dict(payload or {})
        if callback_token:
            request_body.setdefault("callback_token", callback_token)

        headers = {"Content-Type": "application/json"}
        if callback_token:
            headers["X-Callback-Token"] = callback_token

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(callback_url, json=request_body, headers=headers)
                response.raise_for_status()
        except Exception as exc:
            logger.error("Platform callback failed for %s: %s", callback_url, exc)

    async def _parse_and_attach_addresses(self, doc_type_lower: str, result: Dict[str, Any]) -> None:
        if not isinstance(result, dict):
            return

        addresses_to_parse = []
        parsed_key = "parsed_addresses"

        def add_candidate(label: str, value: Any):
            if value and isinstance(value, str):
                addresses_to_parse.append((label, value))

        if doc_type_lower == "bank statement":
            add_candidate("account_holder_address", result.get("AccountHolderAddress"))
        elif doc_type_lower == "paystub":
            add_candidate("employee_address", result.get("EmployeeAddress"))
            add_candidate("employer_address", result.get("EmployerAddress"))
        elif doc_type_lower in {"driver's license", "drivers_license", "driver_license", "drivers license"}:
            add_candidate("address", result.get("Address"))

        employee = result.get("Employee")
        if isinstance(employee, dict):
            add_candidate("employee_address", employee.get("Address"))

        if not addresses_to_parse:
            return

        parsed_addresses = dict(result.get(parsed_key, {}))

        for label, raw_address in addresses_to_parse:
            try:
                parsed = await self.address_parser.parse_address(raw_address)
                if not parsed:
                    continue
                parsed_data = json.loads(parsed) if isinstance(parsed, str) else parsed
                if isinstance(parsed_data, dict):
                    parsed_addresses[label] = parsed_data
            except Exception as parse_error:
                logger.error(f"Error parsing address for {label}: {parse_error}")

        if parsed_addresses:
            result[parsed_key] = parsed_addresses
