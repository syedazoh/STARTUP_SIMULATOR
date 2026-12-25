"""SHA-256 single-use password reset codes and Resend delivery."""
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
from ..core.security import hash_password
from ..database.utils import ensure_unique_index

logger = logging.getLogger(__name__)

RESET_COLLECTION = "password_reset_tokens"
RESET_TTL_SECONDS = 15 * 60  # 15 minutes
RESET_COOLDOWN_SECONDS = 60
MAX_RESET_ATTEMPTS = 5
RESEND_API_URL = "https://api.resend.com/emails"


def hash_reset_code(email: str, raw_code: str) -> str:
    """Return the hex SHA-256 digest of an email-bound 6-digit password reset code."""
    normalized = f"reset:{email.strip().lower()}:{raw_code.strip()}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


async def issue_reset_code(
    db,
    user_id: str,
    email: str,
    *,
    ttl_seconds: int = RESET_TTL_SECONDS,
) -> Tuple[str, str]:
    """Issue a single-use 6-digit SHA-256 reset code and supersede any prior unused reset codes."""
    coll = db[RESET_COLLECTION]
    await ensure_unique_index(coll, "code_hash")

    now = time.time()
    normalized_email = email.strip().lower()
    await coll.update_many(
        {"user_id": user_id, "used_ts": None},
        {"$set": {"used_ts": now, "superseded": True}},
    )

    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    digest = hash_reset_code(normalized_email, raw_code)
    await coll.insert_one({
        "code_hash": digest,
        "algorithm": "SHA-256",
        "user_id": user_id,
        "email": normalized_email,
        "created_ts": now,
        "expires_ts": now + ttl_seconds,
        "used_ts": None,
        "failed_attempts": 0,
        "superseded": False,
    })
    return raw_code, digest


async def check_reset_cooldown(
    db,
    email: str,
    *,
    cooldown_seconds: int = RESET_COOLDOWN_SECONDS,
) -> Tuple[bool, int]:
    """Return (allowed, retry_after_seconds) for requesting a password reset code."""
    normalized_email = email.strip().lower()
    cursor = db[RESET_COLLECTION].find({"email": normalized_email}).sort("created_ts", -1)
    recent = await cursor.to_list(length=1)
    if not recent:
        return True, 0
    elapsed = time.time() - float(recent[0].get("created_ts", 0))
    if elapsed < cooldown_seconds:
        return False, max(1, int(cooldown_seconds - elapsed))
    return True, 0


