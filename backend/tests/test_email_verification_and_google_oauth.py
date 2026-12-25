"""Regression tests for SHA-256 email verification (Resend) and direct Google OAuth 2.0 + PKCE."""
import base64
import hashlib
import time
from types import SimpleNamespace

from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization
from fastapi.testclient import TestClient
import httpx
from jose import jwt
from mongomock_motor import AsyncMongoMockClient
import pytest

from app.config import settings
import app.database.mongodb as mongodb_module
from app.main import app
from app.services import email_verification, google_oauth, password_reset


def _generate_rsa_jwk(kid: str = "test-google-kid"):
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    pub_numbers = private_key.public_key().public_numbers()

    def _b64uint(val: int) -> str:
        length = (val.bit_length() + 7) // 8
        return base64.urlsafe_b64encode(val.to_bytes(length, "big")).rstrip(b"=").decode("ascii")

    jwk = {
        "kty": "RSA",
        "kid": kid,
        "use": "sig",
        "alg": "RS256",
        "n": _b64uint(pub_numbers.n),
        "e": _b64uint(pub_numbers.e),
    }
    return private_pem, {"keys": [jwk]}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(mongodb_module, "AsyncIOMotorClient", lambda *a, **kw: AsyncMongoMockClient())
    from app.core import login_throttle
    fixed = time.time() + login_throttle.WINDOW_SECONDS
    monkeypatch.setattr(login_throttle, "time", SimpleNamespace(time=lambda: fixed))
    with TestClient(app) as test_client:
        yield test_client


