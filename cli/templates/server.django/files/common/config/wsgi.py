"""The WSGI entry point, used by `python manage.py runserver` in development.

Production serves config/asgi.py. Here the adapters start when the module loads and stop when
the process exits.
"""

import atexit
import os

from django.core.wsgi import get_wsgi_application

# @praxis:imports

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
# @praxis:config
application = get_wsgi_application()

from config.runtime import configure  # noqa: E402  (needs the settings loaded above)

platform = configure()
platform.lifecycle.start()
platform.state.started = True
atexit.register(platform.lifecycle.stop)
