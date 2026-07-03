import asyncio
import base64
import json
import logging
import os
import re
from collections import Counter
from io import BytesIO
from typing import Optional, List
from urllib.parse import urlparse, unquote

import httpx
from openai import AsyncOpenAI
from pdf2image import convert_from_bytes
from sqlalchemy.orm import Session

from app.models.document_models import DocumentType, get_doc_types, resolve_document_type_by_name


logger = logging.getLogger(__name__)


class DocumentClassifier:
    def __init__(self):
        api_key = os.getenv("OPENAI_API_KEY")
        self.client = AsyncOpenAI(api_key=api_key) if api_key else None
        if not api_key:
            logger.warning("OPENAI_API_KEY not found in environment variables")

    def get_fallback_document_type(self, db: Session) -> DocumentType:
        other_obj = db.query(DocumentType).filter(DocumentType.name.ilike("Other")).first()
        if other_obj:
            return other_obj
        return DocumentType(id="other", name="Other", model="prebuilt-document")

    def resolve_document_type(self, db: Session, name: Optional[str]) -> DocumentType:
        normalized_name = str(name or "").strip()
        if not normalized_name:
            return self.get_fallback_document_type(db)

        document_type = resolve_document_type_by_name(db, normalized_name)
        if document_type:
            return document_type

        return self.get_fallback_document_type(db)

    def count_document_types(self, document_type_objects: List[DocumentType], db: Session) -> tuple:
        doc_type_ids = [doc_type.id for doc_type in document_type_objects if doc_type is not None]
        counts = Counter(doc_type_ids)

        if not counts:
            return self.get_fallback_document_type(db), 0

        most_common_id, count = counts.most_common(1)[0]
        most_common_doc_type = db.query(DocumentType).filter(DocumentType.id == most_common_id).first()
        if most_common_doc_type:
            return most_common_doc_type, count

        for candidate in document_type_objects:
            if candidate is not None and candidate.id == most_common_id:
                return candidate, count

        return self.get_fallback_document_type(db), count

    def _detect_binary_content_type(self, file_content: bytes, content_type: str) -> str:
        normalized_type = str(content_type or "").split(";", 1)[0].strip().lower()
        if normalized_type and normalized_type != "application/octet-stream":
            return normalized_type

        if file_content.startswith(b"%PDF"):
            return "application/pdf"
        if file_content.startswith(b"\x89PNG\r\n\x1a\n"):
            return "image/png"
        if file_content[:3] == b"\xff\xd8\xff":
            return "image/jpeg"
        if file_content.startswith((b"II*\x00", b"MM\x00*")):
            return "image/tiff"
        if file_content.startswith(b"BM"):
            return "image/bmp"
        if len(file_content) >= 12 and file_content.startswith(b"RIFF") and file_content[8:12] == b"WEBP":
            return "image/webp"

        return normalized_type

    def _resolve_candidate_file_name(self, *, file_name: Optional[str], file_url: str, headers: Optional[dict] = None) -> str:
        explicit_name = str(file_name or "").strip()
        if explicit_name:
            return explicit_name

        disposition = str((headers or {}).get("content-disposition") or "").strip()
        if disposition:
            match = re.search(r"""filename\*?=(?:UTF-8''|")?([^";]+)""", disposition, flags=re.IGNORECASE)
            if match:
                return unquote(match.group(1)).strip().strip('"')

        parsed = urlparse(str(file_url or "").strip())
        return unquote(os.path.basename(parsed.path or "")).strip()

    async def _classify_image_bytes(
        self,
        image_bytes: bytes,
        db: Session,
        content_type: str = "image/png",
        file_name: Optional[str] = None,
    ) -> DocumentType:
        data_uri = f"data:{content_type};base64,{base64.b64encode(image_bytes).decode('utf-8')}"
        return await self.classify_image(data_uri, db, file_name=file_name)

    async def _prepare_image_source(self, file_url: str) -> str:
        resolved_url = str(file_url or "").strip()
        if resolved_url.startswith("data:image/"):
            return resolved_url

        if resolved_url.startswith(("http://", "https://")):
            async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
                response = await client.get(resolved_url)
                response.raise_for_status()
                content_type = self._detect_binary_content_type(response.content, response.headers.get("content-type"))
                return f"data:{content_type or 'image/png'};base64,{base64.b64encode(response.content).decode('utf-8')}"

        return resolved_url

    def _build_classification_prompts(self, db: Session, file_name: Optional[str] = None) -> tuple[str, str]:
        type_names_str = get_doc_types(db)
        system_prompt = """
You are an intelligent document classification system. Your job is to analyze the data and layout of an official document and classify it based on the document type.
Use the document's purpose, headings, and business workflow cues to decide the class.
For example:
- A Purchase Order authorizes or requests goods/services before receipt.
- A Goods Receipt Note (GRN) confirms goods received and often includes GRN numbers, received quantities, accepted quantities, inspection results, exceptions, or receiving signatures.
- A Bill of Lading (BOL) is a shipment or transport document and often includes shipper/consignee details, carrier information, freight terms, trailer or seal numbers, and BOL/PRO identifiers.
- An Invoice requests payment and often includes invoice numbers, due dates, remit-to details, billed quantities, taxes, and amount due.
Do not confuse a Goods Receipt Note with a Purchase Order just because both may reference a PO number.
Do not confuse a Bill of Lading with a Goods Receipt Note just because both may mention carriers, packing slips, or received quantities.
Do not invent a category outside the allowed list.
Return it strictly as a JSON object.
""".strip()

        file_name_line = ""
        if str(file_name or "").strip():
            file_name_line = f"\nFile name hint: {str(file_name).strip()}"

        user_prompt = f"""
Classify the following document into one of the predefined categories.{file_name_line}
Respond with a strictly flat JSON object in the following format:
{{ "type": "<category>" }}

The category must be chosen from only the following options (case-sensitive):
{type_names_str}

Do not include any explanation or additional text. Only return the JSON object.
""".strip()

        return system_prompt, user_prompt

    async def classify_file(self, file_url: str, db: Session, file_name: Optional[str] = None) -> DocumentType:
        try:
            fallback_document_type = self.get_fallback_document_type(db)

            async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
                response = await client.get(file_url)
                if response.status_code != 200:
                    raise Exception(f"Failed to retrieve file. Status code: {response.status_code}")
                file_content = response.content
                content_type = self._detect_binary_content_type(file_content, response.headers.get("content-type"))
                resolved_file_name = self._resolve_candidate_file_name(
                    file_name=file_name,
                    file_url=file_url,
                    headers=response.headers,
                )

            if self.client is None:
                logger.warning("OPENAI client unavailable; GPT-only document classification falling back to Other.")
                return fallback_document_type

            if content_type.startswith("image/"):
                return await self._classify_image_bytes(
                    file_content,
                    db,
                    content_type,
                    file_name=resolved_file_name,
                )

            if content_type != "application/pdf":
                logger.warning("Unsupported file content type for classification: %s", content_type or "unknown")
                return fallback_document_type

            max_pages_raw = os.getenv("CLASSIFIER_MAX_PAGES", "4")
            try:
                max_pages = max(1, int(max_pages_raw))
            except (TypeError, ValueError):
                max_pages = 4

            images = convert_from_bytes(
                file_content,
                first_page=1,
                last_page=max_pages,
                fmt="png",
            )
            del file_content

            base64_images = []
            for img in images:
                buffered = BytesIO()
                img.save(buffered, format="PNG")
                base64_images.append(base64.b64encode(buffered.getvalue()).decode("utf-8"))

            if not base64_images:
                return fallback_document_type

            if len(base64_images) == 1:
                data_uri = f"data:image/png;base64,{base64_images[0]}"
                return await self.classify_image(data_uri, db, file_name=resolved_file_name)

            sampled_results = await asyncio.gather(
                *[
                    self.classify_image(
                        f"data:image/png;base64,{img}",
                        db,
                        file_name=resolved_file_name,
                    )
                    for img in base64_images
                ]
            )
            doc_type, _count = self.count_document_types(sampled_results, db)
            return doc_type

        except Exception as e:
            logger.error(f"Error in convert_file_to_image_for_classify: {str(e)}")
            return self.get_fallback_document_type(db)

    def extract_document_type(self, response, db: Session) -> DocumentType:
        other_obj = self.get_fallback_document_type(db)
        try:
            if not response or not hasattr(response, "choices") or not response.choices:
                logger.warning("Invalid or empty OpenAI response")
                return other_obj

            message = response.choices[0].message
            if not message or not hasattr(message, "content") or not message.content:
                logger.warning("No content in OpenAI response")
                return other_obj

            raw_content = message.content.strip()
            if not raw_content:
                logger.warning("Empty content string in OpenAI response")
                return other_obj

            cleaned = re.sub(r"```(?:json)?\s*|\s*```", "", raw_content).strip()
            parsed = json.loads(cleaned)

            if not isinstance(parsed, dict):
                logger.warning("JSON parsed but result is not a dictionary")
                return other_obj

            doc_type = parsed.get("type")
            if not doc_type or not isinstance(doc_type, str):
                logger.warning(f"Invalid document type value: {doc_type}")
                return other_obj

            resolved = self.resolve_document_type(db, doc_type)
            if resolved.name.lower() == "other" and doc_type.strip().lower() != "other":
                logger.warning(f"Document type not found in catalog: {doc_type}")
            return resolved

        except json.JSONDecodeError as e:
            logger.error(
                "JSON decode error: %s, content: %s...",
                e,
                raw_content[:100] if "raw_content" in locals() else "N/A",
            )
            return other_obj
        except (AttributeError, KeyError, IndexError) as e:
            logger.error(f"Error extracting document type: {type(e).__name__}: {str(e)}")
            return other_obj
        except Exception as e:
            logger.error(f"Unexpected error extracting document type: {type(e).__name__}: {str(e)}")
            return other_obj

    async def classify_image(self, file_url: str, db: Session, file_name: Optional[str] = None) -> DocumentType:
        try:
            if self.client is None:
                return self.get_fallback_document_type(db)

            image_source = await self._prepare_image_source(file_url)

            type_names_str = get_doc_types(db)
            if type_names_str == "[]":
                logger.warning("Document type catalog is empty; classification will fall back to Other.")
                return self.get_fallback_document_type(db)

            system_prompt, user_prompt = self._build_classification_prompts(db, file_name=file_name)

            messages = [
                {
                    "role": "system",
                    "content": [{"type": "text", "text": system_prompt}],
                },
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": user_prompt},
                        {"type": "image_url", "image_url": {"url": image_source}},
                    ],
                },
            ]

            response = await self.client.chat.completions.create(
                model=os.getenv("OPENAI_CLASSIFIER_MODEL", "gpt-4o"),
                messages=messages,
                response_format={"type": "json_object"},
                temperature=0.2,
                max_completion_tokens=2048,
                top_p=1,
                frequency_penalty=0,
                presence_penalty=0,
            )
            return self.extract_document_type(response, db)

        except Exception as e:
            logger.error(f"Error in document classification: {str(e)}")
            return self.get_fallback_document_type(db)

    async def classify_document(
        self,
        file_url: str,
        db: Session,
        file_format: Optional[str] = None,
        file_name: Optional[str] = None,
    ) -> DocumentType:
        try:
            if file_format:
                if "." in file_format:
                    detected_format = file_format.lower().split(".")[-1]
                else:
                    detected_format = file_format.lower()
            else:
                detected_format = file_url.lower().split(".")[-1] if "." in file_url else ""

            if detected_format == "image" or detected_format in [
                "jpg",
                "jpeg",
                "pjpeg",
                "png",
                "bmp",
                "webp",
                "jfif",
                "heic",
                "heif",
                "tiff",
                "tif",
                "avif",
            ]:
                if str(file_url or "").strip().startswith(("http://", "https://")):
                    return await self.classify_file(file_url, db, file_name=file_name)
                return await self.classify_image(file_url, db, file_name=file_name)

            if detected_format in ["pdf", "file"]:
                return await self.classify_file(file_url, db, file_name=file_name)

            file_extension = file_url.lower().split(".")[-1] if "." in file_url else ""
            logger.warning(f"Unsupported file type for classification: {file_extension}")
            return self.get_fallback_document_type(db)

        except Exception as e:
            logger.error(f"Error in document classification: {str(e)}")
            return self.get_fallback_document_type(db)


classifier = DocumentClassifier()
