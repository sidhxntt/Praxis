"""Cursor pagination, the same on every Praxis stack.

``?limit=&cursor=`` in, ``{"items": [...], "nextCursor": "..." | null}`` out. A cursor is opaque
to clients: base64url JSON of whatever the repository needs to continue (for example the last
row's createdAt and id). Repositories fetch ``limit + 1`` rows; the extra row only says whether
another page exists.
"""

import base64
import binascii
import json
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, TypeVar

from .errors import ValidationError

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
INVALID_CURSOR = "The cursor is not valid. Use the nextCursor of the previous page."

T = TypeVar("T")


@dataclass(frozen=True)
class PageRequest:
    limit: int
    #: The decoded cursor, or None for the first page.
    cursor: dict[str, Any] | None


@dataclass(frozen=True)
class Page[T]:
    items: list[T]
    next_cursor: str | None


def encode_cursor(value: Mapping[str, Any]) -> str:
    raw = json.dumps(dict(value), separators=(",", ":"), sort_keys=True).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str, keys: Sequence[str]) -> dict[str, Any]:
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        value = json.loads(base64.urlsafe_b64decode(padded.encode()).decode())
    except (binascii.Error, ValueError, UnicodeDecodeError) as error:
        raise ValidationError(details={"cursor": [INVALID_CURSOR]}) from error
    if (
        not isinstance(value, dict)
        or sorted(value) != sorted(keys)
        or not all(isinstance(value[key], str) for key in keys)
    ):
        raise ValidationError(details={"cursor": [INVALID_CURSOR]})
    return value


def parse_page_request(query: Mapping[str, Any], cursor_keys: Sequence[str] = ("createdAt", "id")) -> PageRequest:
    """Reads ``limit`` and ``cursor`` from a request's query string."""
    raw_limit = query.get("limit")
    limit = DEFAULT_PAGE_SIZE
    if raw_limit not in (None, ""):
        text = str(raw_limit)
        if not text.isdigit() or not 1 <= int(text) <= MAX_PAGE_SIZE:
            raise ValidationError(details={"limit": [f"Must be a whole number from 1 to {MAX_PAGE_SIZE}."]})
        limit = int(text)
    raw_cursor = query.get("cursor")
    if raw_cursor in (None, ""):
        return PageRequest(limit, None)
    cursor = str(raw_cursor)
    if len(cursor) > 1024:
        raise ValidationError(details={"cursor": [INVALID_CURSOR]})
    return PageRequest(limit, decode_cursor(cursor, cursor_keys))


def to_page(rows: Sequence[T], limit: int, cursor_of: Callable[[T], Mapping[str, Any]]) -> Page[T]:
    items = list(rows[:limit])
    next_cursor = encode_cursor(cursor_of(items[-1])) if len(rows) > limit and items else None
    return Page(items, next_cursor)
