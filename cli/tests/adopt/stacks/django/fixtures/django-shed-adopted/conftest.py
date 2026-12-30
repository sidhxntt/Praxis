from typing import Any

import pytest
from django.test import TransactionTestCase


def pytest_collection_modifyitems(items: list[Any]) -> None:
    """Whatever uses the database is an integration test: the unit tests run without PostgreSQL."""
    for item in items:
        uses = {"db", "transactional_db", "django_db_setup"} & set(getattr(item, "fixturenames", ()))
        case = getattr(item, "cls", None)
        if (
            uses
            or item.get_closest_marker("django_db")
            or (isinstance(case, type) and issubclass(case, TransactionTestCase))
        ):
            item.add_marker(pytest.mark.integration)
