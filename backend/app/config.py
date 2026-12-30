"""Application Configuration"""
from typing import List, Optional, Union

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Insecure out-of-the-box values — fine for local dev (see credential_master_key's
# docstring below), but must never be what a production deploy is actually running
# on. Settings.validate_production_secrets fails startup loudly if debug=False and
# either default is still in effect, instead of silently signing tokens / encrypting
# credentials with a value anyone can read in this file's git history.
_DEFAULT_SECRET_KEY = "your-secret-key-change-in-production"
_DEFAULT_CREDENTIAL_MASTER_KEY = "iJ7xpFNwPD8CwdnW0NN6viQNZ0OF-87hwCWMbswRUWQ="


class Settings(BaseSettings):
    """Application settings from environment variables"""
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Startup Simulator"
    app_version: str = "0.1.0"
    debug: bool = True
    # Explicit local-only opt-in; ignored when debug=False.
    allow_in_memory_login: bool = False

    # Supabase auth (disabled by default; native MongoDB auth is primary).
    # Tests monkeypatch these to enable the legacy provider bridge.
    supabase_auth_enabled: bool = False
    supabase_url: Optional[str] = None
    supabase_publishable_key: Optional[str] = None

    # Resend email verification (SHA-256 single-use verification tokens)
    app_url: str = "http://localhost:3000"
    resend_api_key: Optional[str] = None
    resend_from_email: str = "onboarding@resend.dev"

    # Direct Google OAuth 2.0 + PKCE (SHA-256)
    google_client_id: Optional[str] = None
    google_client_secret: Optional[str] = None
    google_redirect_uri: str = "http://localhost:3000/auth/callback"

    mongodb_url: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "startup_simulator"

    background_jobs_enabled: bool = False
    redis_url: Optional[str] = None
    mcp_resource_url: str = "http://localhost:8000/mcp/"
    mcp_allowed_hosts: str = "localhost:*,127.0.0.1:*,testserver"
    rag_dense_enabled: bool = True
    rag_reranker_enabled: bool = True
    rag_allow_model_download: bool = False
    rag_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    rag_reranker_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"

    chroma_persist_dir: str = "./chroma_data"

    openai_api_key: Optional[str] = None
    image_model: str = 'gpt-image-1'
    gemini_api_key: Optional[str] = None
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_image_model: str = "gemini-2.5-flash-image"
    image_provider: str = "pollinations"
    pollinations_image_model: str = "flux"
    hf_token: Optional[str] = None
    hf_image_model: str = "black-forest-labs/FLUX.1-schnell"
    ai_min_request_interval_seconds: float = Field(default=2.0, ge=0, le=60, allow_inf_nan=False)

    secret_key: str = _DEFAULT_SECRET_KEY
    access_token_expire_minutes: int = Field(default=15, ge=1, le=60)
    refresh_token_expire_days: int = Field(default=7, ge=1, le=30)

    # Master key for the credential vault's envelope encryption (see
    # core/crypto.py). Must be a Fernet key — generate one with
    # `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
    # Never commit a real value; local dev falls back to a fixed key so the
    # app still runs out of the box, but anything storing real credentials
    # must override this via the environment.
    credential_master_key: str = _DEFAULT_CREDENTIAL_MASTER_KEY

    # Comma-separated list of origins allowed to call the API with credentials
    # (see main.py's CORSMiddleware). Defaults cover the Vite dev server and
    # its dev-mode proxy target; override in production with the deployed
    # frontend origin(s).
    # Union permits raw CSV to reach the validator in pydantic-settings 2.2,
    # which otherwise JSON-decodes list fields before validators run.
    allowed_origins: Union[List[str], str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://localhost:8000",
    ]

    # Application firewall settings (see middleware/firewall.py)
    firewall_enabled: bool = True
    firewall_rate_limit_enabled: bool = True
    firewall_trust_proxy_headers: bool = False
    firewall_allowed_hosts: Union[List[str], str] = [
        "localhost",
        "127.0.0.1",
        "backend",
        "testserver",
        "*.localhost",
    ]
    firewall_max_body_bytes: int = Field(default=2 * 1024 * 1024, ge=1024, le=50 * 1024 * 1024)
    firewall_max_upload_bytes: int = Field(default=5 * 1024 * 1024, ge=1024, le=50 * 1024 * 1024)
    firewall_auth_rpm: int = Field(default=20, ge=1, le=10000)
    firewall_ai_rpm: int = Field(default=30, ge=1, le=10000)
    firewall_api_rpm: int = Field(default=600, ge=1, le=100000)

    # Outbound egress / SSRF allowlist (see core/egress_guard.py)
    egress_allowed_domains: Union[List[str], str] = [
        "generativelanguage.googleapis.com",
        "api.resend.com",
        "accounts.google.com",
        "oauth2.googleapis.com",
        "openidconnect.googleapis.com",
        "www.googleapis.com",
        "image.pollinations.ai",
        "router.huggingface.co",
        "api-inference.huggingface.co",
    ]

    @field_validator("allowed_origins", "firewall_allowed_hosts", "egress_allowed_domains", mode="before")
    @classmethod
    def _split_csv_origins(cls, value):
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def _reject_default_secrets_in_production(self) -> "Settings":
        if self.debug:
            return self
        insecure = []
        if not self.secret_key or self.secret_key == _DEFAULT_SECRET_KEY:
            insecure.append("SECRET_KEY")
        if not self.credential_master_key or self.credential_master_key == _DEFAULT_CREDENTIAL_MASTER_KEY:
            insecure.append("CREDENTIAL_MASTER_KEY")
        if insecure:
            raise ValueError(
                f"Refusing to start with debug=False while still using the default "
                f"value for: {', '.join(insecure)}. Set a real secret via the "
                f"environment before running in production."
            )
        return self


settings = Settings()
