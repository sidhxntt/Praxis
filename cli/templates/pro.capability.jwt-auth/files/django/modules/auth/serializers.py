from typing import Any

from rest_framework import serializers


class UserSerializer(serializers.Serializer[dict[str, Any]]):
    id = serializers.CharField()
    username = serializers.CharField()
    email = serializers.EmailField(allow_null=True)


class MeSerializer(serializers.Serializer[dict[str, Any]]):
    """The signed-in user."""

    user = UserSerializer()
