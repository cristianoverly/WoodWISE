"""Simple per-user in-memory rate limit for Gemini requests.

The counters reset when the API process restarts. For a multi-worker or
production deployment, move this limiter to a shared store such as Redis.
"""
from collections import defaultdict, deque
import threading
import time

from ..errors import ApiError

WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 15

_lock = threading.Lock()
_requests = defaultdict(deque)


def check_ai_rate_limit(user_id: str) -> None:
    now = time.monotonic()
    with _lock:
        recent = _requests[user_id]
        while recent and now - recent[0] >= WINDOW_SECONDS:
            recent.popleft()
        if len(recent) >= MAX_REQUESTS_PER_WINDOW:
            raise ApiError(
                429,
                "ai_rate_limited",
                "Too many AI requests. Please wait a minute before trying again.",
            )
        recent.append(now)
