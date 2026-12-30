import secrets

LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def new_code():
    """What is written on the tool, without letters that look like digits."""
    return "T-" + "".join(secrets.choice(LETTERS) for _ in range(8))
