"""Authentication, profile, onboarding, device tokens, consent, export & deletion routes."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    AuthPrincipal,
    create_hs256_jwt,
    deterministic_dev_user_id,
    generate_device_token,
)
from app.models.entities import (
    AIInsight,
    ActivityLog,
    ActivityRule,
    DailySummary,
    FocusSession,
    Goal,
    Profile,
    Task,
    TimeEntry,
    TrackingDevice,
    UserTrackingSettings,
)
from app.schemas.schemas import (
    DevSessionRequest,
    DevSessionResponse,
    DeviceCreatedResponse,
    DeviceCreateRequest,
    DeviceResponse,
    OnboardingCompleteRequest,
    ProfileResponse,
    ProfileUpdate,
    TrackingSettingsResponse,
    TrackingSettingsUpdate,
)
from app.services.user_service import ensure_user_provisioned
from app.utils.sanitization import sanitize_text

router = APIRouter(prefix="/auth", tags=["Authentication & Account"])


@router.get("/config")
def auth_config() -> Dict[str, Any]:
    """Expose non-secret auth mode and public Supabase client config to the frontend."""
    cfg = get_settings()
    has_public_supabase = bool(
        cfg.supabase_url
        and "your-project-ref" not in cfg.supabase_url
        and cfg.supabase_anon_key
        and "your-supabase-anon" not in cfg.supabase_anon_key
    )
    return {
        "supabase_configured": cfg.supabase_configured,
        "supabase_url": cfg.supabase_url if has_public_supabase else "",
        "supabase_anon_key": cfg.supabase_anon_key if has_public_supabase else "",
        "local_dev_auth_enabled": bool(cfg.allow_local_dev_auth and not cfg.is_production),
        "app_env": cfg.app_env,
    }


@router.post("/dev-session", response_model=DevSessionResponse)
def create_local_dev_session(
    body: DevSessionRequest,
    db: Session = Depends(get_db),
) -> DevSessionResponse:
    """Issue a signed local-dev JWT when Supabase credentials are not configured yet.

    Security note:
    - Disabled automatically when APP_ENV=production or ALLOW_LOCAL_DEV_AUTH=false.
    - Never accepts or stores passwords in the application database.
    """
    cfg = get_settings()
    if cfg.is_production or not cfg.allow_local_dev_auth:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Local dev auth is disabled. Sign in with Supabase Auth.",
        )

    user_id = deterministic_dev_user_id(body.email)
    full_name = sanitize_text(body.full_name, 120) or body.email.split("@")[0].replace(".", " ").title()
    principal = AuthPrincipal(
        user_id=user_id,
        email=body.email,
        full_name=full_name,
        auth_method="local_dev_jwt",
    )
    profile = ensure_user_provisioned(db, principal)
    if body.full_name and profile.full_name != full_name:
        profile.full_name = full_name
        db.commit()
        db.refresh(profile)

    token = create_hs256_jwt(
        {
            "sub": profile.id,
            "email": profile.email,
            "full_name": profile.full_name,
            "iss": "momentum-local-dev",
        },
        cfg.secret_key,
        expires_in_seconds=86400 * 7,
    )
    return DevSessionResponse(
        access_token=token,
        user_id=profile.id,
        email=profile.email,
        full_name=profile.full_name,
    )


@router.get("/me")
def get_me(
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    devices = (
        db.query(TrackingDevice)
        .filter(TrackingDevice.user_id == user.id, TrackingDevice.status != "revoked")
        .order_by(TrackingDevice.created_at.desc())
        .all()
    )
    return {
        "profile": ProfileResponse.model_validate(user),
        "tracking_settings": TrackingSettingsResponse.model_validate(settings_row)
        if settings_row
        else None,
        "devices": [DeviceResponse.model_validate(d) for d in devices],
    }


@router.patch("/profile", response_model=ProfileResponse)
def update_profile(
    body: ProfileUpdate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        if k == "full_name" and v is not None:
            v = sanitize_text(v, 120)
        setattr(user, k, v)
    db.commit()
    db.refresh(user)
    return ProfileResponse.model_validate(user)


@router.get("/tracking-settings", response_model=TrackingSettingsResponse)
def get_tracking_settings(
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrackingSettingsResponse:
    row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    if row is None:
        row = UserTrackingSettings(user_id=user.id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return TrackingSettingsResponse.model_validate(row)


@router.patch("/tracking-settings", response_model=TrackingSettingsResponse)
def update_tracking_settings(
    body: TrackingSettingsUpdate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrackingSettingsResponse:
    row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    if row is None:
        row = UserTrackingSettings(user_id=user.id)
        db.add(row)

    data = body.model_dump(exclude_unset=True)
    if "consent_given" in data:
        row.consent_given = bool(data["consent_given"])
        if row.consent_given:
            row.consent_timestamp = datetime.now(timezone.utc)
        else:
            row.tracking_status = "stopped"

    if "tracking_status" in data:
        new_status = data["tracking_status"]
        if new_status == "active" and not row.consent_given:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Explicit activity tracking consent is required before starting tracking.",
            )
        row.tracking_status = new_status

    for key in (
        "desktop_tracking_enabled",
        "browser_tracking_enabled",
        "idle_threshold_seconds",
        "poll_interval_seconds",
        "store_window_titles",
    ):
        if key in data:
            setattr(row, key, data[key])

    db.commit()
    db.refresh(row)
    return TrackingSettingsResponse.model_validate(row)


@router.post("/onboarding")
def complete_onboarding(
    body: OnboardingCompleteRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if body.full_name:
        user.full_name = sanitize_text(body.full_name, 120)
    user.timezone = sanitize_text(body.timezone, 64) or "UTC"
    user.work_start_time = body.work_start_time
    user.work_end_time = body.work_end_time
    user.daily_focus_target_minutes = body.daily_focus_target_minutes
    user.onboarding_completed = True

    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user.id)
        .first()
    )
    if settings_row is None:
        settings_row = UserTrackingSettings(user_id=user.id)
        db.add(settings_row)

    settings_row.desktop_tracking_enabled = body.desktop_tracking_enabled
    settings_row.browser_tracking_enabled = body.browser_tracking_enabled
    settings_row.idle_threshold_seconds = body.idle_threshold_seconds
    settings_row.consent_given = body.consent_given
    if body.consent_given:
        settings_row.consent_timestamp = datetime.now(timezone.utc)
        settings_row.tracking_status = "active"
    else:
        settings_row.tracking_status = "paused"

    created_goal_id = None
    if body.initial_goal_title and body.initial_goal_title.strip():
        goal = Goal(
            user_id=user.id,
            title=sanitize_text(body.initial_goal_title, 200),
            description="Created during Momentum onboarding",
            category="development",
            target_hours=body.initial_goal_target_hours or 20.0,
            status="active",
        )
        db.add(goal)
        db.flush()
        created_goal_id = goal.id

    db.commit()
    db.refresh(user)
    db.refresh(settings_row)
    return {
        "profile": ProfileResponse.model_validate(user),
        "tracking_settings": TrackingSettingsResponse.model_validate(settings_row),
        "created_goal_id": created_goal_id,
    }


@router.get("/devices", response_model=List[DeviceResponse])
def list_devices(
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[DeviceResponse]:
    rows = (
        db.query(TrackingDevice)
        .filter(TrackingDevice.user_id == user.id, TrackingDevice.status != "revoked")
        .order_by(TrackingDevice.created_at.desc())
        .all()
    )
    return [DeviceResponse.model_validate(r) for r in rows]


@router.post("/devices", response_model=DeviceCreatedResponse, status_code=status.HTTP_201_CREATED)
def create_device_token(
    body: DeviceCreateRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeviceCreatedResponse:
    raw_token, token_hash, token_prefix = generate_device_token()
    device = TrackingDevice(
        user_id=user.id,
        device_name=sanitize_text(body.device_name, 120),
        device_type=body.device_type,
        token_hash=token_hash,
        token_prefix=token_prefix,
        status="active",
        os_info=sanitize_text(body.os_info, 120),
    )
    db.add(device)
    db.commit()
    db.refresh(device)

    resp = DeviceResponse.model_validate(device)
    return DeviceCreatedResponse(**resp.model_dump(), raw_token=raw_token)


@router.delete("/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_device(
    device_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    device = (
        db.query(TrackingDevice)
        .filter(TrackingDevice.id == device_id, TrackingDevice.user_id == user.id)
        .first()
    )
    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    device.status = "revoked"
    db.commit()


@router.get("/export")
def export_user_data(
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Export all user-owned productivity records for transparency & data portability."""
    goals = db.query(Goal).filter(Goal.user_id == user.id).all()
    tasks = db.query(Task).filter(Task.user_id == user.id).all()
    logs = db.query(ActivityLog).filter(ActivityLog.user_id == user.id).order_by(ActivityLog.start_time.desc()).limit(5000).all()
    rules = db.query(ActivityRule).filter(ActivityRule.user_id == user.id).all()
    sessions = db.query(FocusSession).filter(FocusSession.user_id == user.id).all()
    summaries = db.query(DailySummary).filter(DailySummary.user_id == user.id).all()

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": ProfileResponse.model_validate(user).model_dump(mode="json"),
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "category": g.category,
                "target_hours": g.target_hours,
                "completed_hours": g.completed_hours,
                "status": g.status,
                "deadline": g.deadline.isoformat() if g.deadline else None,
            }
            for g in goals
        ],
        "tasks": [
            {
                "id": t.id,
                "goal_id": t.goal_id,
                "title": t.title,
                "priority": t.priority,
                "status": t.status,
                "estimated_minutes": t.estimated_minutes,
                "actual_minutes": t.actual_minutes,
            }
            for t in tasks
        ],
        "activity_rules": [
            {"match_type": r.match_type, "pattern": r.pattern, "category": r.category}
            for r in rules
        ],
        "activity_logs": [
            {
                "source": a.source,
                "app_name": a.app_name,
                "domain": a.domain,
                "category": a.category,
                "is_idle": a.is_idle,
                "start_time": a.start_time.isoformat(),
                "end_time": a.end_time.isoformat(),
                "duration_seconds": a.duration_seconds,
            }
            for a in logs
        ],
        "focus_sessions": [
            {
                "mode": s.mode,
                "planned_duration_minutes": s.planned_duration_minutes,
                "elapsed_seconds": s.elapsed_seconds,
                "status": s.status,
                "started_at": s.started_at.isoformat(),
            }
            for s in sessions
        ],
        "daily_summaries": [
            {
                "date": ds.summary_date.isoformat(),
                "total_active_seconds": ds.total_active_seconds,
                "productive_seconds": ds.productive_seconds,
                "distracting_seconds": ds.distracting_seconds,
                "idle_seconds": ds.idle_seconds,
                "productivity_score": ds.productivity_score,
            }
            for ds in summaries
        ],
    }


@router.delete("/data")
def delete_user_tracking_data(
    scope: str = "activities",
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Delete user's activity history or all productivity data on request."""
    deleted: Dict[str, int] = {}
    if scope in ("activities", "all"):
        deleted["activity_logs"] = (
            db.query(ActivityLog).filter(ActivityLog.user_id == user.id).delete()
        )
        deleted["daily_summaries"] = (
            db.query(DailySummary).filter(DailySummary.user_id == user.id).delete()
        )
        deleted["ai_insights"] = (
            db.query(AIInsight).filter(AIInsight.user_id == user.id).delete()
        )
    if scope == "all":
        deleted["time_entries"] = (
            db.query(TimeEntry).filter(TimeEntry.user_id == user.id).delete()
        )
        deleted["focus_sessions"] = (
            db.query(FocusSession).filter(FocusSession.user_id == user.id).delete()
        )
        deleted["tasks"] = db.query(Task).filter(Task.user_id == user.id).delete()
        deleted["goals"] = db.query(Goal).filter(Goal.user_id == user.id).delete()
    db.commit()
    return {"status": "deleted", "scope": scope, "counts": deleted}
