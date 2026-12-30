"""Application-layer firewall middleware for FastAPI.

Provides defense-in-depth protections at the ASGI boundary:
- Host header validation against configured allowlist
- Path traversal, null-byte, and high-confidence attack-probe inspection
- Request payload size enforcement (Content-Length + streaming guard)
- Tiered sliding-window rate limiting (Redis-backed with in-memory fallback)
- Standard security response headers and PII-safe structured audit logging
"""

from __future__ import annotations

import hashlib
import logging
import re
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Iterable, Optional, Tuple
from urllib.parse import unquote

from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from ..config import settings

logger = logging.getLogger("autosim.firewall")

_AUTH_PATHS = (
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/auth/verify-email",
    "/api/auth/resend-verification",
)

_AI_PATH_MARKERS = (
    "/chat",
    "/ceo/plans",
    "/distributed-runs",
    "/images",
    "/knowledge/answer",
)

_UPLOAD_PATH_MARKERS = (
    "/retail",
    "/demo",
    "/knowledge",
    "/uploads",
    "/images",
)

_EXEMPT_RATE_LIMIT_PATHS = ("/health", "/api/health", "/api/auth/me")

_SUSPICIOUS_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("null_byte", re.compile(r"\x00|%00", re.IGNORECASE)),
    ("path_traversal", re.compile(r"(?:\.\./|\.\.\\|%2e%2e%2f|%2e%2e/|\.\.%2f|%2e%2e\\)", re.IGNORECASE)),
    ("xss_script_tag", re.compile(r"<\s*script\b|javascript\s*:", re.IGNORECASE)),
    ("sqli_probe", re.compile(r"(?:'|\")\s*(?:or|and)\s+\d+\s*=\s*\d+|union\s+all?\s+select\b", re.IGNORECASE)),
    ("sensitive_file_probe", re.compile(r"(?:/etc/passwd|/proc/self/environ|win\.ini|\.env(?:\b|$))", re.IGNORECASE)),
)

_SECURITY_HEADERS: Tuple[Tuple[bytes, bytes], ...] = (
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"strict-origin-when-cross-origin"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
    (b"x-firewall-protected", b"autosim-app-fw"),
)


class _RateLimitStore:
    """Sliding-window rate limiter using Redis when available, else bounded in-memory."""

    def __init__(self) -> None:
        self._memory: Dict[str, Deque[float]] = defaultdict(deque)
        self._redis = None
        self._redis_checked_url: Optional[str] = None
        self._redis_failed_until: float = 0.0

    def reset_memory(self) -> None:
        self._memory.clear()

    async def _get_redis(self):
        url = settings.redis_url
        if not url:
            return None
        now = time.monotonic()
        if now < self._redis_failed_until:
            return None
        if self._redis is not None and self._redis_checked_url == url:
            return self._redis
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(url, socket_connect_timeout=0.5, socket_timeout=0.5)
            await client.ping()
            self._redis = client
            self._redis_checked_url = url
            return client
        except Exception:
            self._redis = None
            self._redis_failed_until = now + 30.0
            return None

    async def check(self, key: str, limit: int, window_seconds: int = 60) -> Tuple[bool, int, int]:
        """Return (allowed, remaining, retry_after_seconds)."""
        now = time.time()
        window_start = now - window_seconds

        redis_client = await self._get_redis()
        if redis_client is not None:
            try:
                member = f"{now:.6f}-{hashlib.blake2b(key.encode(), digest_size=4).hexdigest()}"
                pipe = redis_client.pipeline()
                pipe.zremrangebyscore(key, 0, window_start)
                pipe.zcard(key)
                _, current_count = await pipe.execute()
                if int(current_count) >= limit:
                    oldest = await redis_client.zrange(key, 0, 0, withscores=True)
                    retry_after = max(1, int(window_seconds - (now - oldest[0][1]))) if oldest else window_seconds
                    return False, 0, retry_after
                pipe2 = redis_client.pipeline()
                pipe2.zadd(key, {member: now})
                pipe2.expire(key, window_seconds + 5)
                await pipe2.execute()
                remaining = max(0, limit - int(current_count) - 1)
                return True, remaining, 0
            except Exception:
                self._redis = None
                self._redis_failed_until = time.monotonic() + 30.0

        bucket = self._memory[key]
        while bucket and bucket[0] <= window_start:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(1, int(window_seconds - (now - bucket[0])))
            return False, 0, retry_after
        bucket.append(now)
        if len(self._memory) > 10000:
            # Prevent unbounded memory growth under distributed flood
            self._memory.clear()
        return True, max(0, limit - len(bucket)), 0


