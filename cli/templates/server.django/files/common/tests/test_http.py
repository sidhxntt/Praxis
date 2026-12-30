"""The http layer without a database: the envelope, request IDs, headers, limits and Idempotency-Key."""

import json
import sys
import types
from typing import Any

import pytest
from django.core.cache import caches
from django.http import HttpRequest
from django.test import Client, override_settings
from django.urls import path
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from core.http import middleware
from core.http.errors import ConflictError
from core.http.pagination import decode_cursor, encode_cursor, parse_page_request, to_page
from core.platform.idempotency import Begin, StoredResponse


class EchoSerializer(serializers.Serializer[dict[str, Any]]):
    email = serializers.EmailField()


class EchoView(APIView):
    # Open to anyone whatever the project's default permission is (fine-grained-auth makes it signed-in).
    permission_classes = [AllowAny]
    authentication_classes: list[type] = []
    calls = 0

    def post(self, request: Request) -> Response:
        EchoView.calls += 1
        serializer = EchoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response({"echo": serializer.validated_data["email"], "calls": EchoView.calls}, status=201)


class ConflictView(APIView):
    permission_classes = [AllowAny]
    authentication_classes: list[type] = []

    def get(self, request: Request) -> Response:
        raise ConflictError("Already there.", "order_exists")


urls = types.ModuleType("praxis_test_urls")
urls.urlpatterns = [  # type: ignore[attr-defined]
    path("api/v1/_test/echo", EchoView.as_view()),
    path("api/v1/_test/conflict", ConflictView.as_view()),
    path("api/v1/auth/_test/echo", EchoView.as_view()),
]
urls.handler404 = "core.http.errors.not_found"  # type: ignore[attr-defined]
sys.modules["praxis_test_urls"] = urls


class MemoryStore:
    """An in-memory stand-in for the PostgreSQL store (tests/integration covers the real one)."""

    def __init__(self) -> None:
        self.rows: dict[tuple[str, str], tuple[str, StoredResponse | None]] = {}

    def begin(self, scope: str, key: str, fingerprint: str, ttl: int, lock: int) -> Begin:
        row = self.rows.get((scope, key))
        if row is None:
            self.rows[(scope, key)] = (fingerprint, None)
            return Begin("started")
        if row[0] != fingerprint:
            return Begin("mismatch")
        return Begin("replay", row[1]) if row[1] else Begin("in_progress")

    def complete(self, scope: str, key: str, fingerprint: str, response: StoredResponse) -> None:
        self.rows[(scope, key)] = (fingerprint, response)

    def release(self, scope: str, key: str, fingerprint: str) -> None:
        self.rows.pop((scope, key), None)


@pytest.fixture(autouse=True)
def test_routes() -> Any:
    caches["default"].clear()
    with override_settings(ROOT_URLCONF="praxis_test_urls"):
        yield


