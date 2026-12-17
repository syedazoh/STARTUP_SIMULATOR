"""Phase 1 regression tests (red-green TDD) for runtime, InMemoryDB, rate limit, ledger archival, and config."""

import ast
import asyncio
import importlib.util
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.core.rate_limit import RateLimiter
from app.database.mongodb import InMemoryDatabase
from app.main import app
from app.models.business_schemas import BusinessOut
from app.orchestration.registry import AgentRegistry
from app.services import ledger


def test_main_uvicorn_run_is_after_all_router_registrations():
    main_path = Path(__file__).resolve().parents[1] / "app" / "main.py"
    source = main_path.read_text(encoding="utf-8")
    tree = ast.parse(source)

    main_guard_line = None
    last_registration_line = 0

    for node in tree.body:
        if (
            isinstance(node, ast.If)
            and isinstance(node.test, ast.Compare)
            and isinstance(node.test.left, ast.Name)
            and node.test.left.id == "__name__"
        ):
            main_guard_line = node.lineno
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
            func = node.value.func
            if isinstance(func, ast.Attribute) and func.attr in {"include_router", "mount"}:
                last_registration_line = max(last_registration_line, node.lineno)

    assert main_guard_line is not None, "Expected __main__ guard in app/main.py"
    assert last_registration_line > 0, "Expected router/mount registrations in app/main.py"
    assert main_guard_line > last_registration_line, (
        f"__main__ guard at line {main_guard_line} precedes router/mount at line {last_registration_line}"
    )


def test_businesses_module_has_no_duplicate_get_business():
    biz_path = Path(__file__).resolve().parents[1] / "app" / "api" / "routes" / "businesses.py"
    tree = ast.parse(biz_path.read_text(encoding="utf-8"))
    get_biz_defs = [
        node.lineno
        for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == "get_business"
    ]
    assert len(get_biz_defs) == 1, f"Expected 1 get_business definition, found {get_biz_defs}"