_rate_store = _RateLimitStore()


def reset_rate_limiter() -> None:
    """Reset in-memory rate limit buckets (intended for test isolation)."""
    _rate_store.reset_memory()


def _hash_ip(ip: str) -> str:
    return hashlib.sha256(ip.encode("utf-8")).hexdigest()[:12]


def _host_allowed(host_header: str, allowed_hosts: Iterable[str]) -> bool:
    if not host_header:
        return True
    host = host_header.split(":", 1)[0].strip().lower()
    for pattern in allowed_hosts:
        p = pattern.strip().lower()
        if not p:
            continue
        if p == "*" or host == p:
            return True
        if p.startswith("*.") and host.endswith(p[1:]) and len(host) > len(p) - 1:
            return True
    return False


def _extract_client_ip(scope: Scope) -> str:
    if settings.firewall_trust_proxy_headers:
        for k, v in scope.get("headers", []):
            if k.lower() == b"x-forwarded-for":
                first = v.decode("latin-1", errors="ignore").split(",")[0].strip()
                if first:
                    return first
            if k.lower() == b"x-real-ip":
                val = v.decode("latin-1", errors="ignore").strip()
                if val:
                    return val
    client = scope.get("client")
    return client[0] if client else "unknown"


def _rate_tier(method: str, path: str) -> Tuple[str, int]:
    for auth_prefix in _AUTH_PATHS:
        if path.startswith(auth_prefix):
            return "auth", settings.firewall_auth_rpm
    if method in ("POST", "PUT", "PATCH"):
        for ai_marker in _AI_PATH_MARKERS:
            if ai_marker in path:
                return "ai", settings.firewall_ai_rpm
    return "api", settings.firewall_api_rpm


def _max_body_for_path(path: str) -> int:
    for marker in _UPLOAD_PATH_MARKERS:
        if marker in path:
            return settings.firewall_max_upload_bytes
    return settings.firewall_max_body_bytes


def _inspect_target(raw_path: str, query_string: str) -> Optional[str]:
    decoded_path = unquote(raw_path)
    decoded_query = unquote(query_string)
    for text in (raw_path, decoded_path, query_string, decoded_query):
        if not text:
            continue
        for rule_name, pattern in _SUSPICIOUS_PATTERNS:
            if pattern.search(text):
                return rule_name
    return None


