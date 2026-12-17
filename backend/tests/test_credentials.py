"""Test crypto envelope encryption round-trip and confirm external social
credential/posting routes are removed in simulation-only mode."""
import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

import app.database.mongodb as mongodb_module
from app.core.crypto import (
    decrypt_data_key,
    decrypt_with_data_key,
    encrypt_data_key,
    encrypt_with_data_key,
    generate_data_key,
)
from app.main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(mongodb_module, "AsyncIOMotorClient", lambda *a, **kw: AsyncMongoMockClient())
    with TestClient(app) as test_client:
        yield test_client


def _auth_headers(client, email):
    client.post("/api/auth/register", json={"email": email, "password": "supersecret123"})
    login = client.post("/api/auth/login", json={"email": email, "password": "supersecret123"})
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _create_business(client, headers, **overrides):
    payload = {"company_name": "Acme Inc", "industry": "Widgets", **overrides}
    response = client.post("/api/businesses", json=payload, headers=headers)
    return response.json()["id"]


class TestCryptoRoundTrip:
    def test_data_key_round_trips_through_master_key(self):
        data_key = generate_data_key()
        encrypted = encrypt_data_key(data_key)
        assert encrypted != data_key.decode()
        assert decrypt_data_key(encrypted) == data_key

    def test_payload_round_trips_through_data_key(self):
        data_key = generate_data_key()
        ciphertext = encrypt_with_data_key(data_key, "super-secret-token")
        assert "super-secret-token" not in ciphertext
        assert decrypt_with_data_key(data_key, ciphertext) == "super-secret-token"


class TestExternalSocialEndpointsRemoved:
    def test_credentials_and_external_social_routes_return_404(self, client):
        headers = _auth_headers(client, "nosocial@example.com")
        business_id = _create_business(client, headers)

        assert client.get(f"/api/businesses/{business_id}/credentials", headers=headers).status_code == 404
        assert (
            client.post(
                f"/api/businesses/{business_id}/credentials/instagram/connect",
                json={"access_token": "tok", "scopes": []},
                headers=headers,
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/businesses/{business_id}/agents/marketing/actions/instagram-post",
                json={"content": "hello"},
                headers=headers,
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/businesses/{business_id}/agents/marketing/actions/reel-request",
                json={"campaign_name": "Summer", "brief": "15s"},
                headers=headers,
            ).status_code
            == 404
        )
