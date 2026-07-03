from azure.core.credentials import AzureKeyCredential
from azure.ai.documentintelligence import DocumentIntelligenceClient, DocumentIntelligenceAdministrationClient
from azure.ai.formrecognizer import DocumentAnalysisClient
from azure.ai.documentintelligence.models import AnalyzeDocumentRequest
from datetime import date, datetime
import os
import logging
import time
import httpx
# import requests
# from requests.adapters import HTTPAdapter, Retry
from app.services.extract_field_values import extract_field_values, extract_key_value_pairs

logger = logging.getLogger(__name__)

PREBUILT_MODEL_CATALOG = (
    ("prebuilt-document", "General Document", "General key-value extraction for mixed business documents."),
    ("prebuilt-layout", "Layout", "Layout extraction for text, tables, and selection marks."),
    ("prebuilt-read", "Read", "OCR-focused text extraction."),
    ("prebuilt-invoice", "Invoice", "Invoice field extraction."),
    ("prebuilt-receipt", "Receipt", "Receipt field extraction."),
    ("prebuilt-contract", "Contract", "Contract field extraction."),
    ("prebuilt-idDocument", "ID Document", "Identity document extraction."),
    ("prebuilt-check.us", "Bank Check", "US bank check extraction."),
    ("prebuilt-bankStatement.us", "Bank Statement", "US bank statement extraction."),
    ("prebuilt-payStub.us", "Paystub", "US paystub extraction."),
    ("prebuilt-tax.us.w2", "US Tax Form W-2", "US W-2 extraction."),
    ("prebuilt-tax.us.w4", "US Tax Form W-4", "US W-4 extraction."),
    ("prebuilt-tax.us.1040", "US Tax Form 1040", "US 1040 extraction."),
    ("prebuilt-mortgage.us.1003", "US Mortgage 1003", "US mortgage 1003 extraction."),
    ("prebuilt-mortgage.us.1004", "US Mortgage 1004", "US mortgage 1004 extraction."),
    ("prebuilt-mortgage.us.1005", "US Mortgage 1005", "US mortgage 1005 extraction."),
    ("prebuilt-mortgage.us.1008", "US Mortgage 1008", "US mortgage 1008 extraction."),
    ("prebuilt-mortgage.us.closingDisclosure", "US Closing Disclosure", "US closing disclosure extraction."),
    ("prebuilt-healthInsuranceCard.us", "Health Insurance Card", "US health insurance card extraction."),
    ("prebuilt-marriageCertificate.us", "Marriage Certificate", "US marriage certificate extraction."),
    ("prebuilt-creditCard", "Credit Card", "Credit card extraction."),
)

