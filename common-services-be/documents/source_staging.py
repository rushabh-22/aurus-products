import json
import os
import socket
import uuid
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

from django.conf import settings


SOURCE_STAGING_ROOT = Path(
    os.getenv("DOCUMENT_SOURCE_STAGING_ROOT", "/tmp/dokrunch-document-source-staging")
).resolve()


def _safe_name(file_name):
    return str(file_name or "document.bin").replace("/", "-").replace("\\", "-")


@lru_cache(maxsize=1)
def _backend_service_is_resolvable():
    try:
        socket.gethostbyname("backend")
        return True
    except OSError:
        return False


def _resolve_backend_origin(value):
    parsed = urlparse(str(value or "").strip())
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


def stage_source_file(*, file_name, content_bytes, content_type):
    SOURCE_STAGING_ROOT.mkdir(parents=True, exist_ok=True)
    staged_id = uuid.uuid4().hex
    payload_path = SOURCE_STAGING_ROOT / staged_id
    metadata_path = SOURCE_STAGING_ROOT / f"{staged_id}.json"

    payload_path.write_bytes(content_bytes)
    metadata_path.write_text(
        json.dumps(
            {
                "file_name": _safe_name(file_name),
                "content_type": content_type or "application/octet-stream",
                "path": str(payload_path),
            }
        ),
        encoding="utf-8",
    )
    return staged_id


def build_staged_file_url(request, staged_id):
    base_url = _resolve_backend_origin(getattr(settings, "DOKRUNCH_BACKEND_URL", "").strip())
    relative_path = f"/api/documents/staged-files/{staged_id}/"
    if base_url:
        return f"{base_url.rstrip('/')}{relative_path}"
    return request.build_absolute_uri(relative_path)


def read_staged_file(staged_id):
    metadata_path = SOURCE_STAGING_ROOT / f"{staged_id}.json"
    if not metadata_path.exists():
        raise FileNotFoundError(staged_id)

    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    payload_path = Path(metadata["path"])
    if not payload_path.exists():
        raise FileNotFoundError(staged_id)
    return metadata, payload_path.read_bytes()
