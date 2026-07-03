from typing import Any, Optional
import os

from pydantic import field_validator
from pydantic_settings import BaseSettings
from dotenv import load_dotenv

load_dotenv()


def _parse_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    normalized = str(value or "").strip().lower()
    if normalized in {"1", "true", "yes", "on", "debug", "development", "dev"}:
        return True
    if normalized in {"0", "false", "no", "off", "release", "production", "prod"}:
        return False
    return False


class Settings(BaseSettings):
    
    # Production settings
    DEBUG: bool = False
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "production")

    DOKRUNCH_BACKEND_URL: str = os.getenv(
        "DOKRUNCH_PLATFORM_BACKEND_URL",
        os.getenv("DOKRUNCH_BACKEND_URL", "http://localhost:8000"),
    )

    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL")
    
    # API Settings
    API_V1_STR: str = "/api/v1"
    PROJECT_NAME: str = "Document Processing Service"
    API_KEY: Optional[str] = os.getenv("API_KEY")
    AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT: Optional[str] = os.getenv("AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT")
    AZURE_DOCUMENT_INTELLIGENCE_KEY: Optional[str] = os.getenv("AZURE_DOCUMENT_INTELLIGENCE_KEY")
    AZURE_FORM_RECOGNIZER_ENDPOINT: Optional[str] = os.getenv("AZURE_FORM_RECOGNIZER_ENDPOINT")
    AZURE_FORM_RECOGNIZER_KEY: Optional[str] = os.getenv("AZURE_FORM_RECOGNIZER_KEY")
    
    # CORS
    ALLOWED_ORIGINS: list = [
        "http://localhost:3000",
        "http://localhost:8000",
        "https://dokrunch-doc-extract-production.up.railway.app",
        "https://dokrunch-doc-extract-staging.up.railway.app",
        "https://docanalysis-production.up.railway.app",
        "https://docanalysis-staging.up.railway.app",
        "https://dokrunch-frontend-production.up.railway.app",
        "https://dokrunch-frontend-staging.up.railway.app",
        "http://myloanapp.aurus.ai", # DoKrunch Frontend Production
        "https://myloan-stg.aurus.ai", # DoKrunch Frontend Staging
        "http://app.aurus.ai", # Client Admin,
        "https://try.myloan.aurus.ai", # Client User
        # Add your production URLs
    ]

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug(cls, value: Any) -> bool:
        return _parse_bool(value)

    @property
    def azure_endpoint(self) -> str:
        return (
            self.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT
            or self.AZURE_FORM_RECOGNIZER_ENDPOINT
            or ""
        )

    @property
    def azure_key(self) -> str:
        return (
            self.AZURE_DOCUMENT_INTELLIGENCE_KEY
            or self.AZURE_FORM_RECOGNIZER_KEY
            or ""
        )

    @property
    def azure_configured(self) -> bool:
        return bool(self.azure_endpoint and self.azure_key)
    
    class Config:
        case_sensitive = True

settings = Settings()
