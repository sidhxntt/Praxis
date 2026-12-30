"""Settings shared by every environment: the project's own, with what Praxis's code reads.

The environment is the last part of DJANGO_SETTINGS_MODULE; the old name, shed.settings, is production.
Capabilities add their apps, middleware and settings at the @praxis: anchors below.
"""

import os
from pathlib import Path

import environ

from core import config as app_config

# @praxis:imports

BASE_DIR = Path(__file__).resolve().parents[2]
env = environ.Env()
_NAME = os.environ.get("DJANGO_SETTINGS_MODULE", "").rsplit(".", 1)[-1]
ENVIRONMENT = _NAME if _NAME in ("development", "test") else "production"
APP_CONFIG = app_config.load_config(os.environ, ENVIRONMENT)

SECRET_KEY = env("SECRET_KEY", default="insecure-only-for-development")
DEBUG = env.bool("DEBUG", default=False)
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS", default=["localhost", "127.0.0.1", "testserver"])

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework.authtoken",
    "django_filters",
    "drf_spectacular",
    "core",
    "modules.members",
    "modules.catalog",
    "modules.loans",
    # @praxis:installed-apps
]

# The project's own, in its order. Praxis's limits and headers are a decision of its own (docs/decisions).
MIDDLEWARE = [
    # @praxis:middleware-before
    "core.http.health.HealthProbeMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    # @praxis:middleware
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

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
            ],
        },
    },
]

DATABASES = {"default": env.db("DATABASE_URL")}
DATABASES["default"]["ATOMIC_REQUESTS"] = True

AUTH_USER_MODEL = "members.User"
AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 10},
    },
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Europe/Paris"
USE_TZ = True
STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.TokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PAGINATION_CLASS": "core.http.pages.Pages",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "config.errors.exception_handler",
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
}

LATE_FEE_CENTS = env.int("LATE_FEE_CENTS", default=150)

SPECTACULAR_SETTINGS = {
    "TITLE": "shed API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "SERVERS": [{"url": "http://localhost:8000", "description": "Local development"}],
}

# @praxis:settings
