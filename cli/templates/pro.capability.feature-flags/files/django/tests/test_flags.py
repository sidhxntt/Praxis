import pytest
from django.contrib.auth.models import AnonymousUser
from django.test import RequestFactory
from waffle import get_waffle_flag_model

from core.platform.flags import is_enabled


@pytest.mark.integration
@pytest.mark.django_db
def test_flags_on_off_and_unknown() -> None:
    flags = get_waffle_flag_model()
    flags.objects.create(name="tests-on", everyone=True)
    flags.objects.create(name="tests-off", everyone=False)
    request = RequestFactory().get("/")
    request.user = AnonymousUser()
    assert is_enabled(request, "tests-on") is True
    assert is_enabled(request, "tests-off") is False
    assert is_enabled(request, "tests-unknown") is False
