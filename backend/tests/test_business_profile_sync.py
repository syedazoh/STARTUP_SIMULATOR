"""Regression tests for bi-directional Business Profile & simulated capital sync."""

from datetime import datetime, timezone
from types import SimpleNamespace
import pytest
from fastapi import HTTPException

from app.models.business_schemas import BusinessOut
from app.services import ledger
from app.services.profile_sync import sync_profile_from_execution


class FakeCursor:
    def __init__(self, items):
        self._items = items

    async def to_list(self, length=None):
        return self._items[:length] if length is not None else list(self._items)


class FakeCollection:
    def __init__(self, docs=None):
        self.docs = list(docs or [])

    def _matches(self, doc, query):
        for k, v in query.items():
            if doc.get(k) != v:
                return False
        return True

    def find(self, query):
        return FakeCursor([dict(d) for d in self.docs if self._matches(d, query)])

    async def find_one(self, query):
        for d in self.docs:
            if self._matches(d, query):
                return dict(d)
        return None

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def update_one(self, query, update):
        for d in self.docs:
            if self._matches(d, query):
                if "$set" in update:
                    d.update(update["$set"])
                return

    async def find_one_and_update(self, query, update, return_document=None):
        for d in self.docs:
            if self._matches(d, query):
                if "$set" in update:
                    d.update(update["$set"])
                return dict(d)
        return None


class FakeDB(dict):
    def __getitem__(self, name):
        if name not in self:
            super().__setitem__(name, FakeCollection())
        return super().__getitem__(name)


class FakeRegistry:
    def __init__(self):
        self.invalidated = []

    async def invalidate(self, business_id):
        self.invalidated.append(business_id)


def _sample_business():
    return BusinessOut(
        id="biz-sync-1",
        owner_user_id="user-1",
        company_name="Sprout Labs",
        industry="Hardware",
        starting_budget=1000.0,
        starting_customer_base=10,
        starting_headcount=2,
        starting_resources=50,
        enabled_agents=["ceo", "finance", "marketing", "hr", "operations"],
        created_at=datetime.now(timezone.utc),
    )


def _sample_runtime(budget_pool=1000.0):
    finance = SimpleNamespace(budget_pool=budget_pool, revenue=0.0, expenses=0.0)
    return SimpleNamespace(agent_manager=SimpleNamespace(agents={"finance": finance}))


@pytest.mark.asyncio
async def test_adjust_capital_updates_cash_journal_and_blocks_overdraw():
    db = FakeDB()
    biz = _sample_business()
    runtime = _sample_runtime(1000.0)

    # Increase simulated budget by +500.00
    acc = await ledger.adjust_capital(db, biz, runtime, 50000, "Seed top-up")
    assert acc["cash_minor"] == 150000
    assert runtime.agent_manager.agents["finance"].budget_pool == 1500.0
    assert acc["entries"][-1]["kind"] == "owner_capital_adjustment"
    assert acc["entries"][-1]["reason"] == "Seed top-up"

    # Simulate a 1200.00 reservation hold; reducing by -400.00 must fail with 409
    db["financial_accounts"].docs[0]["reserved_minor"] = 120000
    with pytest.raises(HTTPException) as exc:
        await ledger.adjust_capital(db, biz, runtime, -40000, "Too large reduction")
    assert exc.value.status_code == 409

    # Reducing by -200.00 (leaving 1300.00 >= 1200.00 reserved) succeeds
    acc2 = await ledger.adjust_capital(db, biz, runtime, -20000, "Trim excess cash")
    assert acc2["cash_minor"] == 130000
    assert ledger.available(acc2) == 10000


@pytest.mark.asyncio
async def test_hr_execution_syncs_workforce_and_profile_notes():
    db = FakeDB()
    biz = _sample_business()
    registry = FakeRegistry()
    db["businesses"].docs.append(
        {
            "business_id": biz.id,
            "owner_user_id": biz.owner_user_id,
            "starting_headcount": 2,
            "starting_resources": 50,
            "workforce": {
                "total_headcount": 2,
                "positions": [
                    {
                        "department": "Operations",
                        "role": "Designer",
                        "count": 1,
                        "employment_type": "full_time",
                    }
                ],
            },
        }
    )

    await sync_profile_from_execution(
        db,
        registry,
        biz,
        {
            "action_type": "recruitment_request",
            "payload": {
                "department": "Operations",
                "role": "Designer",
                "headcount": 2,
                "monthly_salary": 4000,
            },
        },
        {"headcount_approved": 2},
    )

    updated_biz = await db["businesses"].find_one({"business_id": biz.id})
    assert updated_biz["starting_headcount"] == 4
    assert updated_biz["workforce"]["total_headcount"] == 4
    assert updated_biz["workforce"]["positions"][0]["count"] == 3

    profile = await db["business_profiles"].find_one({"business_id": biz.id})
    assert profile is not None
    assert profile["custom_context"][-1]["label"] == "HR Approved Hire"
    assert "+2 Designer" in profile["custom_context"][-1]["text"]
    assert registry.invalidated == [biz.id]


@pytest.mark.asyncio
async def test_operations_and_marketing_executions_sync_profile():
    db = FakeDB()
    biz = _sample_business()
    registry = FakeRegistry()
    db["businesses"].docs.append(
        {"business_id": biz.id, "starting_headcount": 2, "starting_resources": 50}
    )

    await sync_profile_from_execution(
        db,
        registry,
        biz,
        {"action_type": "resource_request", "payload": {"resource_type": "Packaging kits", "quantity": 25}},
        {"quantity_approved": 25},
    )
    await sync_profile_from_execution(
        db,
        registry,
        biz,
        {"action_type": "campaign_launch", "payload": {"campaign_name": "Q1 Launch", "requested_budget": 300}},
        {"financial_amount": 300},
    )

    updated_biz = await db["businesses"].find_one({"business_id": biz.id})
    assert updated_biz["starting_resources"] == 75
    profile = await db["business_profiles"].find_one({"business_id": biz.id})
    labels = [n["label"] for n in profile["custom_context"]]
    assert "Operations Provisioned" in labels
    assert "Marketing Campaign Executed" in labels
    assert len(registry.invalidated) == 2
