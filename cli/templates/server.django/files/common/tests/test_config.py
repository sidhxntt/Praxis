import pytest

from core.config import ConfigError, load_config

PRODUCTION = {
    "DJANGO_SECRET_KEY": "p" * 64,
    "ALLOWED_HOSTS": "api.example.com",
    "DATABASE_URL": "postgresql://app:s3cret-database-password@db.internal:5432/app",
}


def test_development_has_local_defaults() -> None:
    config = load_config({}, "development")
    assert config.database.host == "localhost"
    assert config.port == 8000
    assert config.cors_origins == []
    assert config.rate_limit.limit == 300
    assert config.auth_rate_limit.window_ms == 900_000
    assert (config.headers_timeout_ms, config.request_timeout_ms) == (10_000, 30_000)


def test_shared_variable_names() -> None:
    config = load_config(
        {
            "DATABASE_URL": "postgres://u:p@h:6543/db?sslmode=require",
            "PORT": "9000",
            "CORS_ORIGIN": "https://app.example.com/",
            "RATE_LIMIT_MAX": "5",
            "DATABASE_POOL_MAX": "3",
        },
        "development",
    )
    assert (config.database.host, config.database.port, config.database.name) == ("h", 6543, "db")
    assert config.database.options == {"sslmode": "require"}
    assert config.database.pool_max == 3
    assert config.port == 9000
    assert config.cors_origins == ["https://app.example.com"]
    assert config.rate_limit.limit == 5


def test_http_address_is_an_alias_of_port() -> None:
    assert load_config({"HTTP_ADDRESS": ":8080"}, "development").port == 8080
    with pytest.raises(ConfigError, match="HTTP_ADDRESS"):
        load_config({"HTTP_ADDRESS": ":8080", "PORT": "9000"}, "development")


def test_invalid_values_name_the_variable() -> None:
    with pytest.raises(ConfigError, match="RATE_LIMIT_MAX"):
        load_config({"RATE_LIMIT_MAX": "many"}, "development")
    with pytest.raises(ConfigError, match="DATABASE_URL"):
        load_config({"DATABASE_URL": "mysql://x"}, "development")
    with pytest.raises(ConfigError, match="CORS_ORIGIN"):
        load_config({"CORS_ORIGIN": "https://app.example.com/path"}, "development")


def test_the_headers_timeout_fits_inside_the_request_timeout() -> None:
    assert load_config({"HTTP_HEADERS_TIMEOUT_MS": "5000"}, "development").headers_timeout_ms == 5_000
    with pytest.raises(ConfigError, match="HTTP_HEADERS_TIMEOUT_MS"):
        load_config({"HTTP_HEADERS_TIMEOUT_MS": "40000"}, "development")


def test_production_accepts_safe_values() -> None:
    config = load_config(PRODUCTION, "production")
    assert config.is_production
    assert not config.debug


@pytest.mark.parametrize(
    ("override", "key"),
    [
        ({"DJANGO_SECRET_KEY": ""}, "DJANGO_SECRET_KEY"),
        ({"DJANGO_SECRET_KEY": "short"}, "DJANGO_SECRET_KEY"),
        ({"ALLOWED_HOSTS": ""}, "ALLOWED_HOSTS"),
        ({"DATABASE_URL": ""}, "DATABASE_URL"),
        ({"CORS_ORIGIN": "*"}, "CORS_ORIGIN"),
        ({"DJANGO_DEBUG": "true"}, "DJANGO_DEBUG"),
        ({"LOG_LEVEL": "debug"}, "LOG_LEVEL"),
        ({"JWT_SIGNING_KEY": "too-short"}, "JWT_SIGNING_KEY"),
        ({"DATABASE_URL": "postgresql://app:change-me@db:5432/app"}, "DATABASE_URL"),
    ],
)
def test_production_refuses_unsafe_values(override: dict[str, str], key: str) -> None:
    with pytest.raises(ConfigError, match=key):
        load_config({**PRODUCTION, **override}, "production")
