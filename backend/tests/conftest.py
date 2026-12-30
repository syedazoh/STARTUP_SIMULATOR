"""Global pytest fixtures for backend tests"""
import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.core.crypto import _master_fernet
from app.middleware.firewall import reset_rate_limiter

_TEST_FERNET_KEY = Fernet.generate_key().decode()


@pytest.fixture(autouse=True)
def reset_firewall_rate_limits():
    """Keep per-test rate limit buckets isolated so tests do not cross-throttle."""
    reset_rate_limiter()
    yield
    reset_rate_limiter()


@pytest.fixture(autouse=True)
def setup_test_master_key(monkeypatch):
    """Ensure tests run with a valid, generated test credential master key
    rather than the published default master key."""
    monkeypatch.setattr(settings, "credential_master_key", _TEST_FERNET_KEY)
    monkeypatch.setattr(settings, "allow_in_memory_login", False)
    _master_fernet.cache_clear()
    yield
    _master_fernet.cache_clear()


@pytest.fixture(autouse=True)
def offline_llm(monkeypatch):
    """Exercise deterministic fallbacks unless a test installs its own model fake."""
    class UnavailableModel:
        def with_structured_output(self, schema):
            if schema.__name__ == "TaskAuthorization":
                class Approval:
                    async def ainvoke(self, prompt):
                        return schema(decision="approve", reason="Explicit test CEO authorization")
                return Approval()
            return self

        async def ainvoke(self, prompt):
            raise RuntimeError("External LLM calls are disabled in tests")

    monkeypatch.setattr("app.core.llm._cached_gemini_llm", lambda *args: UnavailableModel())


@pytest.fixture(autouse=True)
def auto_verify_non_verification_tests(request, monkeypatch):
    """For general API tests that predate email verification, mark newly registered
    fixture users verified and avoid external Resend calls. Email verification tests
    run unmodified against the real unverified registration flow."""
    if request.node.path.name == "test_email_verification_and_google_oauth.py":
        return

    from app.services import email_verification

    orig_issue = email_verification.issue_verification_token

    async def _issue_and_verify(db, user_id, email, *, ttl_seconds=email_verification.DEFAULT_TTL_SECONDS):
        res = await orig_issue(db, user_id, email, ttl_seconds=ttl_seconds)
        await db["users"].update_one({"user_id": user_id}, {"$set": {"email_verified": True}})
        return res

    async def _noop_send(email, raw_token, raw_code="", **_kwargs):
        return {"sent": False, "mode": "test_disabled"}

    monkeypatch.setattr(email_verification, "issue_verification_token", _issue_and_verify)
    monkeypatch.setattr(email_verification, "send_verification_email", _noop_send)
