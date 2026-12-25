"""Direct Google OAuth 2.0 + PKCE (SHA-256) exchange and OIDC ID token verification."""
import base64
from datetime import datetime, timezone
import hashlib
import logging
import time
from typing import Any, Dict, Optional
from uuid import uuid4

from fastapi import HTTPException, status
import httpx
from jose import JWTError, jwt

from ..config import settings
from ..core.crypto import encrypt_data_key, generate_data_key
from ..database.utils import ensure_unique_index, find_one

logger = logging.getLogger(__name__)

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = {"https://accounts.google.com", "accounts.google.com"}

_JWKS_CACHE: Dict[str, Any] = {"keys": None, "fetched_ts": 0.0}
_JWKS_TTL_SECONDS = 3600


def is_google_oauth_configured() -> bool:
    return bool((settings.google_client_id or "").strip() and (settings.google_client_secret or "").strip())


def pkce_s256_challenge(code_verifier: str) -> str:
    """Compute RFC 7636 PKCE S256 challenge using SHA-256."""
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


async def _fetch_google_jwks(
    *,
    force_refresh: bool = False,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    now = time.time()
    if (
        not force_refresh
        and transport is None
        and _JWKS_CACHE["keys"] is not None
        and (now - _JWKS_CACHE["fetched_ts"]) < _JWKS_TTL_SECONDS
    ):
        return _JWKS_CACHE["keys"]

    try:
        async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
            resp = await client.get(GOOGLE_JWKS_URL)
        resp.raise_for_status()
        jwks = resp.json()
        if not isinstance(jwks, dict) or not isinstance(jwks.get("keys"), list):
            raise ValueError("Invalid JWKS payload")
    except Exception:
        logger.warning("Failed to fetch Google JWKS")
        raise HTTPException(status_code=503, detail="Google authentication service unavailable")

    if transport is None:
        _JWKS_CACHE["keys"] = jwks
        _JWKS_CACHE["fetched_ts"] = now
    return jwks


async def verify_google_id_token(
    id_token: str,
    *,
    expected_client_id: Optional[str] = None,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Verify Google's RS256 OIDC ID token signature, audience, issuer, expiry, and verified email."""
    client_id = (expected_client_id or settings.google_client_id or "").strip()
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in is not configured")

    try:
        header = jwt.get_unverified_header(id_token)
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid Google ID token")

    kid = header.get("kid")
    jwks = await _fetch_google_jwks(transport=transport)
    key = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    if key is None:
        jwks = await _fetch_google_jwks(force_refresh=True, transport=transport)
        key = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    if key is None:
        raise HTTPException(status_code=401, detail="Google signing key not recognized")

    try:
        claims = jwt.decode(
            id_token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            options={"verify_at_hash": False, "require_exp": True, "require_sub": True},
        )
    except JWTError:
        raise HTTPException(status_code=401, detail="Google ID token verification failed")

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise HTTPException(status_code=401, detail="Invalid Google token issuer")

    email = str(claims.get("email") or "").strip().lower()
    if not email or claims.get("email_verified") is not True:
        raise HTTPException(status_code=403, detail="Google account email must be verified")

    sub = str(claims.get("sub") or "").strip()
    if not sub:
        raise HTTPException(status_code=401, detail="Missing Google subject claim")

    return {"sub": sub, "email": email, "name": str(claims.get("name") or "").strip()}


async def exchange_google_code(
    code: str,
    code_verifier: str,
    redirect_uri: Optional[str] = None,
    *,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Exchange OAuth authorization code + PKCE code_verifier at Google's token endpoint."""
    if not is_google_oauth_configured():
        raise HTTPException(status_code=503, detail="Google sign-in is not configured")

    allowed_redirect = (settings.google_redirect_uri or "http://localhost:3000/auth/callback").strip()
    effective_redirect = (redirect_uri or allowed_redirect).strip()
    if effective_redirect != allowed_redirect:
        raise HTTPException(status_code=400, detail="Invalid Google redirect URI")

    try:
        async with httpx.AsyncClient(timeout=12.0, transport=transport) as client:
            resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "client_id": settings.google_client_id.strip(),
                    "client_secret": settings.google_client_secret.strip(),
                    "code": code,
                    "code_verifier": code_verifier,
                    "grant_type": "authorization_code",
                    "redirect_uri": effective_redirect,
                },
                headers={"Accept": "application/json"},
            )
    except Exception:
        logger.warning("Google token exchange network error")
        raise HTTPException(status_code=503, detail="Could not reach Google authentication service")

    if resp.status_code != 200:
        logger.warning("Google token exchange rejected with HTTP %s", resp.status_code)
        raise HTTPException(status_code=401, detail="Google authorization code exchange failed")

    token_data = resp.json()
    id_token = token_data.get("id_token")
    if not isinstance(id_token, str) or len(id_token) < 20:
        raise HTTPException(status_code=401, detail="Google did not return an ID token")

    return await verify_google_id_token(id_token, transport=transport)


async def resolve_or_create_google_user(db, google_identity: Dict[str, Any]) -> Dict[str, Any]:
    """Find an existing Google user or safely provision a new owner account."""
    users = db["users"]
    await ensure_unique_index(users, "email")

    sub = google_identity["sub"]
    email = google_identity["email"].lower()

    existing_by_sub = await find_one(users, {"google_sub": sub})
    if existing_by_sub is not None:
        if not existing_by_sub.get("email_verified"):
            await users.update_one(
                {"user_id": existing_by_sub["user_id"]},
                {"$set": {"email_verified": True, "email_verified_at": datetime.now(timezone.utc)}},
            )
            existing_by_sub["email_verified"] = True
        return existing_by_sub

    existing_by_email = await find_one(users, {"email": email})
    if existing_by_email is not None:
        # Security guardrail: never hijack an unverified native password account by email alone.
        if existing_by_email.get("google_sub") and existing_by_email["google_sub"] != sub:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email is already linked to a different Google account",
            )
        if existing_by_email.get("email_verified") is not True:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="google_account_exists",
            )
        await users.update_one(
            {"user_id": existing_by_email["user_id"], "google_sub": {"$in": [None, sub]}},
            {"$set": {"google_sub": sub}},
        )
        existing_by_email["google_sub"] = sub
        return existing_by_email

    user_id = str(uuid4())
    now = datetime.now(timezone.utc)
    doc = {
        "user_id": user_id,
        "email": email,
        "hashed_password": None,
        "google_sub": sub,
        "auth_provider": "google",
        "email_verified": True,
        "email_verified_at": now,
        "role": "owner",
        "encrypted_data_key": encrypt_data_key(generate_data_key()),
        "created_at": now,
    }
    await users.insert_one(doc)
    return doc
