import pytest
from rest_framework.test import APIClient

from modules.members.models import User

pytestmark = pytest.mark.django_db


def test_a_member_signs_up_and_in():
    api = APIClient()
    body = {"email": "Ada@example.com", "password": "a long enough one"}
    assert api.post("/api/signup/", body).status_code == 201
    assert User.objects.get().email == "ada@example.com"
    token = api.post("/api/login/", body).json()["token"]
    assert api.get("/api/me/", headers={"Authorization": f"Token {token}"}).json()["is_staff"] is False


def test_a_wrong_password_is_refused():
    User.objects.create_user("ada@example.com", "a long enough one")
    response = APIClient().post("/api/login/", {"email": "ada@example.com", "password": "another one"})
    assert response.status_code == 403
