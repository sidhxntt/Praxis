"""Feature flags (feature-flags): Waffle's database-managed flags with user, group and percentage rules."""

from django.http import HttpRequest
from waffle import flag_is_active


def is_enabled(request: HttpRequest, name: str) -> bool:
    """Whether the flag is on for this request; an unknown flag is off."""
    return bool(flag_is_active(request, name))
