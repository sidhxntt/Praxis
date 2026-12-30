from typing import Any

from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from . import repositories
from .models import User


class MemberSerializer(serializers.ModelSerializer[User]):
    class Meta:
        model = User
        fields = ["id", "email", "nickname", "is_staff"]


class SignupSerializer(serializers.Serializer[Any]):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, validators=[validate_password])
    nickname = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")

    def validate_email(self, value: str) -> str:
        if repositories.address_is_taken(value):
            raise serializers.ValidationError("This address has an account already.")
        return value


class LoginSerializer(serializers.Serializer[Any]):
    email = serializers.EmailField()
    password = serializers.CharField()


class SessionSerializer(serializers.Serializer[Any]):
    """What signing in answers."""

    token = serializers.CharField()
    member = MemberSerializer()


# @praxis:schemas