class ApplicationFirewallMiddleware:
    """ASGI application firewall middleware."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not settings.firewall_enabled:
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        raw_path = scope.get("raw_path", b"").decode("latin-1", errors="ignore") or scope.get("path", "/")
        path = scope.get("path", "/")
        query_string = scope.get("query_string", b"").decode("latin-1", errors="ignore")
        headers = {k.lower(): v.decode("latin-1", errors="ignore") for k, v in scope.get("headers", [])}
        client_ip = _extract_client_ip(scope)

        # 1. Host header validation
        host_header = headers.get(b"host", "")
        if not _host_allowed(host_header, settings.firewall_allowed_hosts):
            logger.warning("firewall_block rule=invalid_host ip_hash=%s method=%s path=%s", _hash_ip(client_ip), method, path)
            response = JSONResponse(
                {"detail": "Invalid Host header", "rule": "invalid_host"},
                status_code=400,
            )
            await response(scope, receive, send)
            return

        # 2. Path & query hygiene / attack-probe inspection
        matched_rule = _inspect_target(raw_path, query_string)
        if matched_rule:
            logger.warning("firewall_block rule=%s ip_hash=%s method=%s path=%s", matched_rule, _hash_ip(client_ip), method, path)
            response = JSONResponse(
                {"detail": "Request blocked by application firewall", "rule": matched_rule},
                status_code=403,
            )
            await response(scope, receive, send)
            return

        # 3. Content-Length fast-fail payload size check
        max_bytes = _max_body_for_path(path)
        content_length_raw = headers.get(b"content-length")
        if content_length_raw is not None:
            try:
                content_length = int(content_length_raw)
            except ValueError:
                content_length = -1
            if content_length < 0 or content_length > max_bytes:
                logger.warning("firewall_block rule=payload_too_large ip_hash=%s method=%s path=%s size=%s", _hash_ip(client_ip), method, path, content_length)
                response = JSONResponse(
                    {"detail": f"Request payload exceeds maximum allowed size ({max_bytes} bytes)", "rule": "payload_too_large"},
                    status_code=413,
                )
                await response(scope, receive, send)
                return

        # 4. Tiered sliding-window rate limiting
        rate_headers: Tuple[Tuple[bytes, bytes], ...] = ()
        if settings.firewall_rate_limit_enabled and method != "OPTIONS" and path not in _EXEMPT_RATE_LIMIT_PATHS:
            tier, limit = _rate_tier(method, path)
            bucket_key = f"fw:rl:{tier}:{_hash_ip(client_ip)}"
            allowed, remaining, retry_after = await _rate_store.check(bucket_key, limit, window_seconds=60)
            if not allowed:
                logger.warning("firewall_block rule=rate_limit_%s ip_hash=%s method=%s path=%s", tier, _hash_ip(client_ip), method, path)
                response = JSONResponse(
                    {"detail": "Too many requests. Please slow down and try again.", "rule": f"rate_limit_{tier}"},
                    status_code=429,
                    headers={
                        "Retry-After": str(retry_after),
                        "X-RateLimit-Limit": str(limit),
                        "X-RateLimit-Remaining": "0",
                    },
                )
                await response(scope, receive, send)
                return
            rate_headers = (
                (b"x-ratelimit-limit", str(limit).encode("ascii")),
                (b"x-ratelimit-remaining", str(remaining).encode("ascii")),
            )

        # 5. Streaming body size guard (for chunked requests without Content-Length)
        received_bytes = 0
        body_exceeded = False

        async def guarded_receive() -> Message:
            nonlocal received_bytes, body_exceeded
            message = await receive()
            if message["type"] == "http.request":
                chunk = message.get("body", b"")
                received_bytes += len(chunk)
                if received_bytes > max_bytes:
                    body_exceeded = True
                    raise _PayloadTooLargeError()
            return message

        # 6. Inject security & rate-limit headers on response start
        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                existing = list(message.get("headers", []))
                existing_keys = {k.lower() for k, _ in existing}
                for k, v in _SECURITY_HEADERS + rate_headers:
                    if k not in existing_keys:
                        existing.append((k, v))
                message = {**message, "headers": existing}
            await send(message)

        try:
            await self.app(scope, guarded_receive, send_with_headers)
        except _PayloadTooLargeError:
            logger.warning("firewall_block rule=stream_payload_too_large ip_hash=%s method=%s path=%s", _hash_ip(client_ip), method, path)
            response = JSONResponse(
                {"detail": f"Request payload exceeds maximum allowed size ({max_bytes} bytes)", "rule": "payload_too_large"},
                status_code=413,
            )
            await response(scope, receive, send)


class _PayloadTooLargeError(Exception):
    """Internal sentinel raised when a streamed request body exceeds max_bytes."""
