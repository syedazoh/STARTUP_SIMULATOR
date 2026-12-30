"""Regression tests for the FastAPI ApplicationFirewallMiddleware (Phase 1)."""

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.config import settings
from app.main import app
from app.middleware.firewall import reset_rate_limiter


@pytest.fixture(autouse=True)
def _mock_db():
    prev = getattr(app.state, "db", None)
    app.state.db = AsyncMongoMockClient()["firewall_test_db"]
    yield
    if prev is not None:
        app.state.db = prev


def test_security_headers_attached_on_api_responses():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert res.headers.get("x-firewall-protected") == "autosim-app-fw"


def test_invalid_host_header_blocked():
    client = TestClient(app)
    res = client.get("/health", headers={"Host": "evil.attacker.example"})
    assert res.status_code == 400
    assert res.json()["rule"] == "invalid_host"

    ok = client.get("/health", headers={"Host": "api.localhost:8000"})
    assert ok.status_code == 200


def test_attack_probes_blocked_in_path_and_query():
    client = TestClient(app)
    probes = [
        ("/?q=%3Cscript%3Ealert(1)%3C/script%3E", "xss_script_tag"),
        ("/?q=' OR 1=1--", "sqli_probe"),
        ("/?file=../../etc/passwd", "path_traversal"),
        ("/?name=test%00.txt", "null_byte"),
        ("/.env", "sensitive_file_probe"),
    ]
    for target, expected_rule in probes:
        res = client.get(target)
        assert res.status_code == 403, f"Expected 403 for {target}, got {res.status_code}"
        assert res.json()["rule"] == expected_rule


def test_oversized_payload_rejected_with_413(monkeypatch):
    monkeypatch.setattr(settings, "firewall_max_body_bytes", 128)
    client = TestClient(app)
    res = client.post(
        "/api/auth/login",
        content="x" * 256,
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert res.json()["rule"] == "payload_too_large"


def test_tiered_rate_limiting_and_health_exemption(monkeypatch):
    monkeypatch.setattr(settings, "firewall_auth_rpm", 3)
    monkeypatch.setattr(settings, "redis_url", None)
    reset_rate_limiter()
    client = TestClient(app)

    for i in range(3):
        res = client.post("/api/auth/login", json={"email": "a@b.com", "password": "wrong"})
        assert res.status_code != 429, f"Request {i+1} unexpectedly rate-limited"
        assert res.headers.get("x-ratelimit-limit") == "3"

    blocked = client.post("/api/auth/login", json={"email": "a@b.com", "password": "wrong"})
    assert blocked.status_code == 429
    assert blocked.json()["rule"] == "rate_limit_auth"
    assert int(blocked.headers["retry-after"]) >= 1
    assert blocked.headers["x-ratelimit-remaining"] == "0"

    # Health checks remain exempt even when client IP is throttled on auth
    assert client.get("/health").status_code == 200


def test_forwarded_for_ignored_unless_proxy_trusted(monkeypatch):
    monkeypatch.setattr(settings, "firewall_auth_rpm", 2)
    monkeypatch.setattr(settings, "firewall_trust_proxy_headers", False)
    monkeypatch.setattr(settings, "redis_url", None)
    reset_rate_limiter()
    client = TestClient(app)

    # Spoofing X-Forwarded-For must NOT bypass rate limit when untrusted
    client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "1.1.1.1"})
    client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "2.2.2.2"})
    blocked = client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "3.3.3.3"})
    assert blocked.status_code == 429

    # When behind trusted WAF proxy, distinct client IPs get distinct buckets
    monkeypatch.setattr(settings, "firewall_trust_proxy_headers", True)
    reset_rate_limiter()
    r1 = client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "10.0.0.1"})
    r2 = client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "10.0.0.1"})
    r3 = client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "10.0.0.2"})
    assert r1.status_code != 429
    assert r2.status_code != 429
    assert r3.status_code != 429
    r4 = client.post("/api/auth/login", json={"email": "a@b.com", "password": "x"}, headers={"X-Forwarded-For": "10.0.0.1"})
    assert r4.status_code == 429


def test_strict_cors_allowlist():
    client = TestClient(app)
    allowed = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"

    denied = client.options(
        "/api/auth/login",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in denied.headers
