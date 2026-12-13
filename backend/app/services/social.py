"""Third-party posting tools.

Simulation only: no real external publishing or credentials are used. All social
output is treated as a draft/recommendation awaiting owner approval.
"""
from typing import Any, Dict


async def post_to_instagram(db, business, payload: Dict[str, Any]) -> Dict[str, Any]:
    content = payload.get("content") or payload.get("campaign_name", "")
    return {
        "status": "simulated",
        "mode": "simulation",
        "published": False,
        "provider": "instagram",
        "content_preview": content[:80],
    }
