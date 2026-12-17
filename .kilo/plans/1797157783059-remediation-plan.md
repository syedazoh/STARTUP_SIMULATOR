# Plan — Simulation-Only Marketing + Business Profile Capture

## Goal
Remove live Instagram posting and credential handling; keep all social output as draft recommendations. Ensure business registration captures full details, supports editing, and shares them across the simulation.

## Scope
- Backend: `backend/app/services/social.py`, `backend/app/api/routes/businesses.py`, `backend/app/models/business_schemas.py`, `backend/app/models/business_profile_schemas.py`, `backend/app/api/routes/business_profiles.py`, credential routes if present.
- Frontend/web UI for registration, profile editing, marketing drafts.

## Tasks
1. Remove live Instagram posting:
   - Delete or neutralize `post_to_instagram` live HTTP path; replace with simulated draft result: `status=simulated`, `mode=simulation`, `published=false`, no media_id.
   - Remove credential decryption usage in social path; drop credential routes/UI if solely for social (or mark deprecated).
   - Ensure marketing workflows only create drafts/recommendations; no "posted" status.
2. Registration captures all business details:
   - Extend `BusinessCreate`/`BusinessOut` with fields: description, target_audience, value_proposition, website, contact_email, location, founded_date, etc. (only if needed; prefer business profile).
   - Alternative: on business creation, auto-create an empty `business_profiles` doc seeded from registration; or require profile completion step.
3. Editable business profile:
   - Existing PUT `/api/businesses/{id}/profile` already replaces whole doc; verify UI edit flow and validation.
   - Add business-level edit endpoint for core fields (company_name, industry, etc.) if missing (`PUT /api/businesses/{id}`).
4. Share across simulation:
   - Ensure agent context builders read business + profile (already via chat context). Verify all agents receive profile in prompts.
   - Persist edits and reflect in subsequent agent calls.
5. Founder approval before simulated execution:
   - Marketing tasks require approval; simulated publication returns `published=false`.
   - No real external calls.

## Part 2 — Multi-Agent Intelligence Architecture

### Objective
Make all five agents (CEO, Finance, Marketing, HR, Operations) intelligent, coordinated, and measurable using LLM + prompt engineering + RAG + evaluation, without training separate models.

### Phases
1. Agent intelligence: specialized system prompts, departmental RAG retrieval, structured JSON output, relevance control.
2. CEO orchestration: task decomposition, delegation, consolidated recommendations, conflict detection, approvals.
3. RAG knowledge: departmental document ingestion, chunking, metadata, hybrid retrieval, source attribution.
4. Business workflows: unified task lifecycle with statuses, deadlines, dependencies, approval.
5. Agent workspaces: dashboards, marketing content copy/download.
6. Evaluation: scenario tests, metrics, prompt versioning.
7. Integration/testing: persistence, isolation, realtime.

### Key constraints
- No live social posting; Marketing only drafts.
- No fine-tuning initially; prompt + RAG first.
- Shared LLM infra with per-agent prompts/retrieval/eval.
- Controlled agent communication via orchestrator; no uncontrolled loops.
- Structured output validation before storage/forwarding.
- User approval for consequential actions.

### Validation
- Backend tests for orchestration, RAG, agents; frontend build/typecheck; browser acceptance.

## Risks
- Removing credential routes may break tests; update tests to reflect simulation-only.
- Need keep credential code if used elsewhere; inspect first.