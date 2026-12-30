"""Data access for members: the only module that queries them."""

from typing import Any

from rest_framework.authtoken.models import Token

from .models import User


def address_is_taken(email: str) -> bool:
    return User.objects.filter(email__iexact=email).exists()


def create(data: dict[str, Any]) -> User:
    return User.objects.create_user(**data)


def token_of(user: User) -> Token:
    token, _ = Token.objects.get_or_create(user=user)
    return token