def error_of(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = json.loads(response.content)["error"]
    return body


def test_unknown_route_is_the_envelope(client: Client) -> None:
    response = client.get("/api/v1/nothing-here")
    assert response.status_code == 404
    error = error_of(response)
    assert error["code"] == "not_found"
    assert error["requestId"] == response["X-Request-ID"]
    assert "details" not in error


def test_validation_errors_carry_details(client: Client) -> None:
    response = client.post("/api/v1/_test/echo", {"email": "nope"}, content_type="application/json")
    assert response.status_code == 422
    error = error_of(response)
    assert error["code"] == "validation_failed"
    assert error["details"] == {"email": ["Enter a valid email address."]}


def test_app_errors_keep_their_code(client: Client) -> None:
    error = error_of(client.get("/api/v1/_test/conflict"))
    assert (error["status"], error["code"], error["message"]) == (409, "order_exists", "Already there.")


def test_malformed_json_is_a_bad_request(client: Client) -> None:
    response = client.post("/api/v1/_test/echo", "{", content_type="application/json")
    assert error_of(response)["code"] == "invalid_json"


def test_request_id_from_an_untrusted_peer_is_replaced(client: Client) -> None:
    response = client.get("/api/v1/_test/conflict", HTTP_X_REQUEST_ID="client-chosen")
    assert response["X-Request-ID"] != "client-chosen"


def test_request_id_from_a_trusted_proxy_is_kept(client: Client, settings: Any) -> None:
    settings.APP_CONFIG = type(settings.APP_CONFIG)(**{**vars(settings.APP_CONFIG), "trusted_proxies": ["127.0.0.1"]})
    response = client.get("/api/v1/_test/conflict", HTTP_X_REQUEST_ID="proxy-id-1", REMOTE_ADDR="127.0.0.1")
    assert response["X-Request-ID"] == "proxy-id-1"


def test_security_headers(client: Client) -> None:
    response = client.get("/api/v1/_test/conflict")
    assert response["X-Content-Type-Options"] == "nosniff"
    assert response["X-Frame-Options"] == "DENY"
    assert response["Referrer-Policy"] == "no-referrer"
    assert "default-src 'none'" in response["Content-Security-Policy"]


def test_body_limit(client: Client, settings: Any) -> None:
    settings.APP_CONFIG = type(settings.APP_CONFIG)(**{**vars(settings.APP_CONFIG), "body_limit_bytes": 16})
    response = client.post("/api/v1/_test/echo", {"email": "someone@example.com"}, content_type="application/json")
    assert response.status_code == 413
    assert error_of(response)["code"] == "payload_too_large"


def test_global_and_auth_rate_limits(client: Client, settings: Any) -> None:
    limit = type(settings.APP_CONFIG.rate_limit)
    settings.APP_CONFIG = type(settings.APP_CONFIG)(
        **{**vars(settings.APP_CONFIG), "rate_limit": limit(60_000, 5), "auth_rate_limit": limit(60_000, 2)}
    )
    body = {"email": "someone@example.com"}
    for _ in range(2):
        assert client.post("/api/v1/auth/_test/echo", body, content_type="application/json").status_code == 201
    refused = client.post("/api/v1/auth/_test/echo", body, content_type="application/json")
    assert refused.status_code == 429
    assert error_of(refused)["code"] == "rate_limited"
    assert int(refused["Retry-After"]) >= 1
    assert refused["RateLimit-Policy"] == '"auth";q=2;w=60'
    statuses = [client.get("/api/v1/_test/conflict").status_code for _ in range(3)]
    assert statuses[-1] == 429


def test_idempotency_replays_and_refuses_reuse(monkeypatch: pytest.MonkeyPatch) -> None:
    store = MemoryStore()
    original = middleware.IdempotencyMiddleware.__init__

    def with_store(self: middleware.IdempotencyMiddleware, get_response: Any, store_arg: Any = None) -> None:
        original(self, get_response, store)  # type: ignore[arg-type]

    monkeypatch.setattr(middleware.IdempotencyMiddleware, "__init__", with_store)
    client = Client()
    EchoView.calls = 0
    body = {"email": "someone@example.com"}
    first = client.post("/api/v1/_test/echo", body, content_type="application/json", HTTP_IDEMPOTENCY_KEY="key-1")
    second = client.post("/api/v1/_test/echo", body, content_type="application/json", HTTP_IDEMPOTENCY_KEY="key-1")
    assert first.status_code == second.status_code == 201
    assert second["Idempotent-Replayed"] == "true"
    assert json.loads(second.content) == json.loads(first.content)
    assert EchoView.calls == 1
    other = client.post(
        "/api/v1/_test/echo",
        {"email": "other@example.com"},
        content_type="application/json",
        HTTP_IDEMPOTENCY_KEY="key-1",
    )
    assert other.status_code == 409
    assert error_of(other)["code"] == "idempotency_key_reused"
    # Another caller, by a token or a cookie that only the views check, never gets this answer.
    for credentials in ({"HTTP_AUTHORIZATION": "Bearer ada"}, {"HTTP_COOKIE": "session=ada"}):
        own = client.post(
            "/api/v1/_test/echo",
            body,
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY="key-1",
            **credentials,
        )
        assert own.status_code == 201
        assert "Idempotent-Replayed" not in own
    invalid = client.post("/api/v1/_test/echo", body, content_type="application/json", HTTP_IDEMPOTENCY_KEY="bad key")
    assert error_of(invalid)["code"] == "invalid_idempotency_key"


def test_fingerprint_ignores_json_key_order() -> None:
    def request(body: bytes) -> HttpRequest:
        item = HttpRequest()
        item.method, item.path = "POST", "/api/v1/orders"
        item._body = body
        return item

    assert middleware.fingerprint_request(request(b'{"a":1,"b":2}')) == middleware.fingerprint_request(
        request(b'{"b":2,"a":1}')
    )


def test_cursor_pagination() -> None:
    rows = [{"createdAt": f"2026-01-0{day}", "id": str(day)} for day in range(1, 5)]
    page = to_page(rows, 3, lambda row: row)
    assert len(page.items) == 3
    assert page.next_cursor is not None
    assert decode_cursor(page.next_cursor, ["createdAt", "id"]) == rows[2]
    assert to_page(rows, 10, lambda row: row).next_cursor is None
    assert parse_page_request({"limit": "5", "cursor": encode_cursor(rows[0])}).limit == 5
    with pytest.raises(Exception, match="invalid"):
        parse_page_request({"limit": "500"})
