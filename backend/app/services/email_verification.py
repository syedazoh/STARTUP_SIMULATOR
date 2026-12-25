"""SHA-256 single-use email verification tokens + 6-digit codes and Resend delivery."""
from datetime import datetime, timezone
import hashlib
import hmac
import logging
import os
import secrets
import time
from typing import Any, Dict, Optional, Tuple

import httpx
from pymongo import ReturnDocument

from ..config import settings
from ..database.utils import ensure_unique_index, find_one

logger = logging.getLogger(__name__)

TOKEN_COLLECTION = "email_verification_tokens"
DEFAULT_TTL_SECONDS = 30 * 60  # 30 minutes
RESEND_COOLDOWN_SECONDS = 60
MAX_CODE_ATTEMPTS = 5
RESEND_API_URL = "https://api.resend.com/emails"


def hash_verification_token(raw_token: str) -> str:
    """Return the hex SHA-256 digest of a verification link token. Raw tokens are never stored."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_verification_code(email: str, raw_code: str) -> str:
    """Return the hex SHA-256 digest of an email-bound 6-digit verification code."""
    normalized = f"verify:{email.strip().lower()}:{raw_code.strip()}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


async def issue_verification_token(
    db,
    user_id: str,
    email: str,
    *,
    ttl_seconds: int = DEFAULT_TTL_SECONDS,
) -> Tuple[str, str, str]:
    """Create a fresh single-use SHA-256 link token + 6-digit code and supersede prior unused ones.

    Returns (raw_token, raw_code, token_hash).
    """
    coll = db[TOKEN_COLLECTION]
    await ensure_unique_index(coll, "token_hash")

    now = time.time()
    normalized_email = email.strip().lower()
    await coll.update_many(
        {"user_id": user_id, "used_ts": None},
        {"$set": {"used_ts": now, "superseded": True}},
    )

    raw_token = secrets.token_urlsafe(32)
    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    digest = hash_verification_token(raw_token)
    code_digest = hash_verification_code(normalized_email, raw_code)
    await coll.insert_one({
        "token_hash": digest,
        "code_hash": code_digest,
        "algorithm": "SHA-256",
        "user_id": user_id,
        "email": normalized_email,
        "created_ts": now,
        "expires_ts": now + ttl_seconds,
        "used_ts": None,
        "failed_attempts": 0,
        "superseded": False,
    })
    return raw_token, raw_code, digest


async def check_resend_cooldown(
    db,
    email: str,
    *,
    cooldown_seconds: int = RESEND_COOLDOWN_SECONDS,
) -> Tuple[bool, int]:
    """Return (allowed, retry_after_seconds) for resending a verification code/link."""
    normalized_email = email.strip().lower()
    cursor = db[TOKEN_COLLECTION].find({"email": normalized_email}).sort("created_ts", -1)
    recent = await cursor.to_list(length=1)
    if not recent:
        return True, 0
    elapsed = time.time() - float(recent[0].get("created_ts", 0))
    if elapsed < cooldown_seconds:
        return False, max(1, int(cooldown_seconds - elapsed))
    return True, 0


async def verify_email_token(db, raw_token: str) -> Dict[str, Any]:
    """Atomically verify a SHA-256 link token and mark the owning user's email as verified."""
    token = (raw_token or "").strip()
    if len(token) < 20 or len(token) > 256:
        return {"status": "invalid", "algorithm": "SHA-256"}

    coll = db[TOKEN_COLLECTION]
    digest = hash_verification_token(token)
    now = time.time()

    claimed = await coll.find_one_and_update(
        {
            "token_hash": digest,
            "used_ts": None,
            "expires_ts": {"$gt": now},
        },
        {"$set": {"used_ts": now, "verified_ts": now}},
        return_document=ReturnDocument.AFTER,
    )
    if claimed is not None:
        verified_at = datetime.now(timezone.utc)
        await db["users"].update_one(
            {"user_id": claimed["user_id"]},
            {"$set": {"email_verified": True, "email_verified_at": verified_at}},
        )
        return {
            "status": "success",
            "email": claimed.get("email", ""),
            "algorithm": "SHA-256",
        }

    existing = await find_one(coll, {"token_hash": digest})
    if existing is not None and existing.get("used_ts") is None and float(existing.get("expires_ts", 0)) <= now:
        return {"status": "expired", "email": existing.get("email", ""), "algorithm": "SHA-256"}

    return {"status": "invalid", "algorithm": "SHA-256"}


