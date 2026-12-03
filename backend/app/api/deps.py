"""FastAPI dependency injection for DB sessions, User JWTs, and Device Tokens."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, Tuple

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    DEVICE_TOKEN_PREFIX,
    AuthenticationError,
    hash_device_token,
    verify_user_jwt,
)
from app.models.entities import Profile, TrackingDevice
from app.services.user_service import ensure_user_provisioned


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Profile:
    """Authenticate a dashboard/API request via verified Supabase (or dev) JWT."""
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization Bearer token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if token.startswith(DEVICE_TOKEN_PREFIX):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Device tracking tokens are restricted to tracking endpoints",
        )
    try:
        principal = verify_user_jwt(token)
    except AuthenticationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    return ensure_user_provisioned(db, principal)


def get_tracking_principal(
    authorization: Optional[str] = Header(default=None),
    x_device_token: Optional[str] = Header(default=None, alias="X-Momentum-Device-Token"),
    db: Session = Depends(get_db),
) -> Tuple[Profile, Optional[TrackingDevice]]:
    """Authenticate Windows Agent or Chrome Extension via Device Token OR User JWT."""
    raw_token = x_device_token or _extract_bearer(authorization)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing device token or user Bearer token",
        )

    if raw_token.startswith(DEVICE_TOKEN_PREFIX):
        digest = hash_device_token(raw_token)
        device = (
            db.query(TrackingDevice)
            .filter(TrackingDevice.token_hash == digest)
            .first()
        )
        if device is None or device.status == "revoked":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or revoked device tracking token",
            )
        profile = db.get(Profile, device.user_id)
        if profile is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Associated user profile not found",
            )
        device.last_seen_at = datetime.now(timezone.utc)
        db.commit()
        return profile, device

    # Otherwise validate as a regular user JWT
    try:
        principal = verify_user_jwt(raw_token)
    except AuthenticationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    profile = ensure_user_provisioned(db, principal)
    return profile, None