class TestSha256EmailVerification:
    def test_register_stores_only_sha256_hash_and_verifies_once(self, client, monkeypatch):
        captured = {}

        async def fake_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            captured["email"] = email
            captured["raw_token"] = raw_token
            captured["raw_code"] = raw_code
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(email_verification, "send_verification_email", fake_send)

        reg = client.post(
            "/api/auth/register",
            json={"email": "verifyme@example.com", "password": "supersecret123"},
        )
        assert reg.status_code == 201
        assert reg.json()["email_verified"] is False
        assert captured["email"] == "verifyme@example.com"
        raw_token = captured["raw_token"]
        expected_digest = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

        # Raw token must never be stored in MongoDB; only the 64-char SHA-256 digest is saved.
        import asyncio

        stored = asyncio.run(
            app.state.db[email_verification.TOKEN_COLLECTION].find_one({"token_hash": expected_digest})
        )
        assert stored is not None
        assert stored["algorithm"] == "SHA-256"
        assert raw_token not in str(stored)

        # First verification succeeds
        verify = client.post("/api/auth/verify-email", json={"token": raw_token})
        assert verify.status_code == 200
        assert verify.json()["status"] == "success"
        assert verify.json()["algorithm"] == "SHA-256"

        # Replay of the same token is rejected
        replay = client.post("/api/auth/verify-email", json={"token": raw_token})
        assert replay.status_code == 200
        assert replay.json()["status"] == "invalid"

        # Login + /me reports email_verified = True
        login = client.post(
            "/api/auth/login",
            json={"email": "verifyme@example.com", "password": "supersecret123"},
        )
        assert login.status_code == 200
        me = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {login.json()['access_token']}"},
        )
        assert me.status_code == 200
        assert me.json()["email_verified"] is True

    def test_expired_sha256_token_returns_expired_status(self, client, monkeypatch):
        captured = {}

        async def fake_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            captured["raw_token"] = raw_token
            captured["raw_code"] = raw_code
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(email_verification, "send_verification_email", fake_send)
        client.post(
            "/api/auth/register",
            json={"email": "expired@example.com", "password": "supersecret123"},
        )
        raw_token = captured["raw_token"]
        digest = email_verification.hash_verification_token(raw_token)

        import asyncio

        asyncio.run(
            app.state.db[email_verification.TOKEN_COLLECTION].update_one(
                {"token_hash": digest},
                {"$set": {"expires_ts": time.time() - 5}},
            )
        )

        res = client.post("/api/auth/verify-email", json={"token": raw_token})
        assert res.status_code == 200
        assert res.json()["status"] == "expired"

    def test_resend_enforces_cooldown_and_supersedes_old_token(self, client, monkeypatch):
        tokens = []

        async def fake_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            tokens.append(raw_token)
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(email_verification, "send_verification_email", fake_send)
        client.post(
            "/api/auth/register",
            json={"email": "resend@example.com", "password": "supersecret123"},
        )
        assert len(tokens) == 1

        # Immediate resend hits 429 cooldown
        blocked = client.post("/api/auth/resend-verification", json={"email": "resend@example.com"})
        assert blocked.status_code == 429

        # Backdate previous token past cooldown window
        import asyncio

        old_digest = email_verification.hash_verification_token(tokens[0])
        asyncio.run(
            app.state.db[email_verification.TOKEN_COLLECTION].update_one(
                {"token_hash": old_digest},
                {"$set": {"created_ts": time.time() - 120}},
            )
        )

        allowed = client.post("/api/auth/resend-verification", json={"email": "resend@example.com"})
        assert allowed.status_code == 200
        assert len(tokens) == 2

        # Old token was superseded; new token succeeds
        assert client.post("/api/auth/verify-email", json={"token": tokens[0]}).json()["status"] == "invalid"
        assert client.post("/api/auth/verify-email", json={"token": tokens[1]}).json()["status"] == "success"

    @pytest.mark.asyncio
    async def test_resend_http_payload_uses_bearer_auth_and_verify_link(self, monkeypatch):
        seen = {}

        def handler(request: httpx.Request) -> httpx.Response:
            seen["url"] = str(request.url)
            seen["auth"] = request.headers.get("Authorization")
            seen["body"] = request.read().decode("utf-8")
            return httpx.Response(200, json={"id": "email_test_123"})

        monkeypatch.setattr(settings, "resend_api_key", "re_test_sandbox_key")
        monkeypatch.setattr(settings, "resend_from_email", "onboarding@resend.dev")
        monkeypatch.setattr(settings, "app_url", "http://localhost:3000")

        res = await email_verification.send_verification_email(
            "founder@example.com",
            "tok_12345678901234567890",
            "482910",
            transport=httpx.MockTransport(handler),
        )
        assert res["sent"] is True
        assert seen["url"] == email_verification.RESEND_API_URL
        assert seen["auth"] == "Bearer re_test_sandbox_key"
        assert "http://localhost:3000/verify-email?token=tok_12345678901234567890" in seen["body"]
        assert "482910" in seen["body"]

    def test_verify_six_digit_code_and_lock_after_five_wrong_guesses(self, client, monkeypatch):
        captured = {}

        async def fake_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            captured["raw_code"] = raw_code
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(email_verification, "send_verification_email", fake_send)
        client.post(
            "/api/auth/register",
            json={"email": "codeuser@example.com", "password": "supersecret123"},
        )
        raw_code = captured["raw_code"]
        assert len(raw_code) == 6 and raw_code.isdigit()

        # Verify raw 6-digit code is never stored in plaintext in MongoDB
        import asyncio

        stored = asyncio.run(
            app.state.db[email_verification.TOKEN_COLLECTION].find_one({"email": "codeuser@example.com"})
        )
        assert stored["code_hash"] == email_verification.hash_verification_code("codeuser@example.com", raw_code)
        assert raw_code not in str(stored)

        # Wrong code fails cleanly, right code succeeds once, replay fails
        wrong = "000000" if raw_code != "000000" else "111111"
        assert client.post("/api/auth/verify-email-code", json={"email": "codeuser@example.com", "code": wrong}).json()["status"] == "invalid"
        assert client.post("/api/auth/verify-email-code", json={"email": "codeuser@example.com", "code": raw_code}).json()["status"] == "success"
        assert client.post("/api/auth/verify-email-code", json={"email": "codeuser@example.com", "code": raw_code}).json()["status"] == "invalid"

        # 5 wrong guesses lock out a code to stop brute-force
        client.post("/api/auth/register", json={"email": "lockcode@example.com", "password": "supersecret123"})
        locked_code = captured["raw_code"]
        bad = "999999" if locked_code != "999999" else "888888"
        for _ in range(4):
            assert client.post("/api/auth/verify-email-code", json={"email": "lockcode@example.com", "code": bad}).json()["status"] == "invalid"
        assert client.post("/api/auth/verify-email-code", json={"email": "lockcode@example.com", "code": bad}).json()["status"] == "locked"
        assert client.post("/api/auth/verify-email-code", json={"email": "lockcode@example.com", "code": locked_code}).json()["status"] == "invalid"


