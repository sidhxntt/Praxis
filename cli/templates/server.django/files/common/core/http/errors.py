"""The error contract. Every error response, on every Praxis server stack, is

    {"error": {"status": 422, "code": "validation_failed", "message": "...",
               "details": {"email": ["..."]}, "requestId": "..."}}

``details`` appears only when there are details. Raise an AppError (or a subclass; modules
add their own in modules/<feature>/errors.py) and the DRF exception handler below writes the
envelope. Anything else becomes a 500 whose message is generic in production; tracebacks never
reach a response. Django-level 400/403/404/500 pages (outside DRF views) use the same envelope.
"""

import logging
from collections.abc import Mapping
from typing import Any

from django.conf import settings
from django.core.exceptions import PermissionDenied, RequestDataTooBig, SuspiciousOperation
from django.http import Http404, HttpRequest, HttpResponse, JsonResponse
from rest_framework import exceptions as drf
from rest_framework.response import Response

log = logging.getLogger("praxis.http")

ErrorDetails = dict[str, list[str]]
INTERNAL_ERROR_MESSAGE = "An unexpected error occurred."


class AppError(Exception):
    status = 500
    code = "internal_error"
    message = INTERNAL_ERROR_MESSAGE

    def __init__(
        self,
        message: str | None = None,
        code: str | None = None,
        details: ErrorDetails | None = None,
        headers: Mapping[str, str] | None = None,
        status: int | None = None,
    ) -> None:
        super().__init__(message or self.message)
        self.message = message or self.message
        self.code = code or self.code
        self.status = status or self.status
        self.details = details or {}
        self.headers = dict(headers or {})


class BadRequestError(AppError):
    status, code, message = 400, "bad_request", "The request is malformed."


class UnauthorizedError(AppError):
    status, code, message = 401, "unauthorized", "Authentication is required."


class ForbiddenError(AppError):
    status, code, message = 403, "forbidden", "You do not have permission to do this."


class NotFoundError(AppError):
    status, code, message = 404, "not_found", "The resource does not exist."


class MethodNotAllowedError(AppError):
    status, code, message = 405, "method_not_allowed", "This method is not allowed on this path."


class ConflictError(AppError):
    status, code, message = 409, "conflict", "The request conflicts with the current state."


class PayloadTooLargeError(AppError):
    status, code, message = 413, "payload_too_large", "The request body is too large."


class UnsupportedMediaTypeError(AppError):
    status, code = 415, "unsupported_media_type"
    message = "The request body's content type or encoding is not supported."


class ValidationError(AppError):
    status, code, message = 422, "validation_failed", "The request is invalid."


class RateLimitedError(AppError):
    status, code, message = 429, "rate_limited", "Too many requests. Try again later."

    def __init__(self, retry_after_seconds: float) -> None:
        super().__init__(headers={"Retry-After": str(max(1, int(-(-retry_after_seconds // 1))))})


class ServiceUnavailableError(AppError):
    status, code, message = 503, "unavailable", "The service is temporarily unavailable."


def request_id_of(request: HttpRequest | None) -> str:
    return str(getattr(request, "request_id", "")) if request is not None else ""


def envelope(error: AppError, request_id: str) -> dict[str, Any]:
    body: dict[str, Any] = {"status": error.status, "code": error.code, "message": error.message}
    if error.details:
        body["details"] = error.details
    body["requestId"] = request_id
    return {"error": body}


def error_response(error: AppError, request: HttpRequest | None) -> JsonResponse:
    response = JsonResponse(
        envelope(error, request_id_of(request)), status=error.status, json_dumps_params={"separators": (",", ":")}
    )
    for name, value in error.headers.items():
        response[name] = value
    return response


def _details(data: Any) -> ErrorDetails:
    """DRF's error detail tree, flattened to {"field": ["message", ...]} ("non_field_errors" kept)."""
    if isinstance(data, Mapping):
        result: ErrorDetails = {}
        for key, value in data.items():
            nested = _details(value)
            if list(nested) == ["detail"]:
                result[str(key)] = nested["detail"]
            else:
                for inner, messages in nested.items():
                    result[str(key) if inner == "detail" else f"{key}.{inner}"] = messages
        return result
    if isinstance(data, list):
        flat: list[str] = []
        for item in data:
            if isinstance(item, Mapping | list):
                for value in _details(item).values():
                    flat.extend(value)
            else:
                flat.append(str(item))
        return {"detail": flat}
    return {"detail": [str(data)]}


def to_app_error(exc: BaseException, expose_internal_message: bool) -> AppError:
    """Maps an exception raised while serving a request to an AppError."""
    if isinstance(exc, AppError):
        return exc
    if isinstance(exc, drf.ValidationError):
        return ValidationError(details=_details(exc.detail))
    if isinstance(exc, drf.ParseError):
        return BadRequestError("The request body is not valid JSON.", "invalid_json")
    if isinstance(exc, drf.NotAuthenticated | drf.AuthenticationFailed):
        # DRF sets auth_header when the view has an authenticator; without one the answer is 403.
        challenge = str(getattr(exc, "auth_header", "") or "")
        if not challenge:
            return ForbiddenError()
        # The challenge names the scheme only ("Bearer"), as on every Praxis stack.
        return UnauthorizedError(headers={"WWW-Authenticate": challenge.split()[0]})
    if isinstance(exc, drf.PermissionDenied | PermissionDenied):
        return ForbiddenError()
    if isinstance(exc, drf.NotFound | Http404):
        return NotFoundError()
    if isinstance(exc, drf.MethodNotAllowed):
        return MethodNotAllowedError()
    if isinstance(exc, drf.UnsupportedMediaType):
        return UnsupportedMediaTypeError()
    if isinstance(exc, drf.Throttled):
        return RateLimitedError(float(getattr(exc, "wait", None) or 1))
    if isinstance(exc, RequestDataTooBig):
        return PayloadTooLargeError()
    if isinstance(exc, SuspiciousOperation):
        return BadRequestError()
    if isinstance(exc, drf.APIException):
        return AppError(str(exc.detail), exc.default_code, status=exc.status_code)
    message = str(exc) if expose_internal_message and str(exc) else INTERNAL_ERROR_MESSAGE
    return AppError(message)


KNOWN = (AppError, drf.APIException, Http404, PermissionDenied, RequestDataTooBig, SuspiciousOperation)


def _expose() -> bool:
    config = getattr(settings, "APP_CONFIG", None)
    return config is not None and not config.is_production


def api_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """REST_FRAMEWORK["EXCEPTION_HANDLER"]: every error a view raises becomes the envelope.

    An unexpected exception is left to Django (None), which logs it with the request ID, reports
    it to Sentry when selected, and answers with ``server_error`` below.
    """
    if not isinstance(exc, KNOWN):
        return None
    request = context.get("request")
    error = to_app_error(exc, _expose())
    django_request = getattr(request, "_request", request)
    response = Response(envelope(error, request_id_of(django_request)), status=error.status)
    for name, value in error.headers.items():
        response[name] = value
    return response


def bad_request(request: HttpRequest, exception: Exception | None = None) -> HttpResponse:
    if isinstance(exception, RequestDataTooBig):
        return error_response(PayloadTooLargeError(), request)
    return error_response(BadRequestError(), request)


def permission_denied(request: HttpRequest, exception: Exception | None = None) -> HttpResponse:
    return error_response(ForbiddenError(), request)


def not_found(request: HttpRequest, exception: Exception | None = None) -> HttpResponse:
    return error_response(NotFoundError(), request)


def server_error(request: HttpRequest) -> HttpResponse:
    return error_response(AppError(), request)
