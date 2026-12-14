"""Authentication routes"""
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from ..deps import get_current_user
from ...core.crypto import encrypt_data_key, generate_data_key
from ...core.security import create_access_token, hash_password, verify_password
from ...database.utils import ensure_unique_index, find_one
from ...models.auth_schemas import TokenOut, UserCreate, UserLogin, UserOut
from ...services.sessions import (COOKIE_NAME, check_cookie_request, create_session,
    rotate_refresh, revoke_session, set_refresh_cookie, clear_refresh_cookie, token_hash)
from ...core.security import decode_access_claims
from ...config import settings

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _supabase_enabled():
    if not settings.supabase_auth_enabled:
        raise HTTPException(status_code=503, detail="Supabase sign-in is disabled; use the original simulator login")


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def register(payload: UserCreate, request: Request):
    db = request.app.state.db
    users = db["users"]
    await ensure_unique_index(users, "email")

    email = payload.email.lower()
    existing = await find_one(users, {"email": email})
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user_id = str(uuid4())
    created_at = datetime.now(timezone.utc)
    await users.insert_one({
        "user_id": user_id,
        "email": email,
        "hashed_password": hash_password(payload.password),
        "role": "owner",
        "encrypted_data_key": encrypt_data_key(generate_data_key()),
        "created_at": created_at,
    })
    return UserOut(id=user_id, email=email, role="owner", created_at=created_at)


from ...core.login_throttle import check_login_attempt


@router.post("/login", response_model=TokenOut)
async def login(payload: UserLogin, request: Request, response: Response):
    origin = request.headers.get("origin")
    from ...config import settings
    if origin is not None and origin not in settings.allowed_origins:
        raise HTTPException(status_code=403, detail="Invalid login origin")
    db = request.app.state.db
    email = payload.email.lower()
    await check_login_attempt(db, email)
    user_doc = await find_one(db["users"], {"email": email})
    if user_doc is None or not verify_password(payload.password, user_doc.get("hashed_password", "")):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    session_id, refresh = await create_session(db, user_doc["user_id"])
    set_refresh_cookie(response, refresh)
    token = create_access_token(subject=user_doc["user_id"], session_id=session_id)
    return TokenOut(access_token=token)


@router.get("/me", response_model=UserOut)
async def me(user: UserOut = Depends(get_current_user)):
    return user


@router.post("/refresh", response_model=TokenOut)
async def refresh(request: Request, response: Response):
    check_cookie_request(request)
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="No refresh session")
    session, rotated = await rotate_refresh(request.app.state.db, token)
    set_refresh_cookie(response, rotated)
    return TokenOut(access_token=create_access_token(session["user_id"], session_id=session["session_id"]))


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response):
    check_cookie_request(request)
    db = request.app.state.db
    token = request.cookies.get(COOKIE_NAME)
    if token:
        doc = await find_one(db["refresh_tokens"], {"token_hash": token_hash(token)})
        if doc:
            await revoke_session(db, doc["session_id"])
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        claims = decode_access_claims(authorization[7:])
        if claims and claims.get("sid"):
            await revoke_session(db, claims["sid"])
    clear_refresh_cookie(response)


from pydantic import BaseModel, Field


class SupabaseLink(BaseModel):
    access_token: str = Field(min_length=20, max_length=16384)


@router.post("/link-supabase", response_model=UserOut)
async def link_supabase(payload: SupabaseLink, request: Request,
                        user: UserOut = Depends(get_current_user)):
    _supabase_enabled()
    # Linking requires an existing native session AND independently verified
    # Supabase identity. Never derive ownership from matching email alone.
    if request.headers.get("x-auth-provider") == "supabase":
        raise HTTPException(status_code=400, detail="Use your existing account session to link")
    from ...services.supabase_auth import link_identity
    await link_identity(request.app.state.db, user, payload.access_token)
    return user


@router.post('/supabase-session', response_model=TokenOut, dependencies=[Depends(check_cookie_request)])
async def supabase_session(request: Request, response: Response, user: UserOut = Depends(get_current_user)):
    _supabase_enabled()
    # A verified provider identity may enter the legacy UI without another password.
    # get_current_user preserves explicit original-account linking and local roles.
    if request.headers.get('x-auth-provider') != 'supabase':
        raise HTTPException(403, 'Verified Supabase identity required')
    session_id, refresh = await create_session(request.app.state.db, user.id)
    set_refresh_cookie(response, refresh)
    return TokenOut(access_token=create_access_token(subject=user.id, session_id=session_id))