class AzureDocumentIntelligenceClient:
    def __init__(self):
        self.endpoint = (
            os.environ.get('AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT')
            or os.environ.get('AZURE_FORM_RECOGNIZER_ENDPOINT')
        )
        self.key = (
            os.environ.get('AZURE_DOCUMENT_INTELLIGENCE_KEY')
            or os.environ.get('AZURE_FORM_RECOGNIZER_KEY')
        )
        self.client = None
        self.client_old = None
        self.admin_client = None

        # Robust session with retry policy
        # retries = Retry(
        #     total=5,
        #     backoff_factor=2,
        #     status_forcelist=[429, 503],
        #     respect_retry_after_header=True
        # )
        # adapter = HTTPAdapter(max_retries=retries)
        # self.session = requests.Session()
        # self.session.mount("https://", adapter)

    @property
    def is_configured(self):
        return bool(self.endpoint and self.key)

    def _ensure_clients(self):
        if not self.is_configured:
            raise RuntimeError(
                "Azure Document Intelligence is not configured. "
                "Set AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT/AZURE_DOCUMENT_INTELLIGENCE_KEY "
                "or AZURE_FORM_RECOGNIZER_ENDPOINT/AZURE_FORM_RECOGNIZER_KEY."
            )
        if self.client is None:
            self.client = DocumentIntelligenceClient(
                endpoint=self.endpoint,
                credential=AzureKeyCredential(self.key),
                api_version="2024-11-30"
            )
        if self.client_old is None:
            self.client_old = DocumentAnalysisClient(
                endpoint=self.endpoint,
                credential=AzureKeyCredential(self.key),
                api_version="2023-07-31"
            )
        if self.admin_client is None:
            self.admin_client = DocumentIntelligenceAdministrationClient(
                endpoint=self.endpoint,
                credential=AzureKeyCredential(self.key),
                api_version="2024-11-30"
            )
    
    def analyze_document(self, document_url: str, model_id="prebuilt-document", include_raw_result: bool = False):
        """
        Analyze a document using Azure Document Intelligence with proper LRO polling
        """
        self._ensure_clients()

        # Add input validation
        if not document_url:
            raise ValueError("Document URL is required")
        
        # Add URL validation
        if not document_url.startswith(('http://', 'https://')):
            raise ValueError("Invalid document URL format")

        try:
            document_bytes = self._download_document_bytes(document_url)
            if model_id == "prebuilt-document":
                # Upload bytes directly so Azure never has to reach private Docker URLs.
                poller = self.client_old.begin_analyze_document("prebuilt-document", document_bytes)
                result = self._poll_with_custom_intervals(poller, timeout=180)
                
                doc_data = [
                    {
                        "key": {"content": kv.key.content if kv.key else ""}, 
                        "value": {"content": kv.value.content if kv.value else ""}, 
                        "confidence": kv.confidence
                    } 
                    for kv in result.key_value_pairs
                ] 
                extracted_data = extract_key_value_pairs(doc_data) 
            else: 
                poller = self.client.begin_analyze_document(
                    model_id,
                    AnalyzeDocumentRequest(bytes_source=document_bytes)
                )
                result = self._poll_with_custom_intervals(poller, timeout=180)
                documents = list(getattr(result, "documents", []) or [])
                if documents:
                    doc_data = self._as_mapping(documents[0])
                    fields = self._as_mapping(doc_data.get("fields", {}))
                    extracted_data = extract_field_values(fields)
                else:
                    extracted_data = {}

                if not extracted_data:
                    extracted_data = extract_key_value_pairs(self._collect_key_value_pairs(result))

            if not include_raw_result:
                return extracted_data

            return {
                "extracted_data": extracted_data,
                "raw_result_data": self._json_safe(self._as_mapping(result)),
            }

        except Exception as e:
            logger.error(f"Error analyzing document: {str(e)}")
            raise

    def _download_document_bytes(self, document_url: str) -> bytes:
        with httpx.Client(timeout=60.0, follow_redirects=True) as client:
            response = client.get(document_url)
            response.raise_for_status()
            return response.content


    def list_my_models(self):
        """
        Get a list of all available document models (both prebuilt and custom)
        
        Returns:
            list: A list of dictionaries containing model information
        """
        try:
            self._ensure_clients()
            logger.info("Starting to list models...")
            models = {item["model_id"]: item for item in self._build_prebuilt_models()}
            
            # Get the model list iterator using the admin client
            model_list = self.admin_client.list_models()
            logger.info("Got model list iterator from Azure admin client")
            
            # Iterate through models safely
            for i, model in enumerate(model_list):
                logger.debug(f"Processing model {i + 1}: {getattr(model, 'model_id', 'unknown')}")
                
                try:
                    model_info = self._serialize_model_info(model)
                    if model_info["model_id"]:
                        models[model_info["model_id"]] = model_info
                    
                except Exception as model_error:
                    logger.warning(f"Error processing individual model: {str(model_error)}")
                    continue
            
            resolved_models = sorted(
                models.values(),
                key=lambda item: (
                    0 if item.get("model_type") == "custom" else 1,
                    str(item.get("display_name") or item.get("model_id") or "").lower(),
                ),
            )
            logger.info(f"Successfully retrieved {len(resolved_models)} models")
            return resolved_models
            
        except Exception as e:
            logger.error(f"Error getting models list: {str(e)}")
            raise

    def _build_prebuilt_models(self):
        return [
            {
                "model_id": model_id,
                "display_name": display_name,
                "description": description,
                "created_on": None,
                "expires_on": None,
                "tags": {},
                "model_type": "prebuilt",
                "source": "builtin",
                "is_custom": False,
                "is_prebuilt": True,
            }
            for model_id, display_name, description in PREBUILT_MODEL_CATALOG
        ]

    def _serialize_model_info(self, model):
        model_id = getattr(model, "model_id", None)
        description = getattr(model, "description", None)
        tags = getattr(model, "tags", {}) or {}
        model_type = "prebuilt" if str(model_id or "").startswith("prebuilt-") else "custom"
        display_name = (
            tags.get("display_name")
            or tags.get("name")
            or description
            or self._humanize_model_id(model_id)
        )
        return {
            "model_id": model_id,
            "display_name": display_name,
            "description": description or display_name,
            "created_on": getattr(model, "created_date_time", None),
            "expires_on": getattr(model, "expiration_date_time", None),
            "tags": tags,
            "model_type": model_type,
            "source": "azure",
            "is_custom": model_type == "custom",
            "is_prebuilt": model_type == "prebuilt",
        }

    def _humanize_model_id(self, model_id):
        normalized = str(model_id or "").replace("prebuilt-", "").replace(".", " ").replace("-", " ").strip()
        if not normalized:
            return "Azure Model"
        return " ".join(word.upper() if word.isupper() else word.capitalize() for word in normalized.split())

    def _as_mapping(self, value):
        if value is None:
            return {}
        if isinstance(value, dict):
            return value
        if hasattr(value, "as_dict"):
            return value.as_dict()
        if hasattr(value, "to_dict"):
            return value.to_dict()
        if hasattr(value, "__dict__"):
            return {
                key: current
                for key, current in vars(value).items()
                if not key.startswith("_")
            }
        return {}

    def _json_safe(self, value):
        if value is None or isinstance(value, (str, int, float, bool)):
            return value
        if isinstance(value, dict):
            return {str(key): self._json_safe(current) for key, current in value.items()}
        if isinstance(value, (list, tuple, set)):
            return [self._json_safe(current) for current in value]
        if isinstance(value, (datetime, date)):
            return value.isoformat()
        mapping = self._as_mapping(value)
        if mapping:
            return self._json_safe(mapping)
        return str(value)

    def _collect_key_value_pairs(self, result):
        return [
            {
                "key": {"content": kv.key.content if getattr(kv, "key", None) else ""},
                "value": {"content": kv.value.content if getattr(kv, "value", None) else ""},
                "confidence": getattr(kv, "confidence", 0.0),
            }
            for kv in getattr(result, "key_value_pairs", []) or []
        ]

    def _poll_with_custom_intervals(self, poller, timeout: int = 300):
        """
        Polling function with linear intervals: 3s, 4s, 5s, 6s, 7s, 8s, 9s, ...
        
        Args:
            poller: Azure LRO poller object
            timeout: Maximum time to wait in seconds (default: 300)
            
        Raises:
            ValueError: If timeout is invalid
            TimeoutError: If polling exceeds timeout
            
        Returns:
            The result from the completed operation
        """
        if timeout <= 0:
            raise ValueError("Timeout must be greater than 0")
        
        elapsed = 0
        iteration_count = 0
        
        logger.info(f"Starting custom interval polling (timeout: {timeout}s)")
        
        while not poller.done():
            status = poller.status()
            logger.debug(f"[{elapsed}s] Custom polling - Status: {status}, Iteration: {iteration_count + 1}")
            
            # Linear progression starting at 3 seconds
            current_interval = 3 + iteration_count
            
            time.sleep(current_interval)
            elapsed += current_interval
            iteration_count += 1
            
            if elapsed > timeout:
                logger.error(f"Custom interval polling timed out after {elapsed}s (limit: {timeout}s)")
                raise TimeoutError(
                    f"Azure Document Intelligence analysis timed out using custom intervals "
                    f"after {elapsed} seconds (limit: {timeout}s)"
                )
        
        logger.info(f"Custom interval polling completed successfully in {elapsed}s after {iteration_count} iterations")
        return poller.result()

    def _poll_exponential(self, poller, timeout: int = 300, base_interval: int = 1, max_interval: int = 10):
        """
        Polling function with exponential backoff: 1s, 2s, 4s, 8s, 16s, capped at max_interval
        
        Args:
            poller: Azure LRO poller object
            timeout: Maximum time to wait in seconds (default: 300)
            base_interval: Starting interval in seconds (default: 1)
            max_interval: Maximum interval between polls in seconds (default: 10)
            
        Raises:
            ValueError: If parameters are invalid
            TimeoutError: If polling exceeds timeout
            
        Returns:
            The result from the completed operation
        """
        if timeout <= 0:
            raise ValueError("Timeout must be greater than 0")
        if base_interval <= 0:
            raise ValueError("Base interval must be greater than 0")
        if max_interval < base_interval:
            raise ValueError("Max interval must be greater than or equal to base interval")
        
        elapsed = 0
        current_interval = base_interval
        iteration_count = 0
        
        logger.info(f"Starting exponential backoff polling (timeout: {timeout}s, base: {base_interval}s, max: {max_interval}s)")
        
        while not poller.done():
            status = poller.status()
            logger.debug(f"[{elapsed}s] Exponential polling - Status: {status}, Interval: {current_interval}s, Iteration: {iteration_count + 1}")
            
            time.sleep(current_interval)
            elapsed += current_interval
            iteration_count += 1
            
            # Double the interval, but cap at max_interval
            current_interval = min(current_interval * 2, max_interval)
            
            if elapsed > timeout:
                logger.error(f"Exponential polling timed out after {elapsed}s (limit: {timeout}s)")
                raise TimeoutError(
                    f"Azure Document Intelligence analysis timed out using exponential backoff "
                    f"after {elapsed} seconds (limit: {timeout}s)"
                )
        
        logger.info(f"Exponential polling completed successfully in {elapsed}s after {iteration_count} iterations")
        return poller.result()

# Singleton instance
azure_client = AzureDocumentIntelligenceClient()