def test_update_business_works_with_inmemory_db_and_invalidates_agent_registry(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "allow_in_memory_login", True)
    db = InMemoryDatabase()
    app.state.db = db
    app.state.agent_registry = AgentRegistry(db=db)
    client = TestClient(app)

    email = f"phase1_biz_{datetime.now(timezone.utc).timestamp()}@example.com"
    reg = client.post("/api/auth/register", json={"email": email, "password": "Password123!"})
    assert reg.status_code in (200, 201), reg.text
    login = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    created = client.post(
        "/api/businesses",
        json={
            "company_name": "Phase1 Corp",
            "industry": "SaaS",
            "starting_budget": 50000,
            "starting_customer_base": 10,
            "starting_headcount": 3,
            "starting_resources": 5,
            "enabled_agents": ["finance", "marketing", "ceo"],
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    biz_data = created.json()
    biz_id = biz_data["id"]

    # Prime AgentRegistry cache before update
    biz_out = BusinessOut(**biz_data)
    runtime_before = asyncio.run(app.state.agent_registry.get_or_create(biz_out))
    assert set(runtime_before.agent_manager.agents.keys()) == {"finance", "marketing", "ceo"}

    # Update business enabled_agents & starting_budget
    updated = client.put(
        f"/api/businesses/{biz_id}",
        json={
            "starting_budget": 90000,
            "enabled_agents": ["finance", "marketing", "hr", "operations", "ceo"],
        },
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    updated_data = updated.json()
    assert updated_data["starting_budget"] == 90000
    assert set(updated_data["enabled_agents"]) == {"finance", "marketing", "hr", "operations", "ceo"}

    # Registry must have been invalidated so next get_or_create reflects updated agents & budget
    runtime_after = asyncio.run(app.state.agent_registry.get_or_create(BusinessOut(**updated_data)))
    assert runtime_after is not runtime_before
    assert set(runtime_after.agent_manager.agents.keys()) == {
        "finance",
        "marketing",
        "hr",
        "operations",
        "ceo",
    }
    assert runtime_after.agent_manager.agents["finance"].budget_pool == 90000


@pytest.mark.asyncio
async def test_inmemory_collection_supports_find_one_upsert_update_many_and_operators():
    db = InMemoryDatabase()
    col = db["items"]

    # upsert=True on missing doc
    res = await col.update_one(
        {"key": "a"},
        {"$set": {"count": 1, "meta": {"stage": "draft"}, "created_at": 10}},
        upsert=True,
    )
    assert res.upserted_id is not None

    await col.insert_one({"key": "b", "count": 5, "meta": {"stage": "ready"}, "created_at": 20})
    await col.insert_one({"key": "c", "count": 10, "meta": {"stage": "ready"}, "created_at": 30})

    # find_one with sort
    latest = await col.find_one({"meta.stage": "ready"}, sort=[("created_at", -1)])
    assert latest is not None and latest["key"] == "c"

    # $ne, $lt, $lte, $or
    ne_docs = await col.find({"key": {"$ne": "b"}}).to_list(10)
    assert {d["key"] for d in ne_docs} == {"a", "c"}

    lt_docs = await col.find({"count": {"$lt": 5}}).to_list(10)
    assert [d["key"] for d in lt_docs] == ["a"]

    lte_docs = await col.find({"count": {"$lte": 5}}).to_list(10)
    assert {d["key"] for d in lte_docs} == {"a", "b"}

    or_docs = await col.find({"$or": [{"key": "a"}, {"count": {"$gte": 10}}]}).to_list(10)
    assert {d["key"] for d in or_docs} == {"a", "c"}

    # update_many
    upd = await col.update_many({"meta.stage": "ready"}, {"$set": {"reviewed": True}})
    assert upd.matched_count == 2
    assert upd.modified_count == 2
    ready_docs = await col.find({"meta.stage": "ready"}).to_list(10)
    assert all(d.get("reviewed") is True for d in ready_docs)


def test_rate_limiter_evicts_expired_and_bounds_keys(monkeypatch):
    now = [100.0]
    monkeypatch.setattr("app.core.rate_limit.time.monotonic", lambda: now[0])

    limiter = RateLimiter(max_requests=2, window_seconds=10.0, max_keys=5)
    for i in range(5):
        limiter.check(f"user_{i}")

    # Advance past window so all 5 keys are expired
    now[0] = 120.0
    for i in range(5, 10):
        limiter.check(f"user_{i}")

    assert len(limiter._hits) <= 5
    for i in range(5):
        assert f"user_{i}" not in limiter._hits


@pytest.mark.asyncio
async def test_ledger_archives_entries_when_reaching_max_and_preserves_balances(monkeypatch):
    monkeypatch.setattr(ledger, "MAX_JOURNAL_ENTRIES", 10)
    db = InMemoryDatabase()
    business = BusinessOut(
        id="biz-ledger-archive",
        owner_user_id="owner-1",
        company_name="Archive Co",
        industry="SaaS",
        starting_budget=10000,
        starting_customer_base=10,
        starting_headcount=2,
        starting_resources=2,
        created_at=datetime.now(timezone.utc),
    )
    runtime = SimpleNamespace(
        agent_manager=SimpleNamespace(
            agents={"finance": SimpleNamespace(budget_pool=10000, revenue=0, expenses=0)}
        )
    )

    # Perform 15 credits -> 1 opening + 15 credits = 16 entries > MAX_JOURNAL_ENTRIES (10)
    for i in range(15):
        await ledger.credit(db, business, runtime, 100, event_id=f"evt-{i}")

    account = await ledger.account_for(db, business, runtime)
    assert account["cash_minor"] == 10000 * 100 + 15 * 100
    assert account["revenue_minor"] == 15 * 100
    assert len(account["entries"]) < 10

    archives = await db["financial_journal_archives"].find({"business_id": business.id}).to_list(100)
    assert len(archives) >= 1
    archived_count = sum(len(a["entries"]) for a in archives)
    assert archived_count + len(account["entries"]) == 16

    # Idempotency still holds for an archived event_id
    before_cash = account["cash_minor"]
    await ledger.credit(db, business, runtime, 100, event_id="evt-0")
    after = await ledger.account_for(db, business, runtime)
    assert after["cash_minor"] == before_cash


def test_default_allowed_origins_includes_localhost_3000():
    s = Settings(_env_file=None)
    assert "http://localhost:3000" in s.allowed_origins


def test_check_local_auth_passes_in_native_mode_with_supabase_placeholders(tmp_path, capsys):
    script_path = Path(__file__).resolve().parents[2] / "scripts" / "check_local_auth.py"
    spec = importlib.util.spec_from_file_location("check_local_auth", script_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    class FakeResp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b'{"service": "startup-simulator-backend", "mongo": "connected"}'

    with (
        patch.object(mod, "urlopen", return_value=FakeResp()),
        patch("sys.argv", ["check_local_auth.py", "--ui", "next"]),
        patch.dict(
            "os.environ",
            {
                "SUPABASE_AUTH_ENABLED": "False",
                "NEXT_PUBLIC_SUPABASE_URL": "https://YOUR_PROJECT.supabase.co",
                "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "YOUR_PUBLISHABLE_KEY",
            },
            clear=False,
        ),
    ):
        rc = mod.main()
    captured = capsys.readouterr().out
    assert rc == 0, captured
    assert "FAIL:" not in captured


def test_rate_limiter_never_exceeds_max_keys_even_when_all_active(monkeypatch):
    monkeypatch.setattr("app.core.rate_limit.time.monotonic", lambda: 100.0)
    limiter = RateLimiter(max_requests=2, window_seconds=10.0, max_keys=3)
    for i in range(6):
        limiter.check(f"active_{i}")
        assert len(limiter._hits) <= 3


@pytest.mark.asyncio
async def test_inmemory_collection_supports_nested_inc_push_and_array_field_queries():
    db = InMemoryDatabase()
    col = db["nested"]
    await col.insert_one({"_id": "1", "tags": ["alpha", "beta"], "meta": {"count": 2, "log": []}})

    await col.update_one({"_id": "1"}, {"$inc": {"meta.count": 3}, "$push": {"meta.log": "ok"}})
    doc = await col.find_one({"tags": "beta"})
    assert doc is not None
    assert doc["meta"]["count"] == 5
    assert doc["meta"]["log"] == ["ok"]

    in_doc = await col.find_one({"tags": {"$in": ["gamma", "alpha"]}})
    assert in_doc is not None and in_doc["_id"] == "1"
    nin_doc = await col.find_one({"tags": {"$nin": ["alpha"]}})
    assert nin_doc is None
