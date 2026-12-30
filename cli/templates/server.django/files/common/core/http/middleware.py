"""The middleware stack. config/settings/base.py fixes the order, which is the contract:

    1. health probes (core.http.health, before everything)
    2. request ID -> access log -> security headers -> CORS
    3. rate limits (global, then the stricter auth limit) -> body limit
    4. Django's own (sessions, common, CSRF, authentication) -> Idempotency-Key
    5. capability middleware (the middleware anchor) -> routes -> the error envelope

Each class reads its settings from ``django.conf.settings.APP_CONFIG``, the typed config.
"""

import hashlib
import ipaddress
import json
import logging
import re
import time
import uuid
from collections.abc import Callable
from typing import Any

from django.conf import settings
from django.core.cache import caches
from django.http import HttpRequest, HttpResponse, StreamingHttpResponse

from core.platform.idempotency import IdempotencyStore, StoredResponse
from core.platform.logging import request_id_var

from .errors import BadRequestError, ConflictError, PayloadTooLargeError, RateLimitedError, error_response

GetResponse = Callable[[HttpRequest], HttpResponse]
access_log = logging.getLogger("praxis.http")

API_PREFIX = "/api/v1"
#: Routes under this prefix get the stricter AUTH_RATE_LIMIT_* limit as well as the global one.
AUTH_PREFIX = f"{API_PREFIX}/auth/"

REQUEST_ID_HEADER = "X-Request-ID"
#: Letters, digits and . _ : - only, so an incoming ID cannot forge log lines or headers.
VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")

NAMED_NETWORKS = {
    "loopback": ["127.0.0.0/8", "::1/128"],
    "linklocal": ["169.254.0.0/16", "fe80::/10"],
    "uniquelocal": ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"],
}

Network = ipaddress.IPv4Network | ipaddress.IPv6Network


def trusted_networks(entries: list[str]) -> list[Network]:
    """TRUSTED_PROXIES: addresses, CIDR ranges, or loopback / linklocal / uniquelocal."""
    networks: list[Network] = []
    for entry in entries:
        for item in NAMED_NETWORKS.get(entry.lower(), [entry]):
            networks.append(ipaddress.ip_network(item, strict=False))
    return networks


def _is_trusted(address: str, networks: list[Network]) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    return any(ip in network for network in networks)


def client_address(request: HttpRequest) -> str:
    """The client's address: the peer, or the nearest untrusted X-Forwarded-For hop behind trusted proxies."""
    networks = getattr(request, "_praxis_trusted", None)
    if networks is None:
        networks = trusted_networks(settings.APP_CONFIG.trusted_proxies)
    peer = str(request.META.get("REMOTE_ADDR") or "")
    if not networks or not _is_trusted(peer, networks):
        return peer
    hops = [hop.strip() for hop in str(request.META.get("HTTP_X_FORWARDED_FOR", "")).split(",") if hop.strip()]
    for hop in reversed(hops):
        if not _is_trusted(hop, networks):
            return hop
    return hops[0] if hops else peer


class RequestIdMiddleware:
    """Gives every request an ID, echoed in X-Request-ID, every log line and every error envelope.

    An incoming X-Request-ID is kept only when the request came through a trusted proxy
    (TRUSTED_PROXIES); otherwise a new UUID is generated, so clients cannot choose the ID that
    appears in your logs.
    """

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response
        self.networks = trusted_networks(settings.APP_CONFIG.trusted_proxies)

    def __call__(self, request: HttpRequest) -> HttpResponse:
        incoming = request.headers.get(REQUEST_ID_HEADER, "")
        peer = str(request.META.get("REMOTE_ADDR") or "")
        trusted = bool(self.networks) and _is_trusted(peer, self.networks)
        request_id = incoming if trusted and VALID_REQUEST_ID.fullmatch(incoming) else str(uuid.uuid4())
        request.request_id = request_id  # type: ignore[attr-defined]
        request._praxis_trusted = self.networks  # type: ignore[attr-defined]
        token = request_id_var.set(request_id)
        try:
            response = self.get_response(request)
        finally:
            request_id_var.reset(token)
        response[REQUEST_ID_HEADER] = request_id
        return response


