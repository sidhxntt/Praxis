from typing import Any

from rest_framework.permissions import BasePermission
from rest_framework.request import Request


class HasScopedPermission(BasePermission):
    """The default permission (fine-grained-auth): signed in, and every permission the view lists.

    A view declares ``required_permissions = ("app_label.codename", ...)``; Django's user and group
    permissions decide. Views that anyone may call set ``permission_classes = [AllowAny]``.
    """

    def has_permission(self, request: Request, view: Any) -> bool:
        if not request.user or not request.user.is_authenticated:
            return False
        required_permissions = tuple(getattr(view, "required_permissions", ()))
        return request.user.has_perms(required_permissions)
