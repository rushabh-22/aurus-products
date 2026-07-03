SOURCE_UPLOAD = "upload"
SOURCE_GOOGLE_DRIVE = "google_drive"
SOURCE_EMAIL = "email"
SOURCE_SHAREPOINT = "sharepoint"
SOURCE_BOX = "box"
SOURCE_ONEDRIVE = "onedrive"
SOURCE_EDI = "edi"
SOURCE_API_HOOK = "api_hook"
SOURCE_ORACLE_ERP = "oracle_erp"
SOURCE_SAP_ARIBA = "sap_ariba"
SOURCE_NETSUITE = "netsuite"
SOURCE_COUPA = "coupa"

SOURCE_CHOICES = (
    SOURCE_UPLOAD,
    SOURCE_GOOGLE_DRIVE,
    SOURCE_EMAIL,
    SOURCE_SHAREPOINT,
    SOURCE_BOX,
    SOURCE_ONEDRIVE,
    SOURCE_EDI,
    SOURCE_API_HOOK,
    SOURCE_ORACLE_ERP,
    SOURCE_SAP_ARIBA,
    SOURCE_NETSUITE,
    SOURCE_COUPA,
)

SOURCE_CATALOG = (
    {"key": SOURCE_UPLOAD, "label": "Upload"},
    {"key": SOURCE_EMAIL, "label": "Email"},
    {"key": SOURCE_GOOGLE_DRIVE, "label": "Google Drive"},
    {"key": SOURCE_SHAREPOINT, "label": "SharePoint"},
    {"key": SOURCE_BOX, "label": "Box"},
    {"key": SOURCE_ONEDRIVE, "label": "OneDrive"},
    {"key": SOURCE_EDI, "label": "EDI / AS2"},
    {"key": SOURCE_API_HOOK, "label": "API / Hook"},
    {"key": SOURCE_ORACLE_ERP, "label": "Oracle ERP"},
    {"key": SOURCE_SAP_ARIBA, "label": "SAP Ariba"},
    {"key": SOURCE_NETSUITE, "label": "NetSuite"},
    {"key": SOURCE_COUPA, "label": "Coupa"},
)

TERMINAL_DOCUMENT_STATUSES = {"completed", "error", "quarantined"}
