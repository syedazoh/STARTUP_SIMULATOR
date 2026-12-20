"""Run from backend/: python ../scripts/check_ai.py. Prints no credentials."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from pydantic import BaseModel
from app.config import settings
from app.core.llm import active_ai_provider, get_groq_llm, is_ai_configured
from app.core.llm_errors import report_llm_failure


class Probe(BaseModel):
    ok: bool


_ALLOWED_GEMINI_MODELS = {
    "gemini-4-hydrogen",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
}
_ALLOWED_GROQ_MODELS = {
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "llama-3.3-70b-versatile",
    "qwen/qwen3.8-27b",
}


async def check():
    print(f"Environment file: {Path('.env').resolve()}")
    provider = active_ai_provider()
    configured = is_ai_configured()
    print(f"AI configured: {configured} (provider={provider or 'none'})")
    if provider == "gemini":
        model = settings.gemini_model
        print(
            f"Model: {model}"
            if model in _ALLOWED_GEMINI_MODELS
            else "Model: custom Gemini model (inspect GEMINI_MODEL locally)"
        )
    elif provider == "groq":
        model = settings.groq_model
        print(
            f"Model: {model}"
            if model in _ALLOWED_GROQ_MODELS
            else "Model: custom model (inspect GROQ_MODEL locally)"
        )
    else:
        print("Model: unconfigured (set GEMINI_API_KEY or GROQ_API_KEY)")
    try:
        result = await asyncio.wait_for(
            get_groq_llm()
            .with_structured_output(Probe)
            .ainvoke("Return ok=true as a structured response."),
            timeout=30,
        )
        if not result.ok:
            raise ValueError("Probe did not return success")
    except Exception as exc:
        failure = report_llm_failure("diagnostic", exc)
        print(f"AI check FAILED [{failure.code}]: {failure.message}")
        return 1
    print("AI check PASSED: structured model response received.")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(check()))
