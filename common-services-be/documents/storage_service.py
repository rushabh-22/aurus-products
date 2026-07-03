import mimetypes
import os
import posixpath
import uuid
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlparse

import httpx
from django.utils import timezone
from django.utils.text import slugify


class DocumentStorageError(Exception):
    pass


@dataclass(frozen=True)
class StoredDocumentResult:
    source_file_url: str
    file_url: str
    storage_provider: str
    storage_key: str
    storage_metadata: dict


def _as_bool(value):
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in {"1", "true", "yes", "on"}


def _safe_segment(value, fallback):
    normalized = slugify(str(value or "").strip())
    return normalized or fallback


def get_default_storage_provider():
    return (os.getenv("DOCUMENT_STORAGE_PROVIDER", "passthrough") or "passthrough").strip().lower()


def normalize_storage_provider(provider):
    normalized = (provider or "auto").strip().lower()
    if normalized in {"", "auto"}:
        normalized = get_default_storage_provider()
    if normalized not in {"passthrough", "cloudinary", "azure_blob"}:
        raise DocumentStorageError(f"Unsupported storage provider '{provider}'.")
    return normalized


def build_product_storage_path(*, workspace, product, product_record=None):
    path_segments = [
        "workspaces",
        _safe_segment(getattr(workspace, "slug", "") or getattr(workspace, "name", ""), "workspace"),
        "products",
        _safe_segment(getattr(product, "slug", "") or getattr(product, "name", ""), "product"),
    ]
    if product_record is not None:
        path_segments.extend(
            [
                "records",
                str(getattr(product_record, "id", "") or uuid.uuid4()),
            ]
        )
    return posixpath.join(*path_segments)


class PassthroughStorageBackend:
    provider = "passthrough"

    def store(self, *, source_url, file_name, storage_path):
        return StoredDocumentResult(
            source_file_url=source_url,
            file_url=source_url,
            storage_provider=self.provider,
            storage_key="",
            storage_metadata={
                "storage_path": storage_path,
                "ingested_at": timezone.now().isoformat(),
            },
        )


class CloudinaryStorageBackend:
    provider = "cloudinary"

    def _configure(self):
        try:
            import cloudinary
        except ImportError as exc:
            raise DocumentStorageError("cloudinary package is not installed.") from exc

        cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME", "").strip()
        api_key = os.getenv("CLOUDINARY_API_KEY", "").strip()
        api_secret = os.getenv("CLOUDINARY_API_SECRET", "").strip()
        if not (cloud_name and api_key and api_secret):
            raise DocumentStorageError(
                "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
            )

        cloudinary.config(
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
            secure=True,
        )
        return cloudinary

    def store(self, *, source_url, file_name, storage_path):
        self._configure()
        try:
            import cloudinary.uploader
        except ImportError as exc:
            raise DocumentStorageError("cloudinary uploader is not available.") from exc

        folder_root = (os.getenv("CLOUDINARY_FOLDER", "dokrunch") or "dokrunch").strip().strip("/")
        folder = posixpath.join(folder_root, storage_path)
        upload_result = cloudinary.uploader.upload(
            source_url,
            folder=folder,
            resource_type="auto",
            use_filename=True,
            unique_filename=True,
            overwrite=False,
        )
        secure_url = upload_result.get("secure_url") or upload_result.get("url")
        if not secure_url:
            raise DocumentStorageError("Cloudinary did not return a file URL.")

        return StoredDocumentResult(
            source_file_url=source_url,
            file_url=secure_url,
            storage_provider=self.provider,
            storage_key=upload_result.get("public_id", ""),
            storage_metadata={
                "storage_path": storage_path,
                "asset_id": upload_result.get("asset_id"),
                "version": upload_result.get("version"),
                "resource_type": upload_result.get("resource_type"),
                "format": upload_result.get("format"),
                "ingested_at": timezone.now().isoformat(),
            },
        )


