from .base import *  # noqa: F403

SECRET_KEY = "test-only-secret-key"  # noqa: S105  # nosec B105 -- test-only setting
ALLOWED_HOSTS = ["testserver"]
# Tests run against PostgreSQL with the same pooled connection settings as production, so a
# database configuration that Django or PostgreSQL rejects fails in tests and CI first.
# Locally, start the database with `docker compose up -d --wait postgres`.
DATABASES["default"]["PASSWORD"] = DATABASES["default"]["PASSWORD"] or "app"  # noqa: F405
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
# @praxis:settings
