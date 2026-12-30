import pytest

from modules.catalog.pricing import deposit_cents, rental_cents


@pytest.mark.parametrize(("days", "cents"), [(1, 300), (6, 1800), (7, 1890), (10, 2700)])
def test_a_week_costs_a_tenth_less(days, cents):
    assert rental_cents(300, days) == cents


def test_a_power_tool_needs_more_deposit():
    assert (deposit_cents(300, "power"), deposit_cents(300, "hand")) == (3000, 1200)