class AzureBlobStorageBackend:
    provider = "azure_blob"

    def _get_blob_service_client(self):
        try:
            from azure.storage.blob import BlobServiceClient
        except ImportError as exc:
            raise DocumentStorageError("azure-storage-blob package is not installed.") from exc

        connection_string = os.getenv("AZURE_BLOB_CONNECTION_STRING", "").strip()
        account_url = os.getenv("AZURE_BLOB_ACCOUNT_URL", "").strip()
        account_key = os.getenv("AZURE_BLOB_ACCOUNT_KEY", "").strip()

        if connection_string:
            return BlobServiceClient.from_connection_string(connection_string)
        if account_url and account_key:
            return BlobServiceClient(account_url=account_url, credential=account_key)
        raise DocumentStorageError(
            "Azure Blob storage is not configured. Set AZURE_BLOB_CONNECTION_STRING or AZURE_BLOB_ACCOUNT_URL/AZURE_BLOB_ACCOUNT_KEY."
        )

    def _download_source(self, source_url):
        with httpx.Client(timeout=60.0, follow_redirects=True) as client:
            response = client.get(source_url)
            response.raise_for_status()
            return response.content, response.headers.get("content-type", "")

    def _build_blob_name(self, file_name, storage_path):
        file_extension = Path(urlparse(file_name).path).suffix or Path(file_name).suffix or ""
        file_stem = Path(file_name).stem or "document"
        safe_name = _safe_segment(file_stem, "document")
        return posixpath.join(storage_path, f"{safe_name}-{uuid.uuid4().hex}{file_extension}")

    def _build_blob_url(self, blob_client, *, container_name, blob_name):
        generate_sas = _as_bool(os.getenv("AZURE_BLOB_GENERATE_SAS_URL", "false"))
        if not generate_sas:
            return blob_client.url

        try:
            from azure.storage.blob import BlobSasPermissions, generate_blob_sas
        except ImportError as exc:
            raise DocumentStorageError("azure-storage-blob package does not support SAS generation.") from exc

        account_key = os.getenv("AZURE_BLOB_ACCOUNT_KEY", "").strip()
        account_name = getattr(blob_client, "account_name", None)
        if not account_name:
            parsed = urlparse(blob_client.url)
            account_name = parsed.netloc.split(".")[0]
        if not (account_name and account_key):
            raise DocumentStorageError(
                "Azure Blob SAS URL generation requires AZURE_BLOB_ACCOUNT_KEY and a resolvable account name."
            )

        try:
            expiry_minutes = int(os.getenv("AZURE_BLOB_SAS_EXPIRY_MINUTES", "60"))
        except ValueError:
            expiry_minutes = 60
        token = generate_blob_sas(
            account_name=account_name,
            container_name=container_name,
            blob_name=blob_name,
            account_key=account_key,
            permission=BlobSasPermissions(read=True),
            expiry=timezone.now() + timedelta(minutes=expiry_minutes),
        )
        return f"{blob_client.url}?{token}"

    def store(self, *, source_url, file_name, storage_path):
        try:
            from azure.storage.blob import ContentSettings
        except ImportError as exc:
            raise DocumentStorageError("azure-storage-blob package is not installed.") from exc

        container_name = (os.getenv("AZURE_BLOB_CONTAINER_NAME", "") or "").strip()
        if not container_name:
            raise DocumentStorageError("Set AZURE_BLOB_CONTAINER_NAME to use Azure Blob storage.")

        blob_service_client = self._get_blob_service_client()
        blob_name = self._build_blob_name(file_name, storage_path)
        blob_client = blob_service_client.get_blob_client(container=container_name, blob=blob_name)

        file_bytes, content_type = self._download_source(source_url)
        guessed_content_type = content_type or mimetypes.guess_type(file_name)[0] or "application/octet-stream"
        blob_client.upload_blob(
            file_bytes,
            overwrite=True,
            content_settings=ContentSettings(content_type=guessed_content_type),
        )
        resolved_url = self._build_blob_url(
            blob_client,
            container_name=container_name,
            blob_name=blob_name,
        )

        return StoredDocumentResult(
            source_file_url=source_url,
            file_url=resolved_url,
            storage_provider=self.provider,
            storage_key=blob_name,
            storage_metadata={
                "storage_path": storage_path,
                "container": container_name,
                "content_type": guessed_content_type,
                "ingested_at": timezone.now().isoformat(),
            },
        )


def get_storage_backend(provider_name):
    provider = normalize_storage_provider(provider_name)
    if provider == "cloudinary":
        return CloudinaryStorageBackend()
    if provider == "azure_blob":
        return AzureBlobStorageBackend()
    return PassthroughStorageBackend()


def store_document_source(*, source_url, file_name, storage_provider="auto", storage_path=""):
    backend = get_storage_backend(storage_provider)
    return backend.store(
        source_url=source_url,
        file_name=file_name,
        storage_path=storage_path,
    )
