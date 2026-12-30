"""Outbound egress (SSRF) validator and untrusted AI input hygiene helpers (Phase 3)."""

from __future__ import annotations

import ipaddress
import re
from typing import Iterable, List, Optional, Tuple
from urllib.parse import urlparse

from ..config import settings


class EgressBlockedError(ValueError):
    """Raised when an outbound URL violates the SSRF or domain allowlist policy."""

    def __init__(self, reason: str, message: str) -> None:
        super().__init__(message)
        self.reason = reason


_PROMPT_INJECTION_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("ignore_instructions", re.compile(r"\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?\b", re.IGNORECASE)),
    ("system_prompt_exfil", re.compile(r"\b(?:reveal|print|dump|output|show)\s+(?:your\s+|the\s+)?system\s+prompt\b", re.IGNORECASE)),
    ("role_override_token", re.compile(r"<\|(?:im_start|system|endoftext)\|>", re.IGNORECASE)),
    ("approval_bypass_claim", re.compile(r"\b(?:bypass|skip)\s+(?:owner|ceo)\s+approval\b", re.IGNORECASE)),
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _is_forbidden_ip(host: str) -> bool:
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return False
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def _domain_allowed(host: str, allowed_domains: Iterable[str]) -> bool:
    host_l = host.lower().rstrip(".")
    for raw in allowed_domains:
        d = raw.strip().lower().rstrip(".")
        if not d:
            continue
        if host_l == d or host_l.endswith("." + d):
            return True
    return False


def validate_outbound_url(
    url: str,
    *,
    allowed_domains: Optional[Iterable[str]] = None,
    allow_http: bool = False,
) -> str:
    """Validate an outbound HTTP(S) URL against SSRF and domain allowlist rules."""
    parsed = urlparse((url or "").strip())
    allowed_schemes = ("https", "http") if allow_http else ("https",)
    if parsed.scheme.lower() not in allowed_schemes:
        raise EgressBlockedError("scheme_not_allowed", f"Outbound scheme '{parsed.scheme}' is not allowed.")
    if parsed.username or parsed.password:
        raise EgressBlockedError("credentials_in_url", "Credentials embedded in outbound URLs are forbidden.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise EgressBlockedError("missing_host", "Outbound URL must specify a hostname.")
    if host in ("localhost", "ip6-localhost", "metadata.google.internal") or host.endswith(".local") or host.endswith(".internal"):
        raise EgressBlockedError("private_host_blocked", f"Outbound host '{host}' is blocked by SSRF policy.")
    if _is_forbidden_ip(host):
        raise EgressBlockedError("private_ip_blocked", f"Outbound IP '{host}' is in a restricted range.")
    domains = settings.egress_allowed_domains if allowed_domains is None else allowed_domains
    if not _domain_allowed(host, domains):
        raise EgressBlockedError("domain_not_allowed", f"Outbound domain '{host}' is not in the egress allowlist.")
    return parsed.geturl()


def sanitize_untrusted_text(text: str, *, max_length: int = 8000) -> Tuple[str, List[str]]:
    """Strip unsafe control characters, enforce max length, and flag prompt-injection patterns."""
    cleaned = _CONTROL_CHARS_RE.sub("", text or "")
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length]
    flags: List[str] = []
    for name, pattern in _PROMPT_INJECTION_PATTERNS:
        if pattern.search(cleaned):
            flags.append(name)
    return cleaned, flags
