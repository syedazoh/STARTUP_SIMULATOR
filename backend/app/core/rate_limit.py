"""In-memory rate limiting.

A single-process, in-memory fixed-window limiter — fine for this app's
current single-instance deployment. Would need a shared store (e.g. Redis)
behind a real load balancer running more than one instance, since each
process would otherwise track its own independent window.
"""
import time
from collections import defaultdict
from typing import Dict, List, Optional

from fastapi import Depends, HTTPException, status

from ..api.deps import get_current_user
from ..models.auth_schemas import UserOut


class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: float, max_keys: int = 10_000):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_keys = max(1, max_keys)
        self._hits: Dict[str, List[float]] = defaultdict(list)
        self._ops = 0

    def _prune(self, window_start: float, max_keep: Optional[int] = None) -> None:
        expired = [k for k, v in self._hits.items() if not v or v[-1] < window_start]
        for k in expired:
            del self._hits[k]
        limit = self.max_keys if max_keep is None else max(0, max_keep)
        if len(self._hits) > limit:
            overflow = len(self._hits) - limit
            oldest = sorted(self._hits.items(), key=lambda kv: kv[1][-1] if kv[1] else 0.0)
            for k, _ in oldest[:overflow]:
                del self._hits[k]

    def check(self, key: str) -> None:
        now = time.monotonic()
        window_start = now - self.window_seconds
        self._ops += 1
        is_new = key not in self._hits
        if self._ops % 256 == 0 or (is_new and len(self._hits) >= self.max_keys):
            self._prune(
                window_start,
                max_keep=self.max_keys - 1 if is_new else self.max_keys,
            )
        hits = self._hits[key]
        while hits and hits[0] < window_start:
            hits.pop(0)
        if len(hits) >= self.max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded — please slow down.",
            )
        hits.append(now)


def rate_limit_dependency(limiter: RateLimiter):
    """Builds a FastAPI dependency that rate-limits per authenticated user
    against the given RateLimiter instance. Each RateLimiter keeps its own
    hit-tracking dict, so separate limiters (e.g. chat vs. task-creation)
    never share a bucket even for the same user."""
    async def _check(user: UserOut = Depends(get_current_user)) -> None:
        limiter.check(user.id)

    return _check
