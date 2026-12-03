"""Dedicated tracking ingestion, heartbeat, and pause/resume/stop control endpoints.

Used by the native Windows Activity Tracker, Chrome Extension (Manifest V3), and dashboard controls.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Literal, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_tracking_principal
from app.core.database import get_db
from app.models.entities import Profile, TrackingDevice, UserTrackingSettings
from app.schemas.schemas import (
    ActivityBatchIngestRequest,
    ActivityBatchIngestResponse,
    TrackingHeartbeatRequest,
    TrackingHeartbeatResponse,
)
from app.services.activity_service import ingest_activity_batch
from app.services.analytics_service import build_analytics_report

router = APIRouter(prefix="/tracking", tags=["Automatic Tracking (Windows & Chrome)"])


class TrackingControlRequest(BaseModel):
    action: Literal["start", "pause", "resume", "stop"]


@router.post("/events/batch", response_model=ActivityBatchIngestResponse)
def ingest_events_batch(
    body: ActivityBatchIngestRequest,
    principal: Tuple[Profile, Optional[TrackingDevice]] = Depends(get_tracking_principal),
    db: Session = Depends(get_db),
) -> ActivityBatchIngestResponse:
    user, device = principal
    if device is not None:
        if body.os_info:
            device.os_info = body.os_info[:120]
        if body.app_version:
            device.app_version = body.app_version[:40]

    accepted, dupes, ignored, tracking_status = ingest_activity_batch(
        db=db,
        user_id=user.id,
        events=body.events,
        device=device,
        bypass_tracking_pause_for_manual=False,
    )
    return ActivityBatchIngestResponse(
        accepted=accepted,
        duplicates_skipped=dupes,
        ignored_due_to_settings=ignored,
        tracking_status=tracking_status,
    )


@router.post("/heartbeat", response_model=TrackingHeartbeatResponse)
def tracking_heartbeat(
    body: TrackingHeartbeatRequest,
    principal: Tuple[Profile, Optional[TrackingDevice]] = Depends(get_tracking_principal),
    db: Session = Depends(get_db),
) -> TrackingHeartbeatResponse:
    user, device = principal
    now = datetime.now(timezone.utc)
    if device is not None:
        device.last_seen_at = now
        if body.os_info:
            device.os_info = body.os_info[:120]
        if body.app_version:
            device.app_version = body.app_version[:40]
        db.commit()

    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    return TrackingHeartbeatResponse(
        tracking_status=settings_row.tracking_status if settings_row else "paused",
        consent_given=settings_row.consent_given if settings_row else False,
        desktop_tracking_enabled=settings_row.desktop_tracking_enabled if settings_row else True,
        browser_tracking_enabled=settings_row.browser_tracking_enabled if settings_row else True,
        idle_threshold_seconds=settings_row.idle_threshold_seconds if settings_row else 300,
        poll_interval_seconds=settings_row.poll_interval_seconds if settings_row else 3,
        server_time=now,
    )


@router.get("/status")
def get_tracking_status(
    principal: Tuple[Profile, Optional[TrackingDevice]] = Depends(get_tracking_principal),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Return live tracking status and today's quick usage summary for extension popup / tray."""
    user, device = principal
    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    today_report = build_analytics_report(
        db=db,
        user_id=user.id,
        period="daily",
        tz_name=user.timezone or "UTC",
        persist_summaries=False,
    )
    return {
        "user_email": user.email,
        "device_name": device.device_name if device else "Web Dashboard",
        "tracking_status": settings_row.tracking_status if settings_row else "paused",
        "consent_given": settings_row.consent_given if settings_row else False,
        "desktop_tracking_enabled": settings_row.desktop_tracking_enabled if settings_row else True,
        "browser_tracking_enabled": settings_row.browser_tracking_enabled if settings_row else True,
        "idle_threshold_seconds": settings_row.idle_threshold_seconds if settings_row else 300,
        "poll_interval_seconds": settings_row.poll_interval_seconds if settings_row else 3,
        "today_active_seconds": today_report.total_active_seconds,
        "today_productive_seconds": today_report.productive_seconds,
        "today_distracting_seconds": today_report.distracting_seconds,
        "today_top_websites": [w.model_dump() for w in today_report.top_websites[:5]],
        "today_top_apps": [a.model_dump() for a in today_report.top_apps[:5]],
    }


@router.post("/control")
def control_tracking(
    body: TrackingControlRequest,
    principal: Tuple[Profile, Optional[TrackingDevice]] = Depends(get_tracking_principal),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Allow dashboard, Windows tracker, or Chrome extension to start/pause/resume/stop tracking."""
    user, _ = principal
    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    if settings_row is None:
        settings_row = UserTrackingSettings(user_id=user.id)
        db.add(settings_row)

    if body.action in ("start", "resume"):
        if not settings_row.consent_given:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Activity tracking consent must be granted before starting tracking.",
            )
        settings_row.tracking_status = "active"
    elif body.action == "pause":
        settings_row.tracking_status = "paused"
    elif body.action == "stop":
        settings_row.tracking_status = "stopped"

    db.commit()
    db.refresh(settings_row)
    return {
        "tracking_status": settings_row.tracking_status,
        "consent_given": settings_row.consent_given,
    }
