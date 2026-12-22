"""The Redis cache adapter (redis-cache): Django's default cache, the rate-limit counters and its readiness check.

The cache backend is django-redis on REDIS_URL (config/settings/base.py). ``start`` checks Redis
answers, so the process does not report ready without it; /api/v1/health/ready turns 503 while
Redis is unreachable and 200 again once it is back.
"""

from django.core.cache import caches
from django_redis import get_redis_connection


def check_cache() -> None:
    """The readiness check: one PING to the cache's Redis."""
    if not get_redis_connection("default").ping():
        raise ConnectionError("Redis did not answer PING")


class Cache:
    name = "cache"

    def start(self) -> None:
        check_cache()

    def stop(self) -> None:
        caches["default"].close()
