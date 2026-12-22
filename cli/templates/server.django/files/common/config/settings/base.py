"""Settings shared by every environment, built from the typed configuration.

The environment is the last part of DJANGO_SETTINGS_MODULE (development, test, production).
``core.config.load_config`` reads and validates every variable once; a missing or invalid one
stops the process with its name, and production refuses unsafe values. Capabilities add their
apps, middleware and settings at the @praxis: anchors below.
"""

import os
from pathlib import Path

from core import config as app_config
from core.platform.database import database_settings
from core.platform.logging import logging_settings

# @praxis:imports

BASE_DIR = Path(__file__).resolve().parents[2]
ENVIRONMENT = os.environ.get("DJANGO_SETTINGS_MODULE", "config.settings.production").rsplit(".", 1)[-1]
APP_CONFIG = app_config.load_config(os.environ, ENVIRONMENT)

SECRET_KEY = APP_CONFIG.secret_key
DEBUG = APP_CONFIG.debug
ALLOWED_HOSTS = APP_CONFIG.allowed_hosts
# /api/v1/health/live/ is not /api/v1/health/live: paths match exactly on every stack.
APPEND_SLASH = False

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "corsheaders",
    "core",
    # @praxis:installed-apps
]
# The order is the contract (core/http/middleware.py): health probes first, then request ID,
# access log, security headers, CORS, rate limits and the body limit, Django's own middleware,
# Idempotency-Key, then capability middleware.
MIDDLEWARE = [
    # @praxis:middleware-before
    "core.http.health.HealthProbeMiddleware",
    "core.http.middleware.RequestIdMiddleware",
    "core.http.middleware.AccessLogMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "core.http.middleware.SecurityHeadersMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "core.http.middleware.RateLimitMiddleware",
    "core.http.middleware.BodyLimitMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "core.http.middleware.IdempotencyMiddleware",
    # @praxis:middleware
]
ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"
DATABASES = {"default": database_settings(APP_CONFIG.database)}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
DATA_UPLOAD_MAX_MEMORY_SIZE = APP_CONFIG.body_limit_bytes
FILE_UPLOAD_MAX_MEMORY_SIZE = APP_CONFIG.body_limit_bytes
CACHES: dict[str, dict[str, object]] = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

REST_FRAMEWORK = {
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "EXCEPTION_HANDLER": "core.http.errors.api_exception_handler",
    # Rate limits are middleware (RATE_LIMIT_*, AUTH_RATE_LIMIT_*), shared with the non-DRF routes.
    "DEFAULT_THROTTLE_CLASSES": [],
}
# openapi/openapi.yaml is generated from these settings and the views: `pdm run schema` rewrites
# it and `pdm run schema-check` (CI, praxiflow verify) fails when the committed file is out of date.
SPECTACULAR_SETTINGS = {
    "TITLE": "{{projectName}} API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "SERVERS": [{"url": "http://localhost:{{backendPort}}", "description": "Local development"}],
}
LOGGING = logging_settings(APP_CONFIG.log_level, "{{projectName}}-api")

# CORS: an explicit allow-list (CORS_ORIGIN); empty means same-origin only. "*" is refused in production.
CORS_ALLOWED_ORIGINS = [origin for origin in APP_CONFIG.cors_origins if origin != "*"]
CORS_ALLOW_ALL_ORIGINS = "*" in APP_CONFIG.cors_origins
CORS_ALLOW_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]
CORS_ALLOW_HEADERS = ["authorization", "content-type", "idempotency-key", "x-request-id"]
CORS_EXPOSE_HEADERS = ["X-Request-ID", "Idempotent-Replayed", "RateLimit", "RateLimit-Policy", "Retry-After"]
CORS_PREFLIGHT_MAX_AGE = 600

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "no-referrer"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# @praxis:settings
