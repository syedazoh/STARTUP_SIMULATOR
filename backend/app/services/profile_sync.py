"""Bi-directional sync between approved agent executions and the canonical Business Profile.

Only executed, owner-authorized (or policy-approved) tasks update business state.
Recommendations never mutate the business record or profile.
"""

from datetime import datetime, timezone
from typing import Any, Dict

from ..database.utils import find_one

MAX_CUSTOM_CONTEXT_NOTES = 50


async def append_profile_note(db, business_id: str, label: str, text: str) -> None:
    now = datetime.now(timezone.utc)
    note = {
        "label": label[:80],
        "text": text[:600],
        "uploaded_at": now,
    }
    existing = await find_one(db["business_profiles"], {"business_id": business_id})
    if existing is None:
        await db["business_profiles"].insert_one(
            {
                "business_id": business_id,
                "brand": {},
                "product": {},
                "marketing": {},
                "finance": {},
                "operations": {},
                "custom_context": [note],
                "updated_at": now,
            }
        )
        return
    notes = (existing.get("custom_context", []) + [note])[-MAX_CUSTOM_CONTEXT_NOTES:]
    await db["business_profiles"].update_one(
        {"business_id": business_id},
        {"$set": {"custom_context": notes, "updated_at": now}},
    )


async def sync_profile_from_execution(
    db, agent_registry, business, task: Dict[str, Any], result: Dict[str, Any]
) -> None:
    kind = task.get("action_type", "")
    payload = task.get("payload") or {}
    now = datetime.now(timezone.utc)
    changed = False

    if kind == "recruitment_request":
        hired = int(result.get("headcount_approved") or payload.get("headcount") or 0)
        if hired > 0:
            role_name = str(payload.get("role") or "Team member").strip()[:100] or "Team member"
            department = str(payload.get("department") or "Operations").strip()[:100] or "Operations"
            salary = payload.get("monthly_salary")
            biz_doc = await find_one(db["businesses"], {"business_id": business.id})
            if biz_doc is not None:
                prev_headcount = int(biz_doc.get("starting_headcount") or 0)
                workforce = biz_doc.get("workforce") or {
                    "total_headcount": prev_headcount,
                    "positions": [],
                }
                positions = list(workforce.get("positions") or [])
                merged = False
                for pos in positions:
                    if (
                        str(pos.get("department", "")).casefold() == department.casefold()
                        and str(pos.get("role", "")).casefold() == role_name.casefold()
                        and pos.get("employment_type", "full_time") == "full_time"
                    ):
                        pos["count"] = int(pos.get("count") or 0) + hired
                        merged = True
                        break
                if not merged and len(positions) < 50:
                    positions.append(
                        {
                            "department": department,
                            "role": role_name,
                            "count": hired,
                            "employment_type": "full_time",
                        }
                    )
                new_total = max(
                    int(workforce.get("total_headcount") or 0) + hired,
                    sum(int(p.get("count") or 0) for p in positions),
                )
                await db["businesses"].update_one(
                    {"business_id": business.id},
                    {
                        "$set": {
                            "starting_headcount": prev_headcount + hired,
                            "workforce": {
                                "total_headcount": new_total,
                                "positions": positions,
                            },
                            "workforce_updated_at": now,
                        }
                    },
                )
            salary_note = f" at {salary}/mo each" if salary is not None else ""
            await append_profile_note(
                db,
                business.id,
                "HR Approved Hire",
                f"Approved simulated hire: +{hired} {role_name} ({department}){salary_note}. Workforce updated automatically.",
            )
            changed = True

    elif kind == "resource_request":
        qty = int(result.get("quantity_approved") or payload.get("quantity") or 0)
        if qty > 0:
            resource_type = str(payload.get("resource_type") or "Operational resource").strip()[:120]
            biz_doc = await find_one(db["businesses"], {"business_id": business.id})
            if biz_doc is not None:
                prev_res = int(biz_doc.get("starting_resources") or 0)
                await db["businesses"].update_one(
                    {"business_id": business.id},
                    {"$set": {"starting_resources": prev_res + qty}},
                )
            await append_profile_note(
                db,
                business.id,
                "Operations Provisioned",
                f"Approved simulated resource provisioning: +{qty} {resource_type}.",
            )
            changed = True

    elif kind == "campaign_launch":
        campaign_name = str(payload.get("campaign_name") or "Marketing campaign").strip()[:140]
        spent = result.get("financial_amount", payload.get("requested_budget", 0))
        await append_profile_note(
            db,
            business.id,
            "Marketing Campaign Executed",
            f"Approved simulated campaign '{campaign_name}' executed (simulated spend: {spent}).",
        )
        changed = True

    elif kind == "budget_request":
        dept = str(payload.get("department") or "Department").strip()[:100]
        amt = result.get("amount_approved", payload.get("amount", 0))
        await append_profile_note(
            db,
            business.id,
            "Finance Allocation",
            f"Approved simulated budget allocation of {amt} to {dept}.",
        )
        changed = True

    # Note: Do not invalidate agent_registry here — execute_task() already owns the
    # live runtime and its event_bus history. Agents read business_profiles and
    # businesses directly from MongoDB on every turn/plan.
    return changed