async def verify_email_code(db, email: str, raw_code: str) -> Dict[str, Any]:
    """Verify a 6-digit email verification code using its stored SHA-256 hash with attempt limiting."""
    normalized_email = (email or "").strip().lower()
    code = (raw_code or "").strip()
    if not normalized_email or len(code) != 6 or not code.isdigit():
        return {"status": "invalid", "email": normalized_email, "algorithm": "SHA-256"}

    coll = db[TOKEN_COLLECTION]
    cursor = coll.find({"email": normalized_email, "used_ts": None}).sort("created_ts", -1)
    active = await cursor.to_list(length=1)
    if not active:
        return {"status": "invalid", "email": normalized_email, "algorithm": "SHA-256"}

    doc = active[0]
    now = time.time()
    if float(doc.get("expires_ts", 0)) <= now:
        return {"status": "expired", "email": normalized_email, "algorithm": "SHA-256"}

    attempts = int(doc.get("failed_attempts", 0))
    if attempts >= MAX_CODE_ATTEMPTS:
        return {"status": "locked", "email": normalized_email, "algorithm": "SHA-256"}

    expected_hash = doc.get("code_hash") or ""
    submitted_hash = hash_verification_code(normalized_email, code)
    if not expected_hash or not hmac.compare_digest(expected_hash, submitted_hash):
        updated = await coll.find_one_and_update(
            {"token_hash": doc["token_hash"], "used_ts": None},
            {"$inc": {"failed_attempts": 1}},
            return_document=ReturnDocument.AFTER,
        )
        new_attempts = int((updated or {}).get("failed_attempts", attempts + 1))
        if new_attempts >= MAX_CODE_ATTEMPTS:
            await coll.update_one(
                {"token_hash": doc["token_hash"], "used_ts": None},
                {"$set": {"used_ts": now, "locked": True}},
            )
            return {"status": "locked", "email": normalized_email, "algorithm": "SHA-256"}
        return {"status": "invalid", "email": normalized_email, "algorithm": "SHA-256"}

    claimed = await coll.find_one_and_update(
        {
            "token_hash": doc["token_hash"],
            "used_ts": None,
            "expires_ts": {"$gt": now},
        },
        {"$set": {"used_ts": now, "verified_ts": now}},
        return_document=ReturnDocument.AFTER,
    )
    if claimed is None:
        return {"status": "invalid", "email": normalized_email, "algorithm": "SHA-256"}

    verified_at = datetime.now(timezone.utc)
    await db["users"].update_one(
        {"user_id": claimed["user_id"]},
        {"$set": {"email_verified": True, "email_verified_at": verified_at}},
    )
    return {"status": "success", "email": normalized_email, "algorithm": "SHA-256"}


def _safe_resend_error(response: httpx.Response) -> str:
    try:
        body = response.json()
        msg = body.get("message") if isinstance(body, dict) else None
        if isinstance(msg, str) and msg.strip():
            return msg.strip()[:240]
    except Exception:
        pass
    return f"Email provider returned HTTP {response.status_code}"


async def send_verification_email(
    email: str,
    raw_token: str,
    raw_code: str = "",
    *,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Send a 6-digit verification code + link via Resend REST API. Never calls external APIs during tests unless transport is injected."""
    base_url = (settings.app_url or "http://localhost:3000").rstrip("/")
    verify_url = f"{base_url}/verify-email?token={raw_token}"

    if transport is None and os.environ.get("PYTEST_CURRENT_TEST"):
        return {"sent": False, "mode": "test_sandbox"}

    api_key = (settings.resend_api_key or "").strip()
    if not api_key:
        logger.info("RESEND_API_KEY not configured; skipping live email send for verification.")
        return {"sent": False, "mode": "unconfigured", "error": "RESEND_API_KEY is not configured."}

    sender = (settings.resend_from_email or "onboarding@resend.dev").strip()
    code_block = (
        f"<div style=\"margin:16px 0 20px;padding:16px;border-radius:10px;background:#f3f4f6;text-align:center;\">"
        f"<div style=\"font-size:12px;text-transform:uppercase;letter-spacing:0.12em;color:#6b7280;margin-bottom:6px;\">Your 6-digit verification code</div>"
        f"<div style=\"font-family:'JetBrains Mono',Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.25em;color:#111827;\">{raw_code}</div>"
        f"</div>"
        if raw_code
        else ""
    )
    html_body = (
        "<div style=\"font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827;\">"
        "<h2 style=\"margin:0 0 12px;\">Verify your Startup Simulator email</h2>"
        "<p style=\"margin:0 0 14px;line-height:1.5;\">Enter the 6-digit verification code below on the verification screen, "
        "or click the button to verify in one step. Expires in 30 minutes.</p>"
        f"{code_block}"
        f"<p style=\"margin:0 0 22px;\"><a href=\"{verify_url}\" "
        "style=\"display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;\">"
        "Verify Email Address</a></p>"
        f"<p style=\"font-size:13px;color:#6b7280;word-break:break-all;\">Direct verification link:<br>{verify_url}</p>"
        "</div>"
    )
    code_text = f"Your 6-digit verification code: {raw_code}\n\n" if raw_code else ""
    text_body = (
        "Verify your Startup Simulator email\n\n"
        f"{code_text}"
        f"Or open this link within 30 minutes:\n{verify_url}\n"
    )

    try:
        async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
            response = await client.post(
                RESEND_API_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": sender,
                    "to": [email],
                    "subject": (f"{raw_code} is your Startup Simulator verification code" if raw_code else "Verify your Startup Simulator account"),
                    "html": html_body,
                    "text": text_body,
                },
            )
        if 200 <= response.status_code < 300:
            payload = response.json() if response.content else {}
            return {"sent": True, "mode": "resend", "provider_id": payload.get("id")}
        err = _safe_resend_error(response)
        logger.warning("Resend verification email returned HTTP %s: %s", response.status_code, err)
        return {"sent": False, "mode": "resend_error", "status_code": response.status_code, "error": err}
    except Exception:
        logger.warning("Resend verification email request failed")
        return {"sent": False, "mode": "resend_error", "error": "Could not reach Resend email service."}
