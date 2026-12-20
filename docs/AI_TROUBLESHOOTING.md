# Diagnose AI chat and summary fallbacks

A completed simulation or HTTP 200 chat response does not prove a model call succeeded. The application can return deterministic simulation results and store a readable fallback reply when AI is unavailable. New responses explain missing credentials, rejected credentials, model access, rate limits, connection failures, or invalid output. Server logs include only the error category, status and exception type, not provider bodies or prompts.

## Native VS Code / Git Bash setup

When running Uvicorn from `backend/`, settings read **backend/.env**. The Docker file `docker/.env` is not loaded by native Uvicorn.

The backend is **Gemini-only** (using the official `google-genai` SDK and the async Interactions API). Groq (`GROQ_API_KEY`) has been removed. In `backend/.env`, configure:

```dotenv
GEMINI_API_KEY=<your real Google AI Studio key, kept private>
GEMINI_MODEL=gemini-4-hydrogen
```

Create a key at [Google AI Studio API keys](https://aistudio.google.com/apikey).

From `backend/` with the virtual environment active:

```bash
python ../scripts/check_ai.py
```

This sends one small structured-output probe (which may use provider quota) and prints only safe diagnostic information. It times out after 30 seconds. Share its category/message if it fails; do not share your key or `.env` contents. If the model shown is unexpected, check whether your terminal has an exported `GEMINI_MODEL` overriding the file.

After changing `.env`, fully stop Uvicorn with Ctrl+C and start it again:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Then verify `GET http://127.0.0.1:8000/health` returns `"ai_configured": true, "ai_provider": "gemini"`, test Finance chat with `What is our current budget?`, and run a short simulation for a new summary. Existing saved fallback messages will not be rewritten automatically.

## Interpret the result

| Category | Check |
| --- | --- |
| `not_configured` | Real `GEMINI_API_KEY` in the `.env` read by this process |
| `authentication` | Key validity and whether it has been revoked (`UNAUTHENTICATED` / `API_KEY_INVALID`) |
| `permission_denied` | Google Cloud / AI Studio project permissions (`PERMISSION_DENIED`) |
| `model_unavailable` | Model ID (`GEMINI_MODEL`) and account access (`NOT_FOUND`) |
| `rate_limit` | Quota/rate limits (`RESOURCE_EXHAUSTED`); wait before another request |
| `connection` | Server connectivity, proxy and certificate configuration |
| `provider_error` | Provider availability; retry later |
| `invalid_response` | Structured-output compatibility/validation; report this category for investigation |

## Database is a separate issue

`MongoDB unavailable ... using in-memory fallback` means MongoDB is not reachable. Restarting the backend clears fallback users, businesses and sessions. Start/configure MongoDB for persistence; fixing the Gemini key does not connect MongoDB. A Hugging Face warning about unauthenticated embedding downloads is also separate from Gemini authentication.

## Docker setup

Set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-4-hydrogen` in `docker/.env`, then recreate the backend so it receives the new environment:

```bash
docker compose --env-file docker/.env -f docker/docker-compose.yml up -d --force-recreate backend
```

(Add `--build` when backend dependencies or `Dockerfile` changed.)

## Source and verification limits

- [Google AI Studio API keys](https://aistudio.google.com/apikey)
- [Gemini API structured output docs](https://aistudio.google.com/docs/structured-output)

Unit/API tests exercise failure categories with fake provider errors and assert that secrets never enter replies or logs. A real account/key must pass `scripts/check_ai.py` before live AI functionality is considered verified.

## Bounded requests and rejected structured responses

All configured Gemini calls share one queue on the backend event loop, across businesses, departments and callers. The supported deployment is still one backend process. There is one active AI request, at most 16 admitted requests, a 30-second overall deadline (including queueing), and at most two provider attempts. SDK retries are disabled (`retry_options={"attempts": 1}`, `timeout=20_000` ms) so agent graphs cannot multiply this budget. `AI_MIN_REQUEST_INTERVAL_SECONDS` defaults to 2; provider `Retry-After` takes precedence. Long cooldowns return an unavailable result without waiting or sending an early retry.

Requests run statelessly (`store=False`) with `generation_config={"thinking_level": "low"}` and strict JSON Schema `response_format` validated by Pydantic before any action can be requested. Safe diagnostics distinguish `invalid_request`, `structured_output` and `context_length` from a generic invalid response. Logs retain only allowlisted provider error codes and parameter names; they never include provider error messages, failed generations, prompts, headers or credentials.

## Local decision history

The history page requests `/api/businesses/{id}/simulation/simulation-runs`. Manual events with a null/missing tick remain visible beside simulated events. The in-memory store sorts nulls before values in ascending order (after them in descending order), instead of comparing `None` with an integer. A run-history load failure is shown separately from the decision log.
