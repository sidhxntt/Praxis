from datetime import date

import pytest
from rest_framework.exceptions import ValidationError

from modules.catalog.models import Tool
from modules.loans import services
from modules.members.models import User

pytestmark = pytest.mark.django_db


@pytest.fixture
def ada():
    return User.objects.create_user("ada@example.com", "a long enough one")


def test_a_late_tool_costs_more(ada, settings):
    settings.LATE_FEE_CENTS = 100
    tool = Tool.objects.create(name="Drill", kind="power", day_cents=300)
    loan = services.borrow(ada, tool.id, date(2026, 5, 1), 7)
    assert loan.price_cents == 1890
    assert services.bring_back(loan, date(2026, 5, 10)).late_cents == 200


def test_three_tools_at_a_time(ada):
    for index in range(3):
        tool = Tool.objects.create(name=f"Saw {index}", day_cents=100)
        services.borrow(ada, tool.id, date(2026, 5, 1), 1)
    with pytest.raises(ValidationError):
        services.borrow(ada, Tool.objects.create(name="Rake", day_cents=100).id, date(2026, 5, 1), 1)
