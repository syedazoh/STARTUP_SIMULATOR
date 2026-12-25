"""Business (onboarding) routes"""

from datetime import datetime, timezone
from typing import List, Optional
from uuid import uuid4

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from ..deps import get_owned_business, require_verified_user
from ...database.utils import find_one
from ...models.auth_schemas import UserOut
from ...models.business_schemas import BusinessCreate, BusinessOut, Workforce, BusinessUpdate

router = APIRouter(prefix="/api/businesses", tags=["businesses"])

DEFAULT_ENABLED_AGENTS = ["finance", "marketing", "hr", "operations", "ceo"]


def _to_business_out(doc: dict) -> BusinessOut:
    return BusinessOut(
        id=doc["business_id"],
        owner_user_id=doc["owner_user_id"],
        company_name=doc["company_name"],
        industry=doc["industry"],
        starting_budget=doc["starting_budget"],
        starting_customer_base=doc["starting_customer_base"],
        starting_headcount=doc["starting_headcount"],
        starting_resources=doc["starting_resources"],
        enabled_agents=doc.get("enabled_agents", DEFAULT_ENABLED_AGENTS),
        workforce=doc.get("workforce"),
        created_at=doc["created_at"],
    )


@router.post("", response_model=BusinessOut, status_code=status.HTTP_201_CREATED)
async def create_business(
    payload: BusinessCreate, request: Request, user: UserOut = Depends(require_verified_user)
):
    business_id = str(uuid4())
    created_at = datetime.now(timezone.utc)
    enabled_agents = payload.enabled_agents or DEFAULT_ENABLED_AGENTS
    doc = {
        "business_id": business_id,
        "owner_user_id": user.id,
        "company_name": payload.company_name,
        "industry": payload.industry,
        "starting_budget": payload.starting_budget,
        "starting_customer_base": payload.starting_customer_base,
        "starting_headcount": payload.starting_headcount,
        "starting_resources": payload.starting_resources,
        "enabled_agents": enabled_agents,
        "workforce": payload.workforce.model_dump() if payload.workforce else None,
        "created_at": created_at,
    }
    await request.app.state.db["businesses"].insert_one(doc)
    # Seed an empty business profile so agents always have a shared context doc.
    await request.app.state.db["business_profiles"].insert_one(
        {
            "business_id": business_id,
            "brand": {},
            "product": {},
            "marketing": {},
            "finance": {},
            "operations": {},
            "custom_context": [],
            "updated_at": created_at,
        }
    )
    return _to_business_out(doc)


@router.get("", response_model=List[BusinessOut])
async def list_businesses(request: Request, user: UserOut = Depends(require_verified_user)):
    cursor = request.app.state.db["businesses"].find({"owner_user_id": user.id})
    docs = await cursor.to_list(length=200)
    return [_to_business_out(doc) for doc in docs]


@router.put("/{business_id}", response_model=BusinessOut)
async def update_business(
    payload: BusinessUpdate, request: Request, business: BusinessOut = Depends(get_owned_business)
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if "workforce" in updates and updates["workforce"] is not None:
        updates["workforce"] = updates["workforce"].model_dump() if hasattr(updates["workforce"], "model_dump") else updates["workforce"]
    if updates:
        await request.app.state.db["businesses"].update_one(
            {"business_id": business.id, "owner_user_id": business.owner_user_id},
            {"$set": updates},
        )
    refreshed = await find_one(
        request.app.state.db["businesses"], {"business_id": business.id}
    )
    registry = getattr(request.app.state, "agent_registry", None)
    if registry is not None:
        await registry.invalidate(business.id)
    return _to_business_out(refreshed)


@router.get("/{business_id}", response_model=BusinessOut)
async def get_business(business: BusinessOut = Depends(get_owned_business)):
    return business


@router.get("/{business_id}/finances")
async def finances(
    request: Request, business: BusinessOut = Depends(get_owned_business)
):
    from ...services import ledger

    runtime = await request.app.state.agent_registry.get_or_create(business)
    return ledger.public_account(
        await ledger.account_for(request.app.state.db, business, runtime)
    )


class CapitalAdjustmentIn(BaseModel):
    delta: float = Field(allow_inf_nan=False)
    reason: str = Field(default="Owner simulated budget update", max_length=300)


@router.post("/{business_id}/finances/adjust")
async def adjust_finances(
    payload: CapitalAdjustmentIn,
    request: Request,
    business: BusinessOut = Depends(get_owned_business),
):
    from ...services import ledger
    from ...services.profile_sync import append_profile_note

    try:
        dec = Decimal(str(payload.delta))
        if not dec.is_finite() or dec == 0:
            raise ValueError()
        if abs(dec) > Decimal("1000000000"):
            raise ValueError()
        delta_minor = int((dec * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    except (InvalidOperation, ValueError, TypeError, OverflowError) as exc:
        raise HTTPException(
            status_code=422,
            detail="Capital adjustment must be a finite non-zero amount within bounds",
        ) from exc

    runtime = await request.app.state.agent_registry.get_or_create(business)
    account = await ledger.adjust_capital(
        request.app.state.db, business, runtime, delta_minor, payload.reason
    )
    sign = "+" if delta_minor > 0 else "-"
    await append_profile_note(
        request.app.state.db,
        business.id,
        "Owner Budget Adjustment",
        f"Simulated capital adjusted by {sign}{abs(delta_minor) / 100:,.2f} ({payload.reason.strip() or 'Owner update'}). Available simulated funds: {ledger.amount(ledger.available(account)):,.2f}.",
    )
    registry = getattr(request.app.state, "agent_registry", None)
    if registry is not None:
        await registry.invalidate(business.id)
    return ledger.public_account(account)


@router.put("/{business_id}/workforce", response_model=BusinessOut)
async def update_workforce(payload: Workforce, request: Request, business: BusinessOut = Depends(get_owned_business)):
    # Reported planning context only: do not modify runtime HR state or starting values.
    await request.app.state.db["businesses"].update_one(
        {"business_id": business.id, "owner_user_id": business.owner_user_id},
        {"$set": {"workforce": payload.model_dump(), "workforce_updated_at": datetime.now(timezone.utc)}},
    )
    registry = getattr(request.app.state, "agent_registry", None)
    if registry is not None:
        await registry.invalidate(business.id)
    return business.model_copy(update={"workforce": payload})
