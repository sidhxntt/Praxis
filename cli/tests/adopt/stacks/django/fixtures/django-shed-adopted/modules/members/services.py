"""The rules of signing up and in. Views call these; these call the repository."""

from typing import Any

from django.contrib.auth import authenticate
from django.http import HttpRequest
from rest_framework.authtoken.models import Token
from rest_framework.exceptions import AuthenticationFailed

from . import repositories
from .models import User


def sign_up(data: dict[str, Any]) -> User:
    return repositories.create(data)


def sign_in(request: HttpRequest, email: str, password: str) -> tuple[Token, User]:
    user = authenticate(request, username=email.lower(), password=password)
    if user is None:
        raise AuthenticationFailed("Wrong address or password.")
    return repositories.token_of(user), user


# @praxis:service
