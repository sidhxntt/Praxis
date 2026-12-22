"""The header-read timeout (core/http/server.py) on a real uvicorn server on loopback."""

import asyncio
import socket
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

import uvicorn

from core.http.server import with_headers_timeout

HEADERS_TIMEOUT = 0.3
REQUEST = b"GET / HTTP/1.1\r\nHost: localhost\r\n\r\n"


async def app(
    scope: MutableMapping[str, Any],
    receive: Callable[[], Awaitable[MutableMapping[str, Any]]],
    send: Callable[[MutableMapping[str, Any]], Awaitable[None]],
) -> None:
    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-length", b"2")]})
    await send({"type": "http.response.body", "body": b"ok"})


async def scenario(client: Callable[[int], Awaitable[None]]) -> None:
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]
    config = uvicorn.Config(
        app, http=with_headers_timeout(HEADERS_TIMEOUT), lifespan="off", log_level="error", timeout_keep_alive=5
    )
    server = uvicorn.Server(config)
    task = asyncio.create_task(server.serve(sockets=[listener]))
    try:
        while not server.started:
            await asyncio.sleep(0.01)
        await client(port)
    finally:
        server.should_exit = True
        await task


async def closed_within(reader: asyncio.StreamReader, seconds: float) -> bool:
    try:
        return await asyncio.wait_for(reader.read(), seconds) == b""
    except TimeoutError:
        return False


def test_a_connection_whose_headers_never_finish_is_closed() -> None:
    async def client(port: int) -> None:
        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        writer.write(b"GET / HTTP/1.1\r\nHost: localhost\r\n")
        await writer.drain()
        assert await closed_within(reader, HEADERS_TIMEOUT + 2)
        writer.close()

    asyncio.run(scenario(client))


def test_a_silent_connection_is_closed() -> None:
    async def client(port: int) -> None:
        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        assert await closed_within(reader, HEADERS_TIMEOUT + 2)
        writer.close()

    asyncio.run(scenario(client))


def test_requests_on_a_kept_alive_connection_are_served_after_an_idle_pause() -> None:
    async def client(port: int) -> None:
        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        for _ in range(2):
            writer.write(REQUEST)
            await writer.drain()
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 2)
            assert head.startswith(b"HTTP/1.1 200")
            assert await asyncio.wait_for(reader.readexactly(2), 2) == b"ok"
            # Idle for longer than the header timeout, shorter than the keep-alive timeout.
            await asyncio.sleep(HEADERS_TIMEOUT * 2)
        writer.close()

    asyncio.run(scenario(client))
