from django.conf import settings

from core.platform.lifecycle import Runtime


def test_the_cache_is_redis_with_a_readiness_check() -> None:
    from config.runtime import configure

    runtime = configure(Runtime())
    assert "cache" in [component.name for component in runtime.lifecycle.components]
    assert "cache" in [check.name for check in runtime.checks]
    assert settings.REDIS_URL.startswith("redis://")
