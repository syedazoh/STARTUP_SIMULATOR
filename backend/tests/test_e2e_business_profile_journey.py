"""End-to-end FastAPI HTTP journey proving:
1. Business creation + initial simulated ledger
2. Owner simulated budget adjustment (+2500) & overdraw block (409)
3. Owner Business Profile update synced with agent registry
4. Approved HR hire execution automatically updating Business headcount, workforce & profile notes
"""

from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from mongomock_motor import AsyncMongoMockClient

from app.api.deps import get_current_user
from app.api.routes import businesses, business_profiles, tasks as tasks_route
from app.models.auth_schemas import UserOut
from app.services import tasks as task_service


class StubAgentManager:
    def __init__(self, budget_pool=1000.0):
        self.agents = {
            "finance": SimpleNamespace(budget_pool=budget_pool, revenue=0.0, expenses=0.0),
            "hr": SimpleNamespace(headcount=2),
            "ceo": SimpleNamespace(),
            "marketing": SimpleNamespace(),
            "operations": SimpleNamespace(),
        }

    async def get_all_agents_status(self):
        return {
            "finance": {
                "budget_pool": self.agents["finance"].budget_pool,
                "revenue": self.agents["finance"].revenue,
                "expenses": self.agents["finance"].expenses,
            }
        }

    async def trigger_action(self, agent, action_type, payload):
        if action_type == "recruitment_request":
            return {
                "status": "approved",
                "headcount_approved": int(payload.get("headcount", 1)),
                "role": payload.get("role", "Engineer"),
            }
        return {"status": "executed"}


class StubRegistry:
    def __init__(self):
        self.runtimes = {}
        self.invalidations = []

    async def get_or_create(self, business):
        if business.id not in self.runtimes:
            import asyncio
            self.runtimes[business.id] = SimpleNamespace(
                agent_manager=StubAgentManager(business.starting_budget),
                execution_lock=asyncio.Lock(),
                review_jobs=set(),
            )
        return self.runtimes[business.id]

    async def invalidate(self, business_id):
        self.invalidations.append(business_id)
        self.runtimes.pop(business_id, None)


@pytest.mark.asyncio
async def test_full_owner_and_agent_bidirectional_journey():
    client_db = AsyncMongoMockClient()
    db = client_db["autosim_e2e_test"]
    app = FastAPI()
    app.state.db = db
    app.state.agent_registry = StubRegistry()
    app.include_router(businesses.router)
    app.include_router(business_profiles.router)
    app.include_router(tasks_route.router)

    test_user = UserOut(
        id="owner-e2e-1",
        email="owner@autosim.test",
        is_active=True,
        email_verified=True,
        created_at=datetime.now(timezone.utc),
    )
    app.dependency_overrides[get_current_user] = lambda: test_user

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        # 1. Create business
        r = await ac.post(
            "/api/businesses",
            json={
                "company_name": "E2E Proof Robotics",
                "industry": "Automation",
                "starting_budget": 1000.0,
                "starting_customer_base": 25,
                "starting_headcount": 2,
                "starting_resources": 100,
                "enabled_agents": ["ceo", "finance", "marketing", "hr", "operations"],
            },
        )
        assert r.status_code == 201, r.text
        bid = r.json()["id"]

        # 2. Initial finances
        f0 = await ac.get(f"/api/businesses/{bid}/finances")
        assert f0.status_code == 200
        assert f0.json()["available"] == 1000.0

        # 3. Owner increases simulated budget by +2500 -> ledger & profile update + agents invalidated
        f1 = await ac.post(
            f"/api/businesses/{bid}/finances/adjust",
            json={"delta": 2500.0, "reason": "Seed round top-up"},
        )
        assert f1.status_code == 200, f1.text
        assert f1.json()["available"] == 3500.0
        assert f1.json()["entries"][0]["kind"] == "owner_capital_adjustment"
        assert bid in app.state.agent_registry.invalidations

        # 4. Overdraw attempt blocked with 409
        over = await ac.post(
            f"/api/businesses/{bid}/finances/adjust",
            json={"delta": -99999.0, "reason": "Invalid overdraw"},
        )
        assert over.status_code == 409

        # 5. Owner updates Business Profile
        p1 = await ac.post(
            f"/api/businesses/{bid}/profile",
            json={
                "brand": {"voice_tone": "Direct", "mission_statement": "Autonomous QA kits", "target_audience": "Hardware founders", "competitors": []},
                "product": {"description": "Benchtop test rig", "pricing_model": "One-time", "price_points": [199]},
                "marketing": {"active_channels": ["Newsletter"], "posting_frequency": "Weekly", "content_dos": [], "content_donts": []},
                "finance": {"monthly_budget_cap": 3000, "currency": "USD", "spend_categories": ["Hiring"]},
                "operations": {"support_hours": "9-5 UTC", "escalation_policy": "Owner approves spend"},
            },
        )
        assert p1.status_code == 200
        assert any(n["label"] == "Owner Budget Adjustment" for n in p1.json()["custom_context"])

        # 6. Execute an owner-approved HR recruitment_request -> auto-syncs Business headcount, workforce & profile
        biz_out = (await ac.get(f"/api/businesses/{bid}")).json()
        from app.models.business_schemas import BusinessOut
        biz_model = BusinessOut(**biz_out)
        task_doc = {
            "task_id": "task-hr-e2e-1",
            "business_id": bid,
            "agent": "hr",
            "action_type": "recruitment_request",
            "payload": {"department": "Engineering", "role": "Systems Engineer", "headcount": 1, "monthly_salary": 500},
            "status": "approved",
            "ceo_authorized": True,
            "created_at": datetime.now(timezone.utc),
        }
        await db["tasks"].insert_one(dict(task_doc))
        completed = await task_service.execute_task(db, app.state.agent_registry, biz_model, task_doc)
        assert completed["status"] == "executed"

        # 7. Verify Business Profile & Business record automatically updated
        biz_after = (await ac.get(f"/api/businesses/{bid}")).json()
        prof_after = (await ac.get(f"/api/businesses/{bid}/profile")).json()
        fin_after = (await ac.get(f"/api/businesses/{bid}/finances")).json()
        assert biz_after["starting_headcount"] == 3
        assert biz_after["workforce"]["total_headcount"] == 3
        assert any(pos["role"] == "Systems Engineer" and pos["count"] == 1 for pos in biz_after["workforce"]["positions"])
        assert any(n["label"] == "HR Approved Hire" for n in prof_after["custom_context"])
        assert fin_after["available"] == 3000.0
        assert fin_after["monthly_payroll_commitment"] == 500.0
