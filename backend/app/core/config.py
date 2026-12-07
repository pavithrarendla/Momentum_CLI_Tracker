"""Application settings loaded from environment variables."""

from __future__ import annotations

import os
import re
from functools import lru_cache
from pathlib import Path
from typing import List

from dotenv import load_dotenv
from pydantic import BaseModel, Field

# Load backend/.env or root .env if present
_BACKEND_DIR = Path(__file__).resolve().parents[2]
_ROOT_DIR = _BACKEND_DIR.parent
for _env_file in (_BACKEND_DIR / ".env", _ROOT_DIR / ".env"):
    if _env_file.exists():
        load_dotenv(_env_file, override=False)


def _bool_env(key: str, default: bool) -> bool:
    raw = os.getenv(key)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int_env(key: str, default: int) -> int:
    raw = os.getenv(key)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


class Settings(BaseModel):
    app_env: str = Field(default_factory=lambda: os.getenv("APP_ENV", "development"))
    app_name: str = Field(default_factory=lambda: os.getenv("APP_NAME", "Momentum API"))
    api_v1_prefix: str = "/api/v1"

    cors_origins_raw: str = Field(
        default_factory=lambda: os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
        )
    )
    cors_origin_regex_raw: str = Field(
        default_factory=lambda: os.getenv("CORS_ORIGIN_REGEX", "").strip()
    )

    # Supabase
    supabase_url: str = Field(default_factory=lambda: os.getenv("SUPABASE_URL", "").strip())
    supabase_anon_key: str = Field(default_factory=lambda: os.getenv("SUPABASE_ANON_KEY", "").strip())
    supabase_jwt_secret: str = Field(default_factory=lambda: os.getenv("SUPABASE_JWT_SECRET", "").strip())
    supabase_service_role_key: str = Field(
        default_factory=lambda: os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    )

    # Database
    database_url: str = Field(
        default_factory=lambda: os.getenv(
            "DATABASE_URL", f"sqlite:///{(_BACKEND_DIR / 'momentum_local.db').as_posix()}"
        )
    )

    # Auth & signing
    secret_key: str = Field(
        default_factory=lambda: os.getenv(
            "SECRET_KEY", "momentum-local-dev-secret-change-me-in-production-32bytes"
        )
    )
    allow_local_dev_auth: bool = Field(
        default_factory=lambda: _bool_env("ALLOW_LOCAL_DEV_AUTH", True)
    )

    # AI Provider (backend-only secrets)
    ai_provider: str = Field(default_factory=lambda: os.getenv("AI_PROVIDER", "openai").strip().lower())
    ai_api_key: str = Field(default_factory=lambda: os.getenv("AI_API_KEY", "").strip())
    ai_model: str = Field(default_factory=lambda: os.getenv("AI_MODEL", "gpt-4o-mini").strip())
    ai_base_url: str = Field(default_factory=lambda: os.getenv("AI_BASE_URL", "").strip())
    ai_timeout_seconds: int = Field(default_factory=lambda: _int_env("AI_TIMEOUT_SECONDS", 20))
    ai_daily_request_limit: int = Field(default_factory=lambda: _int_env("AI_DAILY_REQUEST_LIMIT", 50))
    ai_cache_ttl_minutes: int = Field(default_factory=lambda: _int_env("AI_CACHE_TTL_MINUTES", 30))

    @property
    def cors_origins(self) -> List[str]:
        origins = []
        for raw in self.cors_origins_raw.split(","):
            cleaned = raw.strip().rstrip("/")
            if cleaned and "*" not in cleaned:
                origins.append(cleaned)
        return origins

    @property
    def cors_origin_regex(self) -> str:
        patterns = [r"^chrome-extension://[a-z]{32}$"]
        for raw in self.cors_origins_raw.split(","):
            cleaned = raw.strip().rstrip("/")
            if not cleaned or "*" not in cleaned:
                continue
            if cleaned == "*":
                patterns.append(r"^https?://[^/]+$")
            else:
                escaped = re.escape(cleaned).replace(r"\*", r"[^/]+")
                patterns.append(f"^{escaped}$")
        if self.cors_origin_regex_raw:
            patterns.append(self.cors_origin_regex_raw)
        return "|".join(f"(?:{pattern})" for pattern in patterns)

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def supabase_configured(self) -> bool:
        return bool(
            self.supabase_url
            and "your-project-ref" not in self.supabase_url
            and (self.supabase_jwt_secret or self.supabase_anon_key)
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
