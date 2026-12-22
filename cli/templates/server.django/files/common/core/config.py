"""The typed configuration: the only module besides config/ that interprets the environment.

config/settings/base.py calls ``load_config`` once with ``os.environ``; everything else reads
the typed result (``django.conf.settings.APP_CONFIG``) or the Django settings derived from it.
A missing or invalid value stops the process with the variable's name, and production refuses
unsafe settings: short secrets, ``*`` CORS, debug mode and values copied from .env.example.

Variable names are the same on every Praxis server stack (DATABASE_URL, REDIS_URL,
JWT_SIGNING_KEY, CORS_ORIGIN, PORT, RATE_LIMIT_*, ...).
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal
from urllib.parse import unquote, urlsplit

Environment = Literal["development", "test", "production"]
ENVIRONMENTS: tuple[Environment, ...] = ("development", "test", "production")
LOG_LEVELS = ("CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG")

#: Secrets shorter than this are refused in production; DJANGO_SECRET_KEY needs 50 (Django's own check).
MIN_SECRET_LENGTH = 32
MIN_DJANGO_SECRET_LENGTH = 50

#: Fragments .env.example files use. A production value that still contains one was copied from an example.
PLACEHOLDER_MARKERS = ("change-me", "changeme", "replace-me", "placeholder", "example-secret")

#: Variables named like this are secrets: never logged, at least 32 characters in production.
SECRET_NAME = re.compile(r"(_SECRET|_SECRET_KEY|_SIGNING_KEY|_PRIVATE_KEY)$")

#: The local Compose database (docker compose up -d --wait postgres); never used in production.
LOCAL_DATABASE_URL = "postgresql://app:app@localhost:5432/app"
DEFAULT_PORT = 8000


class ConfigError(Exception):
    """A variable is missing or invalid; the message names it."""

    def __init__(self, key: str, detail: str) -> None:
        super().__init__(f"Invalid configuration: {key} {detail}")
        self.key = key


@dataclass(frozen=True)
class DatabaseConfig:
    url: str
    name: str
    user: str
    password: str
    host: str
    port: int
    options: dict[str, str]
    pool_max: int
    statement_timeout_ms: int
    connect_timeout_ms: int


@dataclass(frozen=True)
class RateLimit:
    window_ms: int
    limit: int


@dataclass(frozen=True)
class AppConfig:
    environment: Environment
    is_production: bool
    debug: bool
    secret_key: str
    allowed_hosts: list[str]
    host: str | None
    port: int
    cors_origins: list[str]
    trusted_proxies: list[str]
    log_level: str
    database: DatabaseConfig
    body_limit_bytes: int
    headers_timeout_ms: int
    request_timeout_ms: int
    keep_alive_timeout_ms: int
    rate_limit: RateLimit
    auth_rate_limit: RateLimit
    idempotency_ttl_seconds: int
    idempotency_lock_seconds: int
    health_check_timeout_ms: int
    shutdown_drain_timeout_ms: int
    shutdown_task_timeout_ms: int


#: Every variable the base configuration reads; capabilities read theirs in config/settings.
DECLARED_KEYS = (
    "DJANGO_SECRET_KEY",
    "DJANGO_DEBUG",
    "ALLOWED_HOSTS",
    "PORT",
    "HTTP_ADDRESS",
    "CORS_ORIGIN",
    "TRUSTED_PROXIES",
    "LOG_LEVEL",
    "DATABASE_URL",
    "DATABASE_POOL_MAX",
    "DATABASE_STATEMENT_TIMEOUT_MS",
    "DATABASE_CONNECT_TIMEOUT_MS",
    "HTTP_BODY_LIMIT_BYTES",
    "HTTP_HEADERS_TIMEOUT_MS",
    "HTTP_REQUEST_TIMEOUT_MS",
    "HTTP_KEEP_ALIVE_TIMEOUT_MS",
    "RATE_LIMIT_WINDOW_MS",
    "RATE_LIMIT_MAX",
    "AUTH_RATE_LIMIT_WINDOW_MS",
    "AUTH_RATE_LIMIT_MAX",
    "IDEMPOTENCY_TTL_SECONDS",
    "HEALTH_CHECK_TIMEOUT_MS",
    "SHUTDOWN_DRAIN_TIMEOUT_MS",
    "SHUTDOWN_TASK_TIMEOUT_MS",
)


def read_text(source: Mapping[str, str], key: str) -> str | None:
    """A variable's value; an empty one (as in a freshly copied .env.example) is "not set"."""
    value = source.get(key)
    if value is None or value.strip() == "":
        return None
    return value.strip()


def require(source: Mapping[str, str], key: str, config: AppConfig, development: str | None = None) -> str:
    """A capability's variable: its value; outside production the development fallback; else required."""
    value = read_text(source, key)
    if value is not None:
        return value
    if config.is_production or development is None:
        raise ConfigError(key, "is required in production" if config.is_production else "is required")
    return development


