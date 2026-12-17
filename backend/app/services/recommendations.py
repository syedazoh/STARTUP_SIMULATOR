"""Recommendations are existing CEO plans, not a second task/approval store."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from ..database.utils import find_one
from ..models.recommendation_schemas import DraftContent
from . import ledger
from .audit import record_audit
from .supervision import activate_plan


def public(doc):return {k:v for k,v in doc.items() if k!='_id'}
def digest(value):return sha256(json.dumps(value,sort_keys=True,default=str,ensure_ascii=False).encode()).hexdigest()

async def evidence(db,registry,business):
    runtime=await registry.get_or_create(business)
    account=await ledger.account_for(db,business,runtime)
    tasks=await db['tasks'].find({'business_id':business.id}).sort('created_at',-1).to_list(length=200)
    counts={role:sum(t['agent']==role for t in tasks) for role in ('ceo','finance','marketing','hr','operations')}
    pending=sum(t['status']=='pending_approval' for t in tasks)
    return {'available_simulated_units':ledger.amount(ledger.available(account)),'workload':counts,'loaded_tasks':len(tasks),'pending_owner':pending,'reported_team':business.workforce.model_dump() if business.workforce else None,'as_of':datetime.now(timezone.utc).isoformat(),'limit':200}


def _clean_tag(raw: str) -> str:
    cleaned = "".join(ch for ch in raw.strip().lstrip("#") if ch.isalnum() or ch == "_")
    return f"#{cleaned[:60]}" if cleaned else ""


def _build_post_ideas(business, draft, hook: str, selected: str, hashtags: list[str], audience: str, visual_brief: str, rationale: str) -> list[dict]:
    alt = draft.caption_b or f"Behind the scenes at {business.company_name}: how we approach {business.industry}."
    return [
        {
            "idea_number": 1,
            "angle": "Primary launch spotlight",
            "platform": draft.platform,
            "hook": hook,
            "caption": selected,
            "hashtags": hashtags,
            "audience": audience,
            "visual_brief": visual_brief,
            "rationale": rationale,
        },
        {
            "idea_number": 2,
            "angle": "Community feedback & iteration",
            "platform": draft.platform,
            "hook": f"What would you improve first in {business.industry}?",
            "caption": alt,
            "hashtags": hashtags,
            "audience": audience,
            "visual_brief": f"Carousel or split-frame comparison highlighting {business.company_name} workflow.",
            "rationale": "Invite qualitative feedback before committing any simulated promotion budget.",
        },
        {
            "idea_number": 3,
            "angle": "Quick-read value summary",
            "platform": "facebook" if draft.platform == "instagram" else "instagram",
            "hook": f"3 things {business.company_name} focuses on for {business.industry}",
            "caption": f"{hook}\n\n{selected}",
            "hashtags": hashtags,
            "audience": audience,
            "visual_brief": visual_brief,
            "rationale": "Cross-platform draft variant ready for manual copy-paste; no external API connection used.",
        },
    ]


def describe(business,agent,proof,draft):
    if agent=='marketing':
        a=draft.caption_a or f'Meet {business.company_name}. Explore what we are building in {business.industry}. What would help you most?'
        b=draft.caption_b or f'Help shape the next step for {business.company_name}. Share what you would like to see from a business in {business.industry}.'
        hook=draft.hook or f'Introducing {business.company_name}: built for {business.industry}'
        raw_tags = [t for t in (_clean_tag(item) for item in getattr(draft, 'hashtags', [])) if t]
        if not raw_tags:
            brand_tag = _clean_tag(business.company_name) or "#Startup"
            industry_tag = _clean_tag(business.industry) or "#Business"
            raw_tags = list(dict.fromkeys([brand_tag, industry_tag, "#ProductLaunch", "#BuildInPublic"]))
        visual_brief=draft.visual_brief or f'Clean product-focused hero visual for {business.company_name} ({business.industry}) with clear headline contrast.'
        audience=draft.audience or f'People interested in {business.industry} (suggested audience, not measured targeting)'
        rationale=draft.rationale or 'Review an organic draft and collect feedback before committing promotion spend.'
        selected=a if draft.selected_caption=='a' else b
        post_ideas=_build_post_ideas(business,draft,hook,selected,raw_tags,audience,visual_brief,rationale)
        rec={'what':f'Review a {draft.platform.title()} draft for {business.company_name}.','why_now':f"There are {proof['pending_owner']} owner decisions in the loaded task snapshot. This draft can be reviewed without publishing or spending.",'decision_needed':'Approve this recommendation plan, request a revision, or reject it. Task execution still requires the existing owner approval.','hook':hook,'caption_a':a,'caption_b':b,'selected_caption':draft.selected_caption,'hashtags':raw_tags,'visual_brief':visual_brief,'audience':audience,'rationale':rationale,'promotion_budget':draft.promotion_budget,'platform':draft.platform,'post_ideas':post_ideas,'simulation_only':True}
        assignments=[{'department':'marketing','action_type':'social_draft','payload':{'platform':draft.platform,'caption':selected,'audience':audience,'rationale':rationale},'objective':f'Reviewable {draft.platform} draft for {business.company_name}','success_criteria':'Save an internal draft artifact; publish nothing and spend nothing.'}]
    else:
        count=proof['workload'][agent]
        what={'finance':'Review available funds before approving new spending.','operations':'Review recorded workload before adding delivery commitments.','hr':'Compare reported staffing with pending requests before proposing hiring.','ceo':'Prioritize pending owner decisions and coordinate the next plan.'}[agent]
        why=f"{proof['loaded_tasks']} tasks are loaded for this business; {count} belong to {agent.upper() if agent in {'hr','ceo'} else agent.title()}. Available simulated funds: {proof['available_simulated_units']:,.2f} units."
        if agent=='hr':why+=' '+('The employee breakdown is owner-reported context, not live HR headcount.' if proof['reported_team'] else 'No employee breakdown has been saved; ask the owner before assuming department staffing.')
        rec={'what':what,'why_now':why,'decision_needed':'Record your review, then use the department’s existing proposal form for a specific action. This advisory note creates no executable task.'}
        assignments=[]
    return rec,assignments


def format_post_pack(doc: dict, fmt: str = "md") -> tuple[str, str, str]:
    """Render a saved Marketing recommendation into a downloadable post pack."""
    if doc.get("proposed_by") != "marketing":
        raise HTTPException(422, "Post pack export is only available for Marketing recommendations")
    rec = doc.get("recommendation", {})
    ideas = rec.get("post_ideas") or []
    hashtags = rec.get("hashtags") or []
    tag_line = " ".join(hashtags)
    selected_caption = rec.get("caption_b") if rec.get("selected_caption") == "b" else rec.get("caption_a", "")
    if fmt == "json":
        body = json.dumps(
            {
                "plan_id": doc.get("plan_id"),
                "business_id": doc.get("business_id"),
                "status": doc.get("status"),
                "revision": doc.get("revision"),
                "simulation_only": True,
                "platform": rec.get("platform", "instagram"),
                "hook": rec.get("hook", ""),
                "selected_caption": selected_caption,
                "caption_a": rec.get("caption_a", ""),
                "caption_b": rec.get("caption_b", ""),
                "hashtags": hashtags,
                "audience": rec.get("audience", ""),
                "visual_brief": rec.get("visual_brief", ""),
                "rationale": rec.get("rationale", ""),
                "post_ideas": ideas,
            },
            indent=2,
            ensure_ascii=False,
        )
        return body, "application/json; charset=utf-8", f"post-pack-{doc['plan_id'][:12]}.json"
    if fmt == "txt":
        lines = [
            f"SOCIAL POST PACK (SIMULATION ONLY - NO EXTERNAL PUBLISHING)",
            f"Plan ID: {doc.get('plan_id')}",
            f"Platform: {rec.get('platform', 'instagram')}",
            f"Hook: {rec.get('hook', '')}",
            f"Selected Caption:\n{selected_caption}",
            f"Hashtags: {tag_line}",
            f"Audience: {rec.get('audience', '')}",
            f"Visual Brief: {rec.get('visual_brief', '')}",
            f"Rationale: {rec.get('rationale', '')}",
        ]
        for idea in ideas:
            lines.append(
                f"\n--- Idea {idea.get('idea_number')}: {idea.get('angle')} ({idea.get('platform')}) ---\n"
                f"Hook: {idea.get('hook')}\n"
                f"Caption: {idea.get('caption')}\n"
                f"Hashtags: {' '.join(idea.get('hashtags') or [])}\n"
                f"Visual Brief: {idea.get('visual_brief')}"
            )
        return "\n\n".join(lines), "text/plain; charset=utf-8", f"post-pack-{doc['plan_id'][:12]}.txt"
    lines = [
        "# Ready-to-Publish Social Post Pack",
        "> **Simulation Mode:** Generated locally without social media login or external publishing.",
        f"- **Plan ID:** `{doc.get('plan_id')}`",
        f"- **Platform:** {rec.get('platform', 'instagram')}",
        f"- **Audience:** {rec.get('audience', '')}",
        f"- **Hook:** {rec.get('hook', '')}",
        f"- **Hashtags:** {tag_line}",
        f"- **Visual Brief:** {rec.get('visual_brief', '')}",
        f"- **Rationale:** {rec.get('rationale', '')}",
        f"## Selected Caption\n\n{selected_caption}",
    ]
    if ideas:
        lines.append("## Post Ideas")
        for idea in ideas:
            lines.append(
                f"### Idea {idea.get('idea_number')}: {idea.get('angle')} ({idea.get('platform')})\n"
                f"- **Hook:** {idea.get('hook')}\n"
                f"- **Caption:** {idea.get('caption')}\n"
                f"- **Hashtags:** {' '.join(idea.get('hashtags') or [])}\n"
                f"- **Visual Brief:** {idea.get('visual_brief')}"
            )
    return "\n\n".join(lines), "text/markdown; charset=utf-8", f"post-pack-{doc['plan_id'][:12]}.md"

async def create(db,registry,business,payload):
    if payload.agent not in business.enabled_agents or 'ceo' not in business.enabled_agents:raise HTTPException(409,'Enable this role and CEO first')
    request_hash=digest(payload.model_dump(exclude={'request_id'}))
    plan_id=digest(['recommendation-v1',business.id,str(payload.request_id)])
    existing=await find_one(db['ceo_plans'],{'_id':plan_id,'business_id':business.id})
    if existing:
        if existing.get('request_hash')!=request_hash:raise HTTPException(409,'Request key was reused for different recommendation content')
        return public(existing)
    proof=await evidence(db,registry,business)
    recommendation,assignments=describe(business,payload.agent,proof,payload)
    contributions=[{'agent':payload.agent,'basis':'owner draft' if payload.caption_a or payload.caption_b else 'structured template, not an AI-generated claim','text':recommendation['why_now']}]
    if payload.agent=='marketing':
        requested=payload.promotion_budget;available=proof['available_simulated_units']
        contributions.append({'agent':'finance','basis':'authorized simulated ledger','text':f'Proposed promotion: {requested:,.2f} units; available: {available:,.2f} units. '+('No paid promotion was proposed.' if requested==0 else 'The proposal fits the current balance.' if requested<=available else 'The proposal exceeds the current balance.')+' This draft action spends nothing.'})
    doc={'_id':plan_id,'plan_id':plan_id,'business_id':business.id,'origin':'agent_recommendation','proposed_by':payload.agent,'request_hash':request_hash,'goal':recommendation['what'],'strategy':recommendation['rationale'] if payload.agent=='marketing' else recommendation['why_now'],'status':'draft','revision':0,'recommendation':recommendation,'contributions':contributions,'evidence':proof,'assignments':assignments,'feedback':[],'task_ids':[],'created_at':datetime.now(timezone.utc),'ceo_decision':None}
    try:await db['ceo_plans'].insert_one(doc)
    except DuplicateKeyError:
        existing=await find_one(db['ceo_plans'],{'_id':plan_id,'business_id':business.id})
        if existing.get('request_hash')!=request_hash:raise HTTPException(409,'Request key conflicts with saved content')
        return public(existing)
    await record_audit(db,business.owner_user_id,business.id,'recommendation_created',target_id=plan_id)
    return public(doc)

async def get(db,business,plan_id):
    doc=await find_one(db['ceo_plans'],{'plan_id':plan_id,'business_id':business.id,'origin':'agent_recommendation'})
    if not doc:raise HTTPException(404,'Recommendation not found')
    return doc

async def list_saved(db,business):
    docs=await db['ceo_plans'].find({'business_id':business.id,'origin':'agent_recommendation'}).sort('created_at',-1).to_list(length=50)
    return [public(d) for d in docs]

async def decide(db,registry,business,plan_id,payload):
    doc=await get(db,business,plan_id)
    if payload.expected_revision!=doc['revision']:raise HTTPException(409,'Recommendation changed; review the latest revision')
    if payload.decision=='approve':
        if doc['status'] in {'active','completed'}:return public(doc)
        if doc['proposed_by']=='marketing' and doc['recommendation']['promotion_budget']>0:
            current=await evidence(db,registry,business)
            if doc['recommendation']['promotion_budget']>current['available_simulated_units']:raise HTTPException(409,'Finance: proposed promotion exceeds the currently available simulated balance. Revise it first.')
        return await activate_plan(db,registry,business,plan_id,expected_revision=payload.expected_revision,decision_feedback=payload.feedback)
    if not payload.feedback:raise HTTPException(422,'Give a reason or revision feedback')
    status='needs_revision' if payload.decision=='request_changes' else 'rejected'
    changed=await db['ceo_plans'].find_one_and_update({'plan_id':plan_id,'business_id':business.id,'revision':payload.expected_revision,'status':'draft'},{'$set':{'status':status,'ceo_decision':{'decision':payload.decision,'reason':payload.feedback,'basis':'owner_recorded_ceo_review','actor_id':business.owner_user_id,'at':datetime.now(timezone.utc)}},'$push':{'feedback':{'revision':doc['revision'],'text':payload.feedback,'decision':payload.decision,'at':datetime.now(timezone.utc)}}},return_document=ReturnDocument.AFTER)
    if not changed:raise HTTPException(409,'Recommendation is no longer awaiting review')
    await record_audit(db,business.owner_user_id,business.id,'recommendation_reviewed',target_id=plan_id)
    return public(changed)

async def revise(db,registry,business,plan_id,payload):
    doc=await get(db,business,plan_id)
    if doc['proposed_by']!='marketing':raise HTTPException(422,'Use the existing department proposal form for a new advisory action')
    proof=await evidence(db,registry,business);recommendation,assignments=describe(business,'marketing',proof,payload.draft)
    changed=await db['ceo_plans'].find_one_and_update({'plan_id':plan_id,'business_id':business.id,'revision':payload.expected_revision,'status':{'$in':['draft','needs_revision']}},{'$set':{'recommendation':recommendation,'assignments':assignments,'evidence':proof,'strategy':recommendation['rationale'],'status':'draft','ceo_decision':None,'contributions':[{'agent':'marketing','basis':'owner revision','text':recommendation['rationale']},{'agent':'finance','basis':'authorized simulated ledger','text':f"Proposed promotion: {recommendation['promotion_budget']:,.2f} units; available: {proof['available_simulated_units']:,.2f} units. Draft execution spends nothing."}]},'$inc':{'revision':1}},return_document=ReturnDocument.AFTER)
    if not changed:raise HTTPException(409,'Recommendation changed or has already been activated; reload before editing')
    return public(changed)
