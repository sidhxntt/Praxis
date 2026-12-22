from django.apps import AppConfig


class AuthConfig(AppConfig):
    name = "modules.auth"
    # "auth" is django.contrib.auth's label.
    label = "praxis_auth"
    verbose_name = "Authentication"
