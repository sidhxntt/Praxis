"""What borrowing a tool costs."""

WEEK = 7


def rental_cents(day_cents, days):
    """A tenth less from a week on, and never less than a day."""
    if days < 1:
        raise ValueError("A loan takes a day at least")
    total = day_cents * days
    if days >= WEEK:
        total = total * 90 // 100
    return max(total, day_cents)


def deposit_cents(day_cents, kind):
    return day_cents * 10 if kind == "power" else day_cents * 4