async def reset_password_with_code(
    db,
    email: str,
    raw_code: str,
    new_password: str,
) -> Dict[str, Any]:
    """Verify a 6-digit SHA-256 reset code atomically, update password with bcrypt, and revoke all sessions."""
    normalized_email = (email or "").strip().lower()
    code = (raw_code or "").strip()
    if not normalized_email or len(code) != 6 or not code.isdigit():
        return {"status": "invalid", "algorithm": "SHA-256"}

    coll = db[RESET_COLLECTION]
    cursor = coll.find({"email": normalized_email, "used_ts": None}).sort("created_ts", -1)
    active = await cursor.to_list(length=1)
    if not active:
        return {"status": "invalid", "algorithm": "SHA-256"}

    doc = active[0]
    now = time.time()
    if float(doc.get("expires_ts", 0)) <= now:
        return {"status": "expired", "algorithm": "SHA-256"}

    attempts = int(doc.get("failed_attempts", 0))
    if attempts >= MAX_RESET_ATTEMPTS:
        return {"status": "locked", "algorithm": "SHA-256"}

    expected_hash = doc.get("code_hash") or ""
    submitted_hash = hash_reset_code(normalized_email, code)
    if not expected_hash or not hmac.compare_digest(expected_hash, submitted_hash):
        updated = await coll.find_one_and_update(
            {"code_hash": doc["code_hash"], "used_ts": None},
            {"$inc": {"failed_attempts": 1}},
            return_document=ReturnDocument.AFTER,
        )
        new_attempts = int((updated or {}).get("failed_attempts", attempts + 1))
        if new_attempts >= MAX_RESET_ATTEMPTS:
            await coll.update_one(
                {"code_hash": doc["code_hash"], "used_ts": None},
                {"$set": {"used_ts": now, "locked": True}},
            )
            return {"status": "locked", "algorithm": "SHA-256"}
        return {"status": "invalid", "algorithm": "SHA-256"}

    claimed = await coll.find_one_and_update(
        {
            "code_hash": doc["code_hash"],
            "used_ts": None,
            "expires_ts": {"$gt": now},
        },
        {"$set": {"used_ts": now, "completed_ts": now}},
        return_document=ReturnDocument.AFTER,
    )
    if claimed is None:
        return {"status": "invalid", "algorithm": "SHA-256"}

    verified_at = datetime.now(timezone.utc)
    await db["users"].update_one(
        {"user_id": claimed["user_id"]},
        {
            "$set": {
                "hashed_password": hash_password(new_password),
                "email_verified": True,
                "email_verified_at": verified_at,
                "password_reset_at": verified_at,
            }
        },
    )
    # Revoke all existing sessions for this user after a password reset.
    await db["sessions"].update_many(
        {"user_id": claimed["user_id"], "revoked": False},
        {"$set": {"revoked": True}},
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


async def send_password_reset_email(
    email: str,
    raw_code: str,
    *,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Send a 6-digit password reset code via Resend REST API."""
    if transport is None and os.environ.get("PYTEST_CURRENT_TEST"):
        return {"sent": False, "mode": "test_sandbox"}

    api_key = (settings.resend_api_key or "").strip()
    if not api_key:
        logger.info("RESEND_API_KEY not configured; skipping live password reset email.")
        return {"sent": False, "mode": "unconfigured", "error": "RESEND_API_KEY is not configured."}

    sender = (settings.resend_from_email or "onboarding@resend.dev").strip()
    base_url = (settings.app_url or "http://localhost:3000").rstrip("/")
    reset_page = f"{base_url}/forgot-password?email={email}"

    html_body = (
        "<div style=\"font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827;\">"
        "<h2 style=\"margin:0 0 12px;\">Reset your Startup Simulator password</h2>"
        "<p style=\"margin:0 0 14px;line-height:1.5;\">Enter this single-use 6-digit reset code on the password reset page. "
        "It expires in 15 minutes.</p>"
        "<div style=\"margin:16px 0 20px;padding:16px;border-radius:10px;background:#f3f4f6;text-align:center;\">"
        "<div style=\"font-size:12px;text-transform:uppercase;letter-spacing:0.12em;color:#6b7280;margin-bottom:6px;\">Password reset code</div>"
        f"<div style=\"font-family:'JetBrains Mono',Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.25em;color:#111827;\">{raw_code}</div>"
        "</div>"
        f"<p style=\"font-size:13px;color:#6b7280;\">Reset page: <a href=\"{reset_page}\">{reset_page}</a></p>"
        "<p style=\"font-size:12px;color:#9ca3af;\">If you did not request a password reset, you can safely ignore this email.</p>"
        "</div>"
    )
    text_body = (
        "Reset your Startup Simulator password\n\n"
        f"Your 6-digit reset code: {raw_code}\n"
        f"Expires in 15 minutes.\nReset page: {reset_page}\n"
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
                    "subject": f"{raw_code} is your Startup Simulator password reset code",
                    "html": html_body,
                    "text": text_body,
                },
            )
        if 200 <= response.status_code < 300:
            payload = response.json() if response.content else {}
            return {"sent": True, "mode": "resend", "provider_id": payload.get("id")}
        err = _safe_resend_error(response)
        logger.warning("Resend password reset email returned HTTP %s: %s", response.status_code, err)
        return {"sent": False, "mode": "resend_error", "status_code": response.status_code, "error": err}
    except Exception:
        logger.warning("Resend password reset email request failed")
        return {"sent": False, "mode": "resend_error", "error": "Could not reach Resend email service."}
