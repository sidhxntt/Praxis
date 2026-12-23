"""The web server's HTTP/1.1 connections: uvicorn's h11 protocol with a header-read timeout.

uvicorn has no setting for how long a client may take to send a request's headers (Express's
``headersTimeout``, Gin's ``ReadHeaderTimeout``), and gunicorn's ``timeout`` only restarts a
worker that stops answering. A client could hold a connection open by sending its headers a
byte at a time. ``HeadersTimeoutProtocol`` closes a connection whose request line and headers
have not all arrived within HTTP_HEADERS_TIMEOUT_MS: counted from the moment the connection
opens, and on a kept-alive connection from the first byte of each later request (the idle time
between requests is HTTP_KEEP_ALIVE_TIMEOUT_MS). The body and the response are bounded by
HTTP_REQUEST_TIMEOUT_MS, as before.

config/gunicorn.py makes every worker serve HTTP through it (``with_headers_timeout``).
"""

import asyncio

import h11
from uvicorn.protocols.http.h11_impl import H11Protocol


class HeadersTimeoutProtocol(H11Protocol):
    """uvicorn's h11 protocol, closing a connection whose request headers arrive too slowly."""

    headers_timeout_seconds: float = 10.0
    _headers_timer: asyncio.TimerHandle | None = None

    def connection_made(self, transport: asyncio.Transport) -> None:  # type: ignore[override]
        super().connection_made(transport)
        self._start_headers_timer()

    def data_received(self, data: bytes) -> None:
        # The first bytes of a request on a kept-alive connection start its header clock.
        if self._headers_timer is None and self.conn.their_state is h11.IDLE:
            self._start_headers_timer()
        super().data_received(data)
        # Once h11 has the whole request line and headers the request is no longer waiting on them
        # (it is reading a body, done, or upgraded to a WebSocket).
        if self.conn.their_state is not h11.IDLE or self.transport.is_closing():
            self._stop_headers_timer()

    def connection_lost(self, exc: Exception | None) -> None:
        self._stop_headers_timer()
        super().connection_lost(exc)

    def _start_headers_timer(self) -> None:
        self._stop_headers_timer()
        self._headers_timer = self.loop.call_later(self.headers_timeout_seconds, self._headers_timed_out)

    def _stop_headers_timer(self) -> None:
        if self._headers_timer is not None:
            self._headers_timer.cancel()
            self._headers_timer = None

    def _headers_timed_out(self) -> None:
        self._headers_timer = None
        if self.conn.their_state is h11.IDLE and not self.transport.is_closing():
            self.logger.warning("Closing a connection whose request headers did not arrive in time.")
            self.transport.close()


def with_headers_timeout(seconds: float) -> type[HeadersTimeoutProtocol]:
    """The protocol class with this header-read timeout, for uvicorn's ``Config.http``."""
    return type("HeadersTimeoutProtocol", (HeadersTimeoutProtocol,), {"headers_timeout_seconds": seconds})
