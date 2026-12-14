"""Test the media asset (requires_asset) task path: reel_request lands
awaiting_asset, upload triggers an automated review, and the verdict decides
whether the task clears into the approval queue or bounces back for a
reshoot (Phase 4 addendum)."""

import shutil
import io

from PIL import Image

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

import app.database.mongodb as mongodb_module
from app.main import app
from app.services.media_assets import UPLOAD_DIR


def _image_bytes(fmt="JPEG"):
    out = io.BytesIO()
    Image.new("RGB", (8, 8), "blue").save(out, format=fmt)
    return out.getvalue()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(
        mongodb_module, "AsyncIOMotorClient", lambda *a, **kw: AsyncMongoMockClient()
    )
    with TestClient(app) as test_client:
        yield test_client
    shutil.rmtree(UPLOAD_DIR, ignore_errors=True)


def _auth_headers(client, email):
    client.post(
        "/api/auth/register", json={"email": email, "password": "supersecret123"}
    )
    login = client.post(
        "/api/auth/login", json={"email": email, "password": "supersecret123"}
    )
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _create_business(client, headers, **overrides):
    payload = {"company_name": "Acme Inc", "industry": "Widgets", **overrides}
    response = client.post("/api/businesses", json=payload, headers=headers)
    return response.json()["id"]


def _request_reel(client, headers, business_id):
    response = client.post(
        f"/api/businesses/{business_id}/agents/marketing/actions/reel-request",
        json={
            "campaign_name": "Summer Launch",
            "brief": "upbeat, 15s, product in hand",
        },
        headers=headers,
    )
    return response.json()["id"]


class TestReelRequestCreatesAwaitingAsset:
    def test_reel_request_lands_awaiting_asset(self, client):
        headers = _auth_headers(client, "asset1@example.com")
        business_id = _create_business(client, headers)

        response = client.post(
            f"/api/businesses/{business_id}/agents/marketing/actions/reel-request",
            json={"campaign_name": "Summer Launch", "brief": "upbeat, 15s"},
            headers=headers,
        )
        assert response.status_code == 200
        assert response.json()["status"] == "awaiting_asset"
        assert response.json()["requires_asset"] is True


class TestUploadApproved:
    def test_upload_image_gets_approved_and_moves_to_pending_approval(self, client):
        headers = _auth_headers(client, "asset2@example.com")
        business_id = _create_business(client, headers)
        task_id = _request_reel(client, headers, business_id)

        response = client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "image"},
            files={"file": ("reel.jpg", _image_bytes(), "image/jpeg")},
            headers=headers,
        )
        assert response.status_code == 200
        body = response.json()
        assert body["agent_review"]["verdict"] == "approved"
        assert body["media_type"] == "image"

        task_response = client.get(
            f"/api/businesses/{business_id}/tasks", headers=headers
        ).json()
        task = next(t for t in task_response if t["id"] == task_id)
        assert task["status"] == "pending_approval"
        assert task["asset_id"] == body["id"]

    def test_approved_task_can_then_be_approved_and_executes(self, client):
        headers = _auth_headers(client, "asset3@example.com")
        business_id = _create_business(client, headers)
        client.post(
            f"/api/businesses/{business_id}/credentials/instagram/connect",
            json={"access_token": "ig-token", "scopes": []},
            headers=headers,
        )
        task_id = _request_reel(client, headers, business_id)
        client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "image"},
            files={"file": ("reel.jpg", _image_bytes(), "image/jpeg")},
            headers=headers,
        )

        response = client.post(f"/api/tasks/{task_id}/approve", headers=headers)
        assert response.status_code == 200
        assert response.json()["status"] == "executed"
        assert response.json()["result"]["status"] == "simulated"
        assert response.json()["result"]["mode"] == "simulation"
        assert response.json()["result"]["published"] is False


