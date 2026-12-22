"""Production: core.config has already refused unsafe values; these are the transport settings."""

from .base import *  # noqa: F403

DEBUG = False
SECURE_SSL_REDIRECT = True
# The probes are answered before SecurityMiddleware, so a kubelet on plain HTTP is never redirected.
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = 31_536_000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
# @praxis:settings
