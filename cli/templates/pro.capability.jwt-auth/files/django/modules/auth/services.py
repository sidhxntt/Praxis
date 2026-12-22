"""What the API says about a signed-in user."""

from typing import Any


def describe(user: Any) -> dict[str, Any]:
    return {"user": {"id": str(user.pk), "username": user.get_username(), "email": user.email or None}}