class TestForgotAndResetPassword:
    def test_forgot_and_reset_password_updates_password_and_revokes_old_sessions(self, client, monkeypatch):
        captured = {}

        async def fake_reset_send(email: str, raw_code: str, **_kwargs):
            captured["email"] = email
            captured["raw_code"] = raw_code
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(password_reset, "send_password_reset_email", fake_reset_send)

        client.post("/api/auth/register", json={"email": "resetme@example.com", "password": "oldpassword123"})
        old_login = client.post("/api/auth/login", json={"email": "resetme@example.com", "password": "oldpassword123"})
        assert old_login.status_code == 200
        old_access = old_login.json()["access_token"]

        req = client.post("/api/auth/forgot-password", json={"email": "resetme@example.com"})
        assert req.status_code == 200
        raw_code = captured["raw_code"]
        assert len(raw_code) == 6 and raw_code.isdigit()

        # Cooldown blocks immediate second forgot-password call
        assert client.post("/api/auth/forgot-password", json={"email": "resetme@example.com"}).status_code == 429

        # Reset succeeds with SHA-256 code
        reset = client.post(
            "/api/auth/reset-password",
            json={"email": "resetme@example.com", "code": raw_code, "new_password": "newpassword456"},
        )
        assert reset.status_code == 200
        assert reset.json()["status"] == "success"

        # Replay of reset code fails
        replay = client.post(
            "/api/auth/reset-password",
            json={"email": "resetme@example.com", "code": raw_code, "new_password": "anotherpassword789"},
        )
        assert replay.json()["status"] == "invalid"

        # Old session was revoked immediately
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {old_access}"}).status_code == 401

        # Old password rejected, new password succeeds and user is verified
        assert client.post("/api/auth/login", json={"email": "resetme@example.com", "password": "oldpassword123"}).status_code == 401
        new_login = client.post("/api/auth/login", json={"email": "resetme@example.com", "password": "newpassword456"})
        assert new_login.status_code == 200
        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {new_login.json()['access_token']}"})
        assert me.json()["email_verified"] is True


class TestWorkspaceVerificationGuard:
    def test_unverified_user_blocked_from_workspace_until_verified(self, client, monkeypatch):
        captured = {}

        async def fake_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            captured["raw_token"] = raw_token
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(email_verification, "send_verification_email", fake_send)
        client.post("/api/auth/register", json={"email": "guarded@example.com", "password": "supersecret123"})
        login = client.post("/api/auth/login", json={"email": "guarded@example.com", "password": "supersecret123"})
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        # /api/auth/me stays readable so the frontend can redirect to /verify-email
        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["email_verified"] is False

        # Workspace endpoints reject unverified users with 403
        for method, path, body in [
            ("get", "/api/businesses", None),
            ("post", "/api/businesses", {"company_name": "Blocked Co", "industry": "SaaS"}),
            ("post", "/api/workflow-demo", {}),
        ]:
            resp = getattr(client, method)(path, headers=headers, json=body) if body is not None else getattr(client, method)(path, headers=headers)
            assert resp.status_code == 403
            assert resp.json()["detail"] == "Email verification required"

        # Once verified via SHA-256 link, workspace endpoints unlock immediately
        verify = client.post("/api/auth/verify-email", json={"token": captured["raw_token"]})
        assert verify.json()["status"] == "success"
        created = client.post("/api/businesses", headers=headers, json={"company_name": "Verified Co", "industry": "SaaS"})
        assert created.status_code == 201
        listed = client.get("/api/businesses", headers=headers)
        assert listed.status_code == 200
        assert len(listed.json()) == 1

    def test_resend_surfaces_sandbox_delivery_error(self, client, monkeypatch):
        async def fake_blocked_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            return {
                "sent": False,
                "mode": "resend_error",
                "status_code": 403,
                "error": "You can only send testing emails to your own email address.",
            }

        monkeypatch.setattr(email_verification, "send_verification_email", fake_blocked_send)
        client.post("/api/auth/register", json={"email": "sandbox@example.com", "password": "supersecret123"})

        import asyncio

        asyncio.run(
            app.state.db[email_verification.TOKEN_COLLECTION].update_many(
                {"email": "sandbox@example.com"},
                {"$set": {"created_ts": time.time() - 120}},
            )
        )
        res = client.post("/api/auth/resend-verification", json={"email": "sandbox@example.com"})
        assert res.status_code == 200
        assert res.json()["status"] == "delivery_blocked"
        assert "onboarding@resend.dev" in res.json()["message"]


