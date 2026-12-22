import json
from typing import Any

import pytest
from django.contrib.auth import get_user_model
from django.test import Client


def error_of(response: Any) -> dict[str, Any]:
    body: dict[str, Any] = json.loads(response.content)["error"]
    return body


def test_me_without_a_token_is_the_401_envelope(client: Client) -> None:
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    assert response["WWW-Authenticate"].startswith("Bearer")
    assert error_of(response)["code"] == "unauthorized"


def test_a_forged_token_is_refused(client: Client) -> None:
    response = client.get("/api/v1/me", HTTP_AUTHORIZATION="Bearer forged.token.value")
    assert response.status_code == 401


@pytest.mark.integration
@pytest.mark.django_db
def test_sign_in_rotate_and_revoke(client: Client) -> None:
    get_user_model().objects.create_user(username="ada@example.com", email="ada@example.com", password="pw-0123456789")
    pair = client.post(
        "/api/v1/auth/token",
        {"username": "ada@example.com", "password": "pw-0123456789"},
        content_type="application/json",
    ).json()
    me = client.get("/api/v1/me", HTTP_AUTHORIZATION=f"Bearer {pair['access']}")
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "ada@example.com"
    wrong = client.post(
        "/api/v1/auth/token", {"username": "ada@example.com", "password": "nope"}, content_type="application/json"
    )
    assert wrong.status_code == 401
    rotated = client.post("/api/v1/auth/token/refresh", {"refresh": pair["refresh"]}, content_type="application/json")
    assert rotated.status_code == 200
    reused = client.post("/api/v1/auth/token/refresh", {"refresh": pair["refresh"]}, content_type="application/json")
    assert reused.status_code == 401
    new_refresh = rotated.json()["refresh"]
    revoked = client.post("/api/v1/auth/token/revoke", {"refresh": new_refresh}, content_type="application/json")
    assert revoked.status_code == 200
    again = client.post("/api/v1/auth/token/refresh", {"refresh": new_refresh}, content_type="application/json")
    assert again.status_code == 401
