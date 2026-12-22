"""WebSocket rooms (realtime): /ws/v1/rooms/<room>, broadcast through the Redis channel layer.

The ASGI composition root (config/asgi.py) routes WebSocket connections here; a socket whose
Origin host is not in ALLOWED_HOSTS is refused (cross-site WebSocket hijacking). Messages are
JSON {"message": "..."} of at most 4096 characters; anything else closes the socket (4400).
"""

import re
from typing import Any

from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.urls import re_path

ROOM_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
MAX_MESSAGE = 4096


class RoomConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self) -> None:
        room = self.scope["url_route"]["kwargs"]["room"]
        if not ROOM_PATTERN.fullmatch(room):
            await self.close(code=4400)
            return
        self.room_group_name = f"room.{room}"
        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code: int) -> None:
        if hasattr(self, "room_group_name"):
            await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive_json(self, content: Any, **kwargs: Any) -> None:
        message = content.get("message") if isinstance(content, dict) else None
        if not isinstance(message, str) or not message or len(message) > MAX_MESSAGE:
            await self.close(code=4400)
            return
        await self.channel_layer.group_send(self.room_group_name, {"type": "room.message", "message": message})

    async def room_message(self, event: dict[str, Any]) -> None:
        await self.send_json({"message": event["message"]})


websocket_urlpatterns = [
    re_path(r"^ws/v1/rooms/(?P<room>[a-zA-Z0-9_-]{1,64})$", RoomConsumer.as_asgi()),
]
