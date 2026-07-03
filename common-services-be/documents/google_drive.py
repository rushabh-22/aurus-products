from datetime import timedelta
from urllib.parse import urlencode

import httpx
from django.conf import settings
from django.core import signing
from django.db.models import Q
from django.utils import timezone

from .constants import SOURCE_GOOGLE_DRIVE
from .models import DocumentSourceConnection, UploadedDocument


GOOGLE_DRIVE_STATE_SALT = "documents.google_drive.state"
GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
GOOGLE_DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files"
GOOGLE_DRIVE_FILE_URL = "https://www.googleapis.com/drive/v3/files/{file_id}"
GOOGLE_DRIVE_SCOPES = [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/drive.readonly",
]
SUPPORTED_DRIVE_MIME_PREFIXES = ("image/",)
SUPPORTED_DRIVE_MIME_TYPES = {
    "application/pdf",
    "application/json",
    "application/xml",
    "text/xml",
    "text/plain",
    "application/edi-x12",
    "application/octet-stream",
}
SUPPORTED_DRIVE_EXTENSIONS = (
    ".pdf",
    ".png",
    ".jpg",
    ".jpeg",
    ".tif",
    ".tiff",
    ".bmp",
    ".webp",
    ".xml",
    ".json",
    ".edi",
    ".txt",
)