class TestGoogleOAuthPkce:
    def test_providers_endpoint_never_exposes_client_secret(self, client, monkeypatch):
        monkeypatch.setattr(settings, "google_client_id", "12345.apps.googleusercontent.com")
        monkeypatch.setattr(settings, "google_client_secret", "GOCSPX-super-secret-value")
        monkeypatch.setattr(settings, "google_redirect_uri", "http://localhost:3000/auth/callback")

        res = client.get("/api/auth/providers")
        assert res.status_code == 200
        body = res.json()
        assert body["google_enabled"] is True
        assert body["google_client_id"] == "12345.apps.googleusercontent.com"
        assert body["verification_algorithm"] == "SHA-256"
        assert "GOCSPX-super-secret-value" not in res.text

    def test_google_exchange_provisions_verified_user_and_session(self, client, monkeypatch):
        private_pem, jwks = _generate_rsa_jwk()
        monkeypatch.setattr(settings, "google_client_id", "cid-test.apps.googleusercontent.com")
        monkeypatch.setattr(settings, "google_client_secret", "secret-test")
        monkeypatch.setattr(settings, "google_redirect_uri", "http://localhost:3000/auth/callback")

        id_token = jwt.encode(
            {
                "iss": "https://accounts.google.com",
                "aud": "cid-test.apps.googleusercontent.com",
                "sub": "google-sub-999",
                "email": "googleuser@example.com",
                "email_verified": True,
                "exp": int(time.time()) + 300,
            },
            private_pem,
            algorithm="RS256",
            headers={"kid": "test-google-kid"},
        )

        def transport_handler(request: httpx.Request) -> httpx.Response:
            if str(request.url) == google_oauth.GOOGLE_TOKEN_URL:
                return httpx.Response(200, json={"id_token": id_token, "access_token": "ya29.fake"})
            if str(request.url) == google_oauth.GOOGLE_JWKS_URL:
                return httpx.Response(200, json=jwks)
            return httpx.Response(404)

        mock_transport = httpx.MockTransport(transport_handler)
        orig_exchange = google_oauth.exchange_google_code

        async def wired_exchange(code, code_verifier, redirect_uri=None):
            return await orig_exchange(code, code_verifier, redirect_uri, transport=mock_transport)

        monkeypatch.setattr(google_oauth, "exchange_google_code", wired_exchange)

        verifier = "a" * 64
        res = client.post(
            "/api/auth/google/exchange",
            json={
                "code": "4/0AfJohXtestcode",
                "code_verifier": verifier,
                "redirect_uri": "http://localhost:3000/auth/callback",
            },
        )
        assert res.status_code == 200
        token = res.json()["access_token"]
        assert "simulator_refresh=" in res.headers.get("set-cookie", "")

        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me.status_code == 200
        assert me.json()["email"] == "googleuser@example.com"
        assert me.json()["email_verified"] is True
        assert me.json()["auth_provider"] == "google"

        # Google-only user cannot be logged into with a password guess
        pw_login = client.post(
            "/api/auth/login",
            json={"email": "googleuser@example.com", "password": "anypassword123"},
        )
        assert pw_login.status_code == 401

    def test_google_login_blocks_unverified_native_account_hijack_but_links_verified(self, client, monkeypatch):
        captured = {}

        async def fake_send(email: str, raw_token: str, raw_code: str = "", **_kwargs):
            captured["raw_token"] = raw_token
            captured["raw_code"] = raw_code
            return {"sent": True, "mode": "test_mock"}

        monkeypatch.setattr(email_verification, "send_verification_email", fake_send)
        client.post(
            "/api/auth/register",
            json={"email": "native@example.com", "password": "supersecret123"},
        )

        async def fake_exchange(code, code_verifier, redirect_uri=None):
            return {"sub": "google-sub-native", "email": "native@example.com", "name": "Native User"}

        monkeypatch.setattr(google_oauth, "exchange_google_code", fake_exchange)

        # Unverified native account must NOT be silently taken over via Google email match
        blocked = client.post(
            "/api/auth/google/exchange",
            json={
                "code": "4/0AfJohXtestcode",
                "code_verifier": "b" * 64,
                "redirect_uri": "http://localhost:3000/auth/callback",
            },
        )
        assert blocked.status_code == 409
        assert blocked.json()["detail"] == "google_account_exists"

        # Once the native owner verifies their email via SHA-256 link, Google sign-in links safely
        verify = client.post("/api/auth/verify-email", json={"token": captured["raw_token"]})
        assert verify.json()["status"] == "success"

        linked = client.post(
            "/api/auth/google/exchange",
            json={
                "code": "4/0AfJohXtestcode",
                "code_verifier": "b" * 64,
                "redirect_uri": "http://localhost:3000/auth/callback",
            },
        )
        assert linked.status_code == 200
        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {linked.json()['access_token']}"})
        assert me.status_code == 200
        assert me.json()["email"] == "native@example.com"
        assert me.json()["email_verified"] is True
