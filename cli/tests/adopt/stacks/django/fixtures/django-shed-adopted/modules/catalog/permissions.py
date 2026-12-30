from rest_framework.permissions import SAFE_METHODS, BasePermission


class StaffWrites(BasePermission):
    message = "Only staff may change the catalog."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_staff)