def read_integer(source: Mapping[str, str], key: str, default: int, minimum: int = 0, maximum: int = 3_600_000) -> int:
    value = read_text(source, key)
    if value is None:
        return default
    if not re.fullmatch(r"-?\d+", value):
        raise ConfigError(key, f"must be a whole number (received {value!r})")
    number = int(value)
    if number < minimum:
        raise ConfigError(key, f"must be at least {minimum}")
    if number > maximum:
        raise ConfigError(key, f"must be at most {maximum}")
    return number


def read_boolean(source: Mapping[str, str], key: str, default: bool) -> bool:
    value = read_text(source, key)
    if value is None:
        return default
    lowered = value.lower()
    if lowered in {"1", "true", "yes", "on"}:
        return True
    if lowered in {"0", "false", "no", "off"}:
        return False
    raise ConfigError(key, f"must be true or false (received {value!r})")


def read_list(value: str | None) -> list[str]:
    """Splits a comma-separated value, ignoring blanks."""
    return [item.strip() for item in (value or "").split(",") if item.strip()]


def parse_database_url(key: str, value: str) -> tuple[str, str, str, str, int, dict[str, str]]:
    parts = urlsplit(value)
    if parts.scheme not in {"postgres", "postgresql"} or not parts.hostname or not parts.path.strip("/"):
        raise ConfigError(
            key,
            "must be a PostgreSQL connection string such as postgresql://user:password@localhost:5432/app",
        )
    options: dict[str, str] = {}
    for pair in parts.query.split("&"):
        if "=" in pair:
            name, option = pair.split("=", 1)
            options[unquote(name)] = unquote(option)
    try:
        port = parts.port or 5432
    except ValueError as error:
        raise ConfigError(key, "has an invalid port") from error
    return (
        unquote(parts.path.strip("/")),
        unquote(parts.username or ""),
        unquote(parts.password or ""),
        parts.hostname,
        port,
        options,
    )


def resolve_listen_address(source: Mapping[str, str]) -> tuple[str | None, int]:
    """PORT wins; HTTP_ADDRESS (":8000", "0.0.0.0:8000" or "8000") is accepted as an alias."""
    port = read_integer(source, "PORT", -1, -1, 65_535)
    alias = read_text(source, "HTTP_ADDRESS")
    host: str | None = None
    if alias is not None:
        match = re.fullmatch(r"(?:(\[[^\]]+\]|[^:]*):)?(\d{1,5})", alias)
        if not match or int(match.group(2)) > 65_535:
            raise ConfigError("HTTP_ADDRESS", f'must look like ":8000", "0.0.0.0:8000" or "8000" (received {alias!r})')
        host = (match.group(1) or "").strip("[]") or None
        alias_port = int(match.group(2))
        if port != -1 and port != alias_port:
            raise ConfigError("HTTP_ADDRESS", f"names port {alias_port} but PORT is {port}; set one of them")
        port = alias_port
    return host, DEFAULT_PORT if port == -1 else port


def _origin(value: str) -> str | None:
    """The origin a browser sends in its Origin header, or None when the value is not one."""
    parts = urlsplit(value.rstrip("/"))
    if parts.scheme not in {"http", "https"} or not parts.netloc or parts.path or parts.query:
        return None
    return f"{parts.scheme}://{parts.netloc.lower()}"