class GoogleDriveError(Exception):
    def __init__(self, detail, *, status_code=400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def is_google_drive_configured():
    return bool(
        getattr(settings, "GOOGLE_DRIVE_CLIENT_ID", "").strip()
        and getattr(settings, "GOOGLE_DRIVE_CLIENT_SECRET", "").strip()
    )


def build_google_drive_redirect_uri(request):
    return request.build_absolute_uri("/api/documents/sources/google-drive/callback/")


def dump_google_drive_state(payload):
    return signing.dumps(payload, salt=GOOGLE_DRIVE_STATE_SALT)


def load_google_drive_state(value, *, max_age=600):
    return signing.loads(value, salt=GOOGLE_DRIVE_STATE_SALT, max_age=max_age)


def build_google_drive_authorize_url(request, *, workspace_id, product_slug, user_id, origin="", folder_id=""):
    if not is_google_drive_configured():
        raise GoogleDriveError("Google Drive OAuth is not configured.", status_code=503)

    state = dump_google_drive_state(
        {
            "workspace_id": str(workspace_id),
            "product_slug": str(product_slug),
            "user_id": str(user_id),
            "origin": str(origin or "").strip(),
            "folder_id": str(folder_id or "").strip(),
        }
    )
    params = {
        "client_id": settings.GOOGLE_DRIVE_CLIENT_ID,
        "redirect_uri": build_google_drive_redirect_uri(request),
        "response_type": "code",
        "scope": " ".join(GOOGLE_DRIVE_SCOPES),
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def _token_payload_base(*, redirect_uri):
    return {
        "client_id": settings.GOOGLE_DRIVE_CLIENT_ID,
        "client_secret": settings.GOOGLE_DRIVE_CLIENT_SECRET,
        "redirect_uri": redirect_uri,
    }


def exchange_google_drive_code(*, request, code):
    payload = _token_payload_base(redirect_uri=build_google_drive_redirect_uri(request))
    payload.update(
        {
            "code": code,
            "grant_type": "authorization_code",
        }
    )
    try:
        response = httpx.post(GOOGLE_TOKEN_URL, data=payload, timeout=30.0)
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise GoogleDriveError("Unable to exchange Google Drive authorization code.", status_code=502) from exc
    return response.json()


def refresh_google_drive_token(connection):
    refresh_token = connection.get_refresh_token()
    if not refresh_token:
        raise GoogleDriveError("Google Drive connection requires re-authentication.", status_code=409)

    payload = _token_payload_base(redirect_uri="")
    payload.update(
        {
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }
    )
    try:
        response = httpx.post(GOOGLE_TOKEN_URL, data=payload, timeout=30.0)
        response.raise_for_status()
    except httpx.HTTPError as exc:
        connection.status = "needs_reauth"
        connection.last_error = "token_refresh_failed"
        connection.save(update_fields=["status", "last_error", "updated_at"])
        raise GoogleDriveError("Unable to refresh Google Drive access token.", status_code=502) from exc

    token_data = response.json()
    connection.set_access_token(token_data.get("access_token") or "")
    expires_in = int(token_data.get("expires_in") or 3600)
    connection.token_expires_at = timezone.now() + timedelta(seconds=max(expires_in - 60, 0))
    connection.status = "active"
    connection.last_error = ""
    connection.save(
        update_fields=[
            "access_token_encrypted",
            "token_expires_at",
            "status",
            "last_error",
            "updated_at",
        ]
    )
    return connection.get_access_token()


def ensure_google_drive_access_token(connection):
    if not is_google_drive_configured():
        raise GoogleDriveError("Google Drive OAuth is not configured.", status_code=503)

    access_token = connection.get_access_token()
    if access_token and connection.token_expires_at and connection.token_expires_at > timezone.now():
        return access_token
    return refresh_google_drive_token(connection)


def get_google_drive_connection(*, workspace, product):
    return DocumentSourceConnection.objects.filter(
        workspace=workspace,
        product=product,
        provider=SOURCE_GOOGLE_DRIVE,
    ).first()


def upsert_google_drive_connection(
    *,
    workspace,
    product,
    user,
    token_data,
    external_account_email="",
    external_account_id="",
    folder_id="",
):
    connection, _ = DocumentSourceConnection.objects.get_or_create(
        workspace=workspace,
        product=product,
        provider=SOURCE_GOOGLE_DRIVE,
        defaults={"created_by": user},
    )
    connection.created_by = connection.created_by or user
    connection.status = "active"
    connection.external_account_email = external_account_email or connection.external_account_email
    connection.external_account_id = external_account_id or connection.external_account_id
    connection.last_error = ""
    access_token = token_data.get("access_token") or ""
    refresh_token = token_data.get("refresh_token") or ""
    if access_token:
        connection.set_access_token(access_token)
    if refresh_token:
        connection.set_refresh_token(refresh_token)
    expires_in = int(token_data.get("expires_in") or 3600)
    connection.token_expires_at = timezone.now() + timedelta(seconds=max(expires_in - 60, 0))
    config = dict(connection.config or {})
    if folder_id:
        config["folder_id"] = folder_id
    connection.config = config
    connection.save()
    return connection


def fetch_google_account_profile(access_token):
    headers = {"Authorization": f"Bearer {access_token}"}
    try:
        response = httpx.get(GOOGLE_USERINFO_URL, headers=headers, timeout=30.0)
        response.raise_for_status()
    except httpx.HTTPError:
        return {}
    return response.json() or {}


def _request_google_drive(connection, *, method, url, params=None):
    access_token = ensure_google_drive_access_token(connection)
    headers = {"Authorization": f"Bearer {access_token}"}
    try:
        response = httpx.request(method, url, headers=headers, params=params, timeout=60.0)
        if response.status_code == 401:
            access_token = refresh_google_drive_token(connection)
            headers["Authorization"] = f"Bearer {access_token}"
            response = httpx.request(method, url, headers=headers, params=params, timeout=60.0)
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise GoogleDriveError("Google Drive request failed.", status_code=502) from exc
    return response


def _is_supported_drive_file(item):
    mime_type = str(item.get("mimeType") or "").strip().lower()
    name = str(item.get("name") or "").strip().lower()
    if mime_type.startswith(SUPPORTED_DRIVE_MIME_PREFIXES):
        return True
    if mime_type in SUPPORTED_DRIVE_MIME_TYPES:
        return True
    return name.endswith(SUPPORTED_DRIVE_EXTENSIONS)


def get_google_drive_folder_metadata(connection, folder_id):
    resolved_folder_id = str(folder_id or "root").strip() or "root"
    if resolved_folder_id == "root":
        return {
            "folder_id": "root",
            "folder_name": "My Drive",
            "parent_folder_id": "",
        }

    response = _request_google_drive(
        connection,
        method="GET",
        url=GOOGLE_DRIVE_FILE_URL.format(file_id=resolved_folder_id),
        params={"fields": "id,name,parents"},
    )
    payload = response.json() or {}
    parents = payload.get("parents") or []
    return {
        "folder_id": payload.get("id") or resolved_folder_id,
        "folder_name": payload.get("name") or resolved_folder_id,
        "parent_folder_id": str(parents[0] or "").strip() if parents else "",
    }


def list_google_drive_files(*, connection, product_access, folder_id=""):
    resolved_folder_id = str(folder_id or (connection.config or {}).get("folder_id") or "root").strip() or "root"
    q_parts = [
        f"'{resolved_folder_id}' in parents",
        "trashed = false",
    ]
    fields = "nextPageToken, files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink,iconLink,parents)"

    page_token = ""
    items = []
    while True:
        params = {
            "q": " and ".join(q_parts),
            "fields": fields,
            "pageSize": 100,
            "supportsAllDrives": "true",
            "includeItemsFromAllDrives": "true",
            "orderBy": "folder,name_natural",
        }
        if page_token:
            params["pageToken"] = page_token
        response = _request_google_drive(connection, method="GET", url=GOOGLE_DRIVE_FILES_URL, params=params)
        payload = response.json() or {}
        items.extend(payload.get("files") or [])
        page_token = payload.get("nextPageToken") or ""
        if not page_token:
            break

    folders = []
    raw_files = []
    for item in items:
        mime_type = str(item.get("mimeType") or "").strip().lower()
        if mime_type == "application/vnd.google-apps.folder":
            folders.append(
                {
                    "id": item.get("id"),
                    "name": item.get("name") or "",
                    "created_time": item.get("createdTime"),
                    "modified_time": item.get("modifiedTime"),
                    "icon_link": item.get("iconLink") or "",
                }
            )
            continue
        raw_files.append(item)

    eligible_files = [item for item in raw_files if _is_supported_drive_file(item)]
    external_ids = [item.get("id") for item in eligible_files if item.get("id")]
    synced_ids = set(
        UploadedDocument.objects.filter(
            workspace=product_access.workspace,
            source_system=SOURCE_GOOGLE_DRIVE,
            external_source_id__in=external_ids,
        )
        .filter(
            Q(product_record__product=product_access.product)
            | Q(task__product=product_access.product)
        )
        .values_list("external_source_id", flat=True)
    )

    filtered_files = []
    for item in eligible_files:
        if item.get("id") in synced_ids:
            continue
        filtered_files.append(
            {
                "id": item.get("id"),
                "name": item.get("name") or "",
                "mime_type": item.get("mimeType") or "",
                "size": int(item.get("size") or 0),
                "created_time": item.get("createdTime"),
                "modified_time": item.get("modifiedTime"),
                "web_view_link": item.get("webViewLink") or "",
                "icon_link": item.get("iconLink") or "",
            }
        )

    current_folder = get_google_drive_folder_metadata(connection, resolved_folder_id)
    config = dict(connection.config or {})
    config.update(
        {
            "folder_id": current_folder["folder_id"],
            "folder_name": current_folder["folder_name"],
        }
    )
    connection.config = config
    connection.save(update_fields=["config", "updated_at"])

    return {
        "folder_id": current_folder["folder_id"],
        "folder_name": current_folder["folder_name"],
        "parent_folder_id": current_folder["parent_folder_id"],
        "folders": folders,
        "files": filtered_files,
        "file_count": len(filtered_files),
    }


def download_google_drive_file(*, connection, file_id):
    response = _request_google_drive(
        connection,
        method="GET",
        url=GOOGLE_DRIVE_FILE_URL.format(file_id=file_id),
        params={"alt": "media", "supportsAllDrives": "true"},
    )
    return response.content, response.headers.get("content-type", "application/octet-stream")
