"""Authentication & token security helpers for Supabase JWTs and Device Tokens.

Security invariants:
- Never stores user passwords in the application database.
- Verifies Supabase JWTs via HS256 (SUPABASE_JWT_SECRET) or Supabase Auth API fallback.
- Device tracking tokens (`mmt_...`) are stored strictly as SHA-256 hashes.
- Local dev JWTs are only accepted when ALLOW_LOCAL_DEV_AUTH=true and APP_ENV != production.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any, Dict, Optional

import httpx

from app.core.config import Settings, get_settings

try:
    import jwt as pyjwt  # type: ignore
except ImportError:  # pragma: no cover
    pyjwt = None


DEVICE_TOKEN_PREFIX = "mmt_"


@dataclass(frozen=True)
class AuthPrincipal:
    user_id: str
    email: str
    full_name: str = ""
    auth_method: str = "supabase_jwt"
    device_id: Optional[str] = None


class AuthenticationError(Exception):
    """Raised when an auth token is missing, invalid, or expired."""


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def create_hs256_jwt(payload: Dict[str, Any], secret: str, expires_in_seconds: int = 86400 * 7) -> str:
    """Create a standard HS256 JWT without external dependencies."""
    now = int(time.time())
    body = dict(payload)
    body.setdefault("iat", now)
    body.setdefault("exp", now + expires_in_seconds)

    header = {"alg": "HS256", "typ": "JWT"}
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(body, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_hs256_jwt(token: str, secret: str) -> Dict[str, Any]:
    """Verify and decode an HS256 JWT (signature + exp)."""
    if pyjwt is not None:
        try:
            return pyjwt.decode(
                token,
                secret,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
        except Exception as exc:
            raise AuthenticationError(f"Invalid JWT: {exc}") from exc

    parts = token.split(".")
    if len(parts) != 3:
        raise AuthenticationError("Malformed JWT token")

    h_b64, p_b64, s_b64 = parts
    try:
        header = json.loads(_b64url_decode(h_b64))
        payload = json.loads(_b64url_decode(p_b64))
        signature = _b64url_decode(s_b64)
    except Exception as exc:
        raise AuthenticationError("Invalid JWT encoding") from exc

    if header.get("alg") != "HS256":
        raise AuthenticationError("Unsupported JWT algorithm")

    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(signature, expected_sig):
        raise AuthenticationError("Invalid JWT signature")

    exp = payload.get("exp")
    if exp is not None and int(time.time()) > int(exp):
        raise AuthenticationError("JWT token has expired")

    return payload


def hash_device_token(raw_token: str) -> str:
    """Return SHA-256 hex digest of a raw device token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_device_token() -> tuple[str, str, str]:
    """Generate a high-entropy device token returning (raw_token, token_hash, token_prefix)."""
    raw = f"{DEVICE_TOKEN_PREFIX}{secrets.token_urlsafe(32)}"
    return raw, hash_device_token(raw), raw[:12]


def deterministic_dev_user_id(email: str) -> str:
    """Derive a stable UUIDv5 for a local development email address."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"momentum.local:{email.strip().lower()}"))


def verify_supabase_token_via_api(token: str, settings: Settings) -> Optional[AuthPrincipal]:
    """Fallback verification against Supabase Auth /auth/v1/user (supports ES256/RS256/key rotation)."""
    if not settings.supabase_url or not settings.supabase_anon_key:
        return None
    if "your-project-ref" in settings.supabase_url:
        return None

    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/user"
    try:
        resp = httpx.get(
            url,
            headers={
                "Authorization": f"Bearer {token}",
                "apikey": settings.supabase_anon_key,
            },
            timeout=6.0,
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        user_id = data.get("id")
        email = data.get("email", "")
        if not user_id:
            return None
        meta = data.get("user_metadata") or {}
        return AuthPrincipal(
            user_id=str(user_id),
            email=str(email),
            full_name=str(meta.get("full_name", "")),
            auth_method="supabase_api",
        )
    except Exception:
        return None


def verify_user_jwt(token: str, settings: Optional[Settings] = None) -> AuthPrincipal:
    """Verify a Bearer JWT issued by Supabase Auth (or local dev auth when explicitly enabled)."""
    cfg = settings or get_settings()

    # 1. Try Supabase HS256 JWT secret
    if cfg.supabase_jwt_secret and "your-supabase-jwt-secret" not in cfg.supabase_jwt_secret:
        try:
            payload = decode_hs256_jwt(token, cfg.supabase_jwt_secret)
            sub = payload.get("sub")
            if sub:
                meta = payload.get("user_metadata") or {}
                return AuthPrincipal(
                    user_id=str(sub),
                    email=str(payload.get("email", "")),
                    full_name=str(meta.get("full_name", "")),
                    auth_method="supabase_jwt",
                )
        except AuthenticationError:
            pass

    # 2. Try Supabase Auth API verification (handles asymmetric keys / JWKS cleanly)
    if cfg.supabase_configured:
        principal = verify_supabase_token_via_api(token, cfg)
        if principal is not None:
            return principal

    # 3. Try local dev JWT ONLY when explicitly allowed and never in production
    if cfg.allow_local_dev_auth and not cfg.is_production:
        try:
            payload = decode_hs256_jwt(token, cfg.secret_key)
            if payload.get("iss") == "momentum-local-dev" and payload.get("sub"):
                return AuthPrincipal(
                    user_id=str(payload["sub"]),
                    email=str(payload.get("email", "")),
                    full_name=str(payload.get("full_name", "")),
                    auth_method="local_dev_jwt",
                )
        except AuthenticationError as exc:
            raise AuthenticationError(f"Authentication failed: {exc}") from exc

    raise AuthenticationError("Invalid or expired authentication token")
