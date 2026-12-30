"""The name the host starts: `gunicorn shed.wsgi`. The entry point is config/wsgi.py."""

from config.wsgi import application

__all__ = ["application"]
