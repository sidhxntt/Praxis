from .base import *  # noqa: F403

DEBUG = True
SECRET_KEY = SECRET_KEY or "local-development-only-secret-key"  # noqa: F405, S105
ALLOWED_HOSTS = ALLOWED_HOSTS or ["localhost", "127.0.0.1"]  # noqa: F405
# Local-only fallback that matches the Compose PostgreSQL service on 127.0.0.1:5432.
DATABASES["default"]["PASSWORD"] = DATABASES["default"]["PASSWORD"] or "app"  # noqa: F405
# @praxis:settings