class AccessLogMiddleware:
    """One JSON line per request, with the request ID, status and duration."""

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        started = time.monotonic()
        response = self.get_response(request)
        fields = {
            "request_id": getattr(request, "request_id", None),
            "method": request.method,
            "path": request.path,
            "status": response.status_code,
            "duration_ms": round((time.monotonic() - started) * 1000),
        }
        token = request_id_var.set(getattr(request, "request_id", None))
        try:
            access_log.info("http request", extra={"structured_fields": fields})
            if request.path.startswith(AUTH_PREFIX) and response.status_code in {401, 403}:
                access_log.warning(
                    "authentication rejected",
                    extra={"structured_fields": fields | {"event_type": "security.auth_failure"}},
                )
        finally:
            request_id_var.reset(token)
        return response


CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"


class SecurityHeadersMiddleware:
    """A content security policy that loads nothing and a same-site resource policy.

    Django's SecurityMiddleware adds nosniff, the referrer policy, COOP and HSTS (production);
    XFrameOptionsMiddleware adds X-Frame-Options: DENY.
    """

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
        return response


class RateLimitMiddleware:
    """Limits requests per client address per window, in the default cache.

    Without the redis-cache capability the counters live in this process's memory, which is
    right for one instance; with it, Redis makes the limit global. Responses carry the IETF
    RateLimit and RateLimit-Policy headers; over the limit the answer is 429 rate_limited with
    Retry-After. When the cache is unreachable the request is let through and a warning is logged.
    """

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def _take(self, name: str, address: str, window_ms: int, limit: int) -> tuple[bool, int, float]:
        now_ms = time.time() * 1000
        window = int(now_ms // window_ms)
        reset_seconds = ((window + 1) * window_ms - now_ms) / 1000
        key = f"praxis:ratelimit:{name}:{address}:{window}"
        cache = caches["default"]
        cache.add(key, 0, timeout=int(reset_seconds) + 1)
        count = int(cache.incr(key))
        return count <= limit, max(0, limit - count), reset_seconds

    def __call__(self, request: HttpRequest) -> HttpResponse:
        config = settings.APP_CONFIG
        address = client_address(request)
        limits = [("global", config.rate_limit)]
        if request.path.startswith(AUTH_PREFIX):
            limits.append(("auth", config.auth_rate_limit))
        headers: dict[str, str] = {}
        for name, policy in limits:
            try:
                allowed, remaining, reset = self._take(name, address, policy.window_ms, policy.limit)
            except Exception:
                access_log.warning("rate limit store unavailable; request allowed", exc_info=True)
                continue
            window_seconds = max(1, round(policy.window_ms / 1000))
            headers["RateLimit-Policy"] = f'"{name}";q={policy.limit};w={window_seconds}'
            headers["RateLimit"] = f'"{name}";r={remaining};t={max(0, round(reset))}'
            if not allowed:
                response: HttpResponse = error_response(RateLimitedError(reset), request)
                for header, value in headers.items():
                    response[header] = value
                return response
        response = self.get_response(request)
        for header, value in headers.items():
            response.headers.setdefault(header, value)
        return response


class BodyLimitMiddleware:
    """Refuses a body larger than HTTP_BODY_LIMIT_BYTES with 413 before it is read."""

    def __init__(self, get_response: GetResponse) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        limit = settings.APP_CONFIG.body_limit_bytes
        length = str(request.META.get("CONTENT_LENGTH") or "0")
        if length.isdigit() and int(length) > limit:
            return error_response(PayloadTooLargeError(f"The request body is larger than {limit} bytes."), request)
        return self.get_response(request)


IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
REPLAYED_HEADER = "Idempotent-Replayed"
#: Visible ASCII, 1 to 255 characters (a UUID is the usual choice).
VALID_KEY = re.compile(r"^[\x21-\x7e]{1,255}$")
PROTECTED_METHODS = frozenset({"POST", "PATCH"})


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def fingerprint_request(request: HttpRequest) -> str:
    """SHA-256 over the method, the path with its query, and the body (key-sorted when it is JSON)."""
    body = request.body
    try:
        canonical = _canonical(json.loads(body)) if body else "null"
    except (ValueError, UnicodeDecodeError):
        canonical = hashlib.sha256(body).hexdigest()
    text = f"{request.method}\n{request.get_full_path()}\n{canonical}"
    return hashlib.sha256(text.encode()).hexdigest()


def idempotency_scope(request: HttpRequest) -> str:
    """Whose key it is: the signed-in user, the credentials, or "anonymous".

    A sign-in that only the views check, such as a token in a cookie, leaves no user here.
    The credentials keep its answers from a request without them.
    """
    user = getattr(request, "user", None)
    if user is not None and getattr(user, "is_authenticated", False):
        return f"user:{user.pk}"
    credentials = [request.headers.get("Authorization", ""), request.headers.get("Cookie", "")]
    if any(credentials):
        return f"credential:{hashlib.sha256(chr(10).join(credentials).encode()).hexdigest()[:32]}"
    return "anonymous"


class IdempotencyMiddleware:
    """Makes POST and PATCH safe to retry.

    A request with an Idempotency-Key header runs once; its response (status, content type,
    body) is stored in PostgreSQL and replayed, with ``Idempotent-Replayed: true``, for every
    retry with the same key and the same request for IDEMPOTENCY_TTL_SECONDS.

    - The same key with a different method, path or body: 409 idempotency_key_reused.
    - The same key while the first request still runs: 409 idempotency_request_in_progress.
    - A 5xx response is not stored, so the retry runs again.
    - Requests without the header are not affected.
    """

    def __init__(self, get_response: GetResponse, store: IdempotencyStore | None = None) -> None:
        self.get_response = get_response
        self.store = store or IdempotencyStore()

    def __call__(self, request: HttpRequest) -> HttpResponse:
        key = request.headers.get(IDEMPOTENCY_KEY_HEADER)
        if request.method not in PROTECTED_METHODS or key is None:
            return self.get_response(request)
        if not VALID_KEY.fullmatch(key):
            return error_response(
                BadRequestError(
                    "Idempotency-Key must be 1 to 255 visible ASCII characters, such as a UUID.",
                    "invalid_idempotency_key",
                ),
                request,
            )
        config = settings.APP_CONFIG
        scope = idempotency_scope(request)
        fingerprint = fingerprint_request(request)
        outcome = self.store.begin(
            scope, key, fingerprint, config.idempotency_ttl_seconds, config.idempotency_lock_seconds
        )
        if outcome.kind == "replay" and outcome.response is not None:
            stored = outcome.response
            replay = HttpResponse(stored.body, status=stored.status, content_type=stored.content_type)
            replay[REPLAYED_HEADER] = "true"
            return replay
        if outcome.kind == "mismatch":
            return error_response(
                ConflictError(
                    "This Idempotency-Key was already used for a different request.", "idempotency_key_reused"
                ),
                request,
            )
        if outcome.kind == "in_progress":
            return error_response(
                ConflictError(
                    "A request with this Idempotency-Key is still being processed. Retry shortly.",
                    "idempotency_request_in_progress",
                    headers={"Retry-After": "1"},
                ),
                request,
            )
        try:
            response = self.get_response(request)
        except BaseException:
            self.store.release(scope, key, fingerprint)
            raise
        if response.status_code >= 500 or isinstance(response, StreamingHttpResponse) or response.streaming:
            self.store.release(scope, key, fingerprint)
            return response
        content_type = response.get("Content-Type")
        self.store.complete(
            scope, key, fingerprint, StoredResponse(response.status_code, response.content, content_type)
        )
        return response
