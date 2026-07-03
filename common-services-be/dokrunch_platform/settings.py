from datetime import timedelta
from pathlib import Path
import os
from urllib.parse import urlparse

from corsheaders.defaults import default_headers


BASE_DIR = Path(__file__).resolve().parent.parent


def _normalize_origin(value):
    if not value:
        return ""
    parsed = urlparse(str(value).strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}"


def _unique(values):
    seen = set()
    ordered = []
    for value in values:
        if not value or value in seen:
            continue
        ordered.append(value)
        seen.add(value)
    return ordered


def _origin_variants(origin):
    normalized_origin = _normalize_origin(origin)
    if not normalized_origin:
        return []

    parsed = urlparse(normalized_origin)
    hostname = parsed.hostname or ""
    port = f":{parsed.port}" if parsed.port else ""
    variants = [normalized_origin]
    if hostname in {"localhost", "127.0.0.1"}:
        alternate_host = "127.0.0.1" if hostname == "localhost" else "localhost"
        variants.append(f"{parsed.scheme}://{alternate_host}{port}")
    return _unique(variants)


def _candidate_frontend_origins():
    candidates = []
    raw_cors_origins = os.getenv("CORS_ALLOWED_ORIGINS", "")
    candidates.extend(raw_cors_origins.split(","))
    candidates.extend(
        [
            os.getenv("PLATFORM_APP_ORIGIN", ""),
            os.getenv("NEXT_PUBLIC_APP_ORIGIN", ""),
            os.getenv("REF_BASE_URL", ""),
        ]
    )

    frontend_ports = {"3000", "3002", os.getenv("FRONTEND_HOST_PORT", "").strip()}
    for port in frontend_ports:
        if not port.isdigit():
            continue
        candidates.append(f"http://localhost:{port}")
        candidates.append(f"http://127.0.0.1:{port}")

    resolved_origins = []
    for candidate in candidates:
        resolved_origins.extend(_origin_variants(candidate))
    return _unique(resolved_origins)

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "dokrunch-platform-dev-secret-key")
DEBUG = os.getenv("DEBUG", "False") == "True"

raw_allowed_hosts = os.getenv("ALLOWED_HOSTS", "*")
ALLOWED_HOSTS = [host.strip() for host in raw_allowed_hosts.split(",") if host.strip()] or ["*"]

AUTH_USER_MODEL = "accounts.CustomUser"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "channels",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "accounts.apps.AccountsConfig",
    "companies.apps.CompaniesConfig",
    "workspaces.apps.WorkspacesConfig",
    "products.apps.ProductsConfig",
    "products.modules.loan.apps.LoanProductConfig",
    "products.modules.nexus.apps.NexusProductConfig",
    "products.modules.supply.apps.SupplyProductConfig",
    "notifications.apps.NotificationsConfig",
    "documents.apps.DocumentsConfig",
    "billing.apps.BillingConfig",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "accounts.request_context.CurrentPlatformContextMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "dokrunch_platform.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    }
]

WSGI_APPLICATION = "dokrunch_platform.wsgi.application"
ASGI_APPLICATION = "dokrunch_platform.asgi.application"

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if DATABASE_URL:
    try:
        import dj_database_url
    except ImportError:
        dj_database_url = None

    if dj_database_url is not None:
        DATABASES = {
            "default": dj_database_url.parse(
                DATABASE_URL,
                conn_max_age=600,
                engine="django.db.backends.postgresql",
            )
        }
    else:
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": BASE_DIR / "db.sqlite3",
            }
        }
else:
    db_name = os.getenv("DB_NAME")
    if db_name:
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.postgresql",
                "NAME": db_name,
                "USER": os.getenv("DB_USER"),
                "PASSWORD": os.getenv("DB_PASSWORD"),
                "HOST": os.getenv("DB_HOST", "localhost"),
                "PORT": os.getenv("DB_PORT", "5432"),
            }
        }
    else:
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": BASE_DIR / "db.sqlite3",
            }
        }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

AUTHENTICATION_BACKENDS = [
    "accounts.backends.EmailBackend",
    "django.contrib.auth.backends.ModelBackend",
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=12),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
}

LANGUAGE_CODE = "en-us"
TIME_ZONE = os.getenv("TIME_ZONE", "UTC")
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"] if (BASE_DIR / "static").exists() else []
STORAGES = {
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    }
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

FASTAPI_SERVICE_URL = os.getenv(
    "FASTAPI_SERVICE_URL",
    "http://localhost:8001/api/v1/documents",
).rstrip("/")
FASTAPI_AUTH_TOKEN = os.getenv("FASTAPI_AUTH_TOKEN", "").strip()
DOKRUNCH_BACKEND_URL = _normalize_origin(
    os.getenv("DOKRUNCH_BACKEND_URL", "").strip() or os.getenv("NEXT_PUBLIC_API_URL", "").strip()
)
PLATFORM_APP_ORIGIN = _normalize_origin(
    os.getenv("PLATFORM_APP_ORIGIN", "").strip() or os.getenv("NEXT_PUBLIC_APP_ORIGIN", "").strip()
)
GOOGLE_DRIVE_CLIENT_ID = os.getenv("GOOGLE_DRIVE_CLIENT_ID", "").strip()
GOOGLE_DRIVE_CLIENT_SECRET = os.getenv("GOOGLE_DRIVE_CLIENT_SECRET", "").strip()

CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://redis:6379/0")
CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", CELERY_BROKER_URL)
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_TIMEZONE = TIME_ZONE

CHANNEL_LAYERS_REDIS_URL = os.getenv("CHANNEL_LAYERS_REDIS_URL", "").strip()
if CHANNEL_LAYERS_REDIS_URL:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [CHANNEL_LAYERS_REDIS_URL]},
        }
    }
else:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }

CORS_ALLOW_ALL_ORIGINS = os.getenv("CORS_ALLOW_ALL_ORIGINS", "True") == "True"
CORS_ALLOWED_ORIGINS = _candidate_frontend_origins()
CSRF_TRUSTED_ORIGINS = list(CORS_ALLOWED_ORIGINS)
CORS_ALLOW_HEADERS = list(default_headers) + [
    "x-workspace-id",
    "x-product-slug",
    "x-access-mode",
    "x-role-name",
    "x-csrftoken",
]

# CSRF and Cookie Security Settings
if DEBUG:
    # Development: Allow HTTP cookies (for localhost development)
    CSRF_COOKIE_SECURE = False
    SESSION_COOKIE_SECURE = False
    CSRF_COOKIE_HTTPONLY = False  # Allow JavaScript to read CSRF token
    SESSION_COOKIE_HTTPONLY = True  # Don't allow JavaScript access to session cookie
else:
    # Production: Enforce HTTPS and security
    CSRF_COOKIE_SECURE = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_HTTPONLY = False  # Still allow JS to read CSRF token
    SESSION_COOKIE_HTTPONLY = True

# CSRF cookie settings (common for both dev and prod)
CSRF_COOKIE_SAMESITE = "Lax"  # Allow CSRF token in cross-site requests from <a> tags
SESSION_COOKIE_SAMESITE = "Lax"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "%(asctime)s %(levelname)s %(name)s %(message)s",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        }
    },
    "loggers": {
        "dokrunch_platform": {
            "handlers": ["console"],
            "level": "DEBUG" if DEBUG else "INFO",
            "propagate": False,
        }
    },
}