class TestUploadRejectedOrReshoot:
    def test_unsupported_media_type_bounces_back_to_awaiting_asset(self, client):
        headers = _auth_headers(client, "asset4@example.com")
        business_id = _create_business(client, headers)
        task_id = _request_reel(client, headers, business_id)

        response = client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "audio"},
            files={"file": ("clip.mp3", b"fake-audio-bytes", "audio/mpeg")},
            headers=headers,
        )
        assert response.status_code == 422

        task_response = client.get(
            f"/api/businesses/{business_id}/tasks", headers=headers
        ).json()
        task = next(t for t in task_response if t["id"] == task_id)
        assert task["status"] == "awaiting_asset"

    def test_can_reupload_after_reshoot_requested(self, client):
        headers = _auth_headers(client, "asset5@example.com")
        business_id = _create_business(client, headers)
        task_id = _request_reel(client, headers, business_id)

        client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "audio"},
            files={"file": ("clip.mp3", b"fake-audio-bytes", "audio/mpeg")},
            headers=headers,
        )
        response = client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "image"},
            files={"file": ("reel2.jpg", _image_bytes(), "image/jpeg")},
            headers=headers,
        )
        assert response.json()["agent_review"]["verdict"] == "approved"

        task_response = client.get(
            f"/api/businesses/{business_id}/tasks", headers=headers
        ).json()
        task = next(t for t in task_response if t["id"] == task_id)
        assert task["status"] == "pending_approval"


class TestUploadGuards:
    def test_oversized_upload_is_rejected_before_asset_storage(
        self, client, monkeypatch
    ):
        monkeypatch.setattr("app.api.routes.tasks.MAX_UPLOAD_BYTES", 32)
        headers = _auth_headers(client, "asset-limit@example.com")
        business_id = _create_business(client, headers)
        task_id = _request_reel(client, headers, business_id)
        response = client.post(
            f"/api/tasks/{task_id}/assets",
            headers=headers,
            data={"media_type": "image"},
            files={"file": ("a.jpg", _image_bytes(), "image/jpeg")},
        )
        assert response.status_code == 413
        task = next(
            t
            for t in client.get(
                f"/api/businesses/{business_id}/tasks", headers=headers
            ).json()
            if t["id"] == task_id
        )
        assert task["status"] == "awaiting_asset" and task["asset_id"] is None

    def test_cannot_upload_when_task_not_awaiting_asset(self, client):
        headers = _auth_headers(client, "asset6@example.com")
        business_id = _create_business(client, headers)
        create_response = client.post(
            f"/api/businesses/{business_id}/agents/finance/actions/budget-request",
            json={"amount": 1000, "department": "Operations"},
            headers=headers,
        )
        task_id = create_response.json()["id"]
        assert create_response.json()["status"] == "pending_approval"

        response = client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "image"},
            files={"file": ("x.jpg", b"data", "image/jpeg")},
            headers=headers,
        )
        assert response.status_code == 409

    def test_cannot_upload_asset_for_another_users_task(self, client):
        owner_headers = _auth_headers(client, "assetowner@example.com")
        business_id = _create_business(client, owner_headers)
        task_id = _request_reel(client, owner_headers, business_id)

        intruder_headers = _auth_headers(client, "assetintruder@example.com")
        response = client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "image"},
            files={"file": ("x.jpg", b"data", "image/jpeg")},
            headers=intruder_headers,
        )
        assert response.status_code == 403


class TestUploadPathTraversal:
    """A filename with ../ segments must not let the upload escape
    UPLOAD_DIR/{business_id} (see services/media_assets.py's _safe_filename)."""

    def test_traversal_filename_stays_inside_business_upload_dir(self, client):
        headers = _auth_headers(client, "asset-traversal@example.com")
        business_id = _create_business(client, headers)
        task_id = _request_reel(client, headers, business_id)

        response = client.post(
            f"/api/tasks/{task_id}/assets",
            data={"media_type": "image"},
            files={
                "file": ("../../etc/passthrough.png", _image_bytes("PNG"), "image/png")
            },
            headers=headers,
        )
        assert response.status_code == 200

        business_dir = (UPLOAD_DIR / business_id).resolve()
        written_files = list(business_dir.iterdir())
        assert len(written_files) == 1
        assert written_files[0].resolve().parent == business_dir
        assert written_files[0].suffix == ".png"
        assert "passthrough" not in written_files[0].name

        # Nothing escaped: UPLOAD_DIR itself gained no "etc" sibling directory.
        assert not (UPLOAD_DIR / "etc").exists()
