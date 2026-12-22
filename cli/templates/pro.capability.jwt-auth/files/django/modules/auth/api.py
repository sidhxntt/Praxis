"""What other modules may use from auth: the permission their views require for a signed-in user."""

from rest_framework.permissions import IsAuthenticated

__all__ = ["IsAuthenticated"]