def load_config(source: Mapping[str, str], environment: str) -> AppConfig:
    """Reads, validates and types the environment; raises ConfigError naming the first variable at fault."""
    if environment not in ENVIRONMENTS:
        raise ConfigError("DJANGO_SETTINGS_MODULE", f"names an unknown environment {environment!r}")
    env: Environment = environment  # type: ignore[assignment]
    production = env == "production"

    secret_key = read_text(source, "DJANGO_SECRET_KEY")
    if secret_key is None:
        if production:
            raise ConfigError("DJANGO_SECRET_KEY", "is required in production")
        secret_key = f"{env}-only-django-secret-key-never-used-in-production-0123456789"

    hosts = read_list(source.get("ALLOWED_HOSTS"))
    if not hosts:
        if production:
            raise ConfigError("ALLOWED_HOSTS", "is required in production (the API's host names)")
        hosts = ["testserver", "localhost", "127.0.0.1"] if env == "test" else ["localhost", "127.0.0.1"]

    database_url = read_text(source, "DATABASE_URL")
    if database_url is None:
        if production:
            raise ConfigError("DATABASE_URL", "is required in production")
        database_url = LOCAL_DATABASE_URL
    name, user, password, host, db_port, options = parse_database_url("DATABASE_URL", database_url)

    origins: list[str] = []
    for item in read_list(source.get("CORS_ORIGIN")):
        if item == "*":
            origins.append(item)
            continue
        origin = _origin(item)
        if origin is None:
            raise ConfigError(
                "CORS_ORIGIN",
                f"has {item!r}, which is not an origin such as https://app.example.com (scheme, host and "
                "optional port, no path)",
            )
        origins.append(origin)

    log_level = (read_text(source, "LOG_LEVEL") or "INFO").upper()
    if log_level not in LOG_LEVELS:
        raise ConfigError("LOG_LEVEL", f"must be one of {', '.join(LOG_LEVELS)}")

    listen_host, listen_port = resolve_listen_address(source)
    request_timeout_ms = read_integer(source, "HTTP_REQUEST_TIMEOUT_MS", 30_000, 1)
    headers_timeout_ms = read_integer(source, "HTTP_HEADERS_TIMEOUT_MS", 10_000, 1)
    if headers_timeout_ms > request_timeout_ms:
        raise ConfigError(
            "HTTP_HEADERS_TIMEOUT_MS",
            f"({headers_timeout_ms}) must not exceed HTTP_REQUEST_TIMEOUT_MS ({request_timeout_ms})",
        )
    config = AppConfig(
        environment=env,
        is_production=production,
        debug=read_boolean(source, "DJANGO_DEBUG", False),
        secret_key=secret_key,
        allowed_hosts=hosts,
        host=listen_host,
        port=listen_port,
        cors_origins=origins,
        trusted_proxies=read_list(source.get("TRUSTED_PROXIES")),
        log_level=log_level,
        database=DatabaseConfig(
            url=database_url,
            name=name,
            user=user,
            password=password,
            host=host,
            port=db_port,
            options=options,
            pool_max=read_integer(source, "DATABASE_POOL_MAX", 10, 1, 1_000),
            statement_timeout_ms=read_integer(source, "DATABASE_STATEMENT_TIMEOUT_MS", 5_000, 0),
            connect_timeout_ms=read_integer(source, "DATABASE_CONNECT_TIMEOUT_MS", 5_000, 1),
        ),
        body_limit_bytes=read_integer(source, "HTTP_BODY_LIMIT_BYTES", 1_048_576, 1, 100 * 1024 * 1024),
        headers_timeout_ms=headers_timeout_ms,
        request_timeout_ms=request_timeout_ms,
        keep_alive_timeout_ms=read_integer(source, "HTTP_KEEP_ALIVE_TIMEOUT_MS", 5_000, 1),
        rate_limit=RateLimit(
            window_ms=read_integer(source, "RATE_LIMIT_WINDOW_MS", 60_000, 1),
            limit=read_integer(source, "RATE_LIMIT_MAX", 300, 1, 1_000_000),
        ),
        auth_rate_limit=RateLimit(
            window_ms=read_integer(source, "AUTH_RATE_LIMIT_WINDOW_MS", 900_000, 1),
            limit=read_integer(source, "AUTH_RATE_LIMIT_MAX", 20, 1, 1_000_000),
        ),
        idempotency_ttl_seconds=read_integer(source, "IDEMPOTENCY_TTL_SECONDS", 86_400, 60, 30 * 86_400),
        # A request that crashed mid-flight releases its key once it can no longer be running.
        idempotency_lock_seconds=-(-request_timeout_ms // 1000) + 5,
        health_check_timeout_ms=read_integer(source, "HEALTH_CHECK_TIMEOUT_MS", 2_000, 1),
        shutdown_drain_timeout_ms=read_integer(source, "SHUTDOWN_DRAIN_TIMEOUT_MS", 10_000, 1),
        shutdown_task_timeout_ms=read_integer(source, "SHUTDOWN_TASK_TIMEOUT_MS", 5_000, 1),
    )
    if production:
        assert_production_safe(source)
    return config


def assert_production_safe(source: Mapping[str, str], keys: tuple[str, ...] = ()) -> None:
    """Production refuses `*` CORS, debug, short secrets and values still carrying a placeholder.

    Every declared variable and every secret-named variable (``*_SECRET``, ``*_SECRET_KEY``,
    ``*_SIGNING_KEY``, ``*_PRIVATE_KEY``) in the environment is checked, so a
    capability's secret gets the same checks without registering it here.
    """
    if "*" in read_list(source.get("CORS_ORIGIN")):
        raise ConfigError("CORS_ORIGIN", 'must list explicit origins in production; "*" is refused')
    if read_boolean(source, "DJANGO_DEBUG", False):
        raise ConfigError("DJANGO_DEBUG", "is refused in production: debug pages expose settings and code")
    if (read_text(source, "LOG_LEVEL") or "").upper() == "DEBUG":
        raise ConfigError("LOG_LEVEL", '"DEBUG" is refused in production because debug logs can carry request data')
    secret_key = read_text(source, "DJANGO_SECRET_KEY") or ""
    if len(secret_key) < MIN_DJANGO_SECRET_LENGTH:
        raise ConfigError(
            "DJANGO_SECRET_KEY",
            f"must be at least {MIN_DJANGO_SECRET_LENGTH} characters in production (it has {len(secret_key)})",
        )
    checked = sorted({*DECLARED_KEYS, *keys, *(key for key in source if SECRET_NAME.search(key))})
    for key in checked:
        value = read_text(source, key)
        if value is None:
            continue
        lowered = value.lower()
        marker = next((item for item in PLACEHOLDER_MARKERS if item in lowered), None)
        if marker is not None:
            raise ConfigError(
                key,
                f'still contains the example placeholder "{marker}"; set a real value before running in production',
            )
        if SECRET_NAME.search(key) and len(value) < MIN_SECRET_LENGTH:
            raise ConfigError(
                key, f"must be at least {MIN_SECRET_LENGTH} characters in production (it has {len(value)})"
            )
