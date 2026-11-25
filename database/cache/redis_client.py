"""Redis client factory used for short-lived conversation memory."""
from __future__ import annotations

from functools import lru_cache


@lru_cache
def get_redis_client(url: str):
    """Return a decoded Redis client without connecting during application import."""
    try:
        import redis
    except ImportError as exc:  # pragma: no cover - depends on deployment extras
        raise RuntimeError("Redis memory requires the 'redis' package to be installed") from exc
    return redis.Redis.from_url(url, decode_responses=True)
