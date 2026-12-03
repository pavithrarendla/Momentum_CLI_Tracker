"""Activity classification, deduplicated ingestion, and rule management service."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.entities import (
    ActivityLog,
    ActivityRule,
    Goal,
    Task,
    TrackingDevice,
    UserTrackingSettings,
)
from app.schemas.schemas import ActivityEventIngest
from app.utils.intervals import ensure_utc
from app.utils.sanitization import normalize_category, sanitize_app_name, sanitize_domain


def classify_activity(
    rules: List[ActivityRule],
    app_name: str,
    domain: Optional[str],
    is_idle: bool,
    explicit_category: Optional[str] = None,
) -> str:
    """Classify an activity using user-owned rules (domain rules first, then app rules).

    Never permanently locks any website or app — users have full CRUD over `rules`.
    """
    if is_idle:
        return "neutral"
    if explicit_category:
        return normalize_category(explicit_category)

    ordered = sorted(rules, key=lambda r: (r.priority, not r.is_default), reverse=True)

    clean_domain = sanitize_domain(domain)
    if clean_domain:
        # 1. Exact domain match
        for rule in ordered:
            if rule.match_type == "domain":
                pat = rule.pattern.strip().lower()
                if clean_domain == pat or clean_domain.endswith(f".{pat}"):
                    return normalize_category(rule.category)
        # 2. Substring domain rule match
        for rule in ordered:
            if rule.match_type == "domain":
                pat = rule.pattern.strip().lower()
                if pat and pat in clean_domain:
                    return normalize_category(rule.category)

    clean_app = sanitize_app_name(app_name).lower()
    if clean_app:
        # 1. Exact app name match (with or without .exe)
        base_no_ext = clean_app[:-4] if clean_app.endswith(".exe") else clean_app
        for rule in ordered:
            if rule.match_type == "app":
                pat = rule.pattern.strip().lower()
                pat_no_ext = pat[:-4] if pat.endswith(".exe") else pat
                if clean_app == pat or base_no_ext == pat_no_ext:
                    return normalize_category(rule.category)
        # 2. Substring app rule match
        for rule in ordered:
            if rule.match_type == "app":
                pat = rule.pattern.strip().lower()
                if pat and pat in clean_app:
                    return normalize_category(rule.category)

    return "neutral"


def ingest_activity_batch(
    db: Session,
    user_id: str,
    events: List[ActivityEventIngest],
    device: Optional[TrackingDevice] = None,
    bypass_tracking_pause_for_manual: bool = True,
) -> Tuple[int, int, int, str]:
    """Ingest a batch of activity intervals with idempotency, sanitization, and consent checks.

    Returns: (accepted, duplicates_skipped, ignored_due_to_settings, tracking_status)
    """
    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user_id)
        .first()
    )
    tracking_status = settings_row.tracking_status if settings_row else "paused"
    consent_given = settings_row.consent_given if settings_row else False
    desktop_enabled = settings_row.desktop_tracking_enabled if settings_row else True
    browser_enabled = settings_row.browser_tracking_enabled if settings_row else True

    rules = db.query(ActivityRule).filter(ActivityRule.user_id == user_id).all()

    accepted = 0
    duplicates_skipped = 0
    ignored_due_to_settings = 0

    for ev in events:
        is_manual = ev.source == "manual"

        # Enforce explicit consent & user pause/stop controls for automatic trackers
        if not is_manual:
            if not consent_given or tracking_status != "active":
                ignored_due_to_settings += 1
                continue
            if ev.source == "windows_app" and not desktop_enabled:
                ignored_due_to_settings += 1
                continue
            if ev.source == "chrome_extension" and not browser_enabled:
                ignored_due_to_settings += 1
                continue
        elif not bypass_tracking_pause_for_manual and tracking_status != "active":
            ignored_due_to_settings += 1
            continue

        start_utc = ensure_utc(ev.start_time)
        end_utc = ensure_utc(ev.end_time)
        duration = max(0, int(round((end_utc - start_utc).total_seconds())))
        if duration == 0:
            duplicates_skipped += 1
            continue

        # Clamp absurdly long single intervals (e.g. system clock jump > 24h)
        if duration > 86400:
            duration = 86400

        clean_app = sanitize_app_name(
            ev.app_name or ("Chrome" if ev.source == "chrome_extension" else "Unknown")
        )
        clean_domain = sanitize_domain(ev.domain)

        # Idempotency check 1: client_event_id
        if ev.client_event_id:
            existing = (
                db.query(ActivityLog.id)
                .filter(
                    ActivityLog.user_id == user_id,
                    ActivityLog.client_event_id == ev.client_event_id,
                )
                .first()
            )
            if existing is not None:
                duplicates_skipped += 1
                continue

        # Idempotency check 2: identical source + start + end + app + domain
        exact_dup = (
            db.query(ActivityLog.id)
            .filter(
                ActivityLog.user_id == user_id,
                ActivityLog.source == ev.source,
                ActivityLog.start_time == start_utc,
                ActivityLog.end_time == end_utc,
                ActivityLog.app_name == clean_app,
                ActivityLog.domain == clean_domain,
            )
            .first()
        )
        if exact_dup is not None:
            duplicates_skipped += 1
            continue

        # Validate goal_id / task_id ownership before attaching
        goal_id = None
        if ev.goal_id:
            g = db.query(Goal.id).filter(Goal.id == ev.goal_id, Goal.user_id == user_id).first()
            if g:
                goal_id = ev.goal_id
        task_id = None
        if ev.task_id:
            t = db.query(Task.id).filter(Task.id == ev.task_id, Task.user_id == user_id).first()
            if t:
                task_id = ev.task_id

        category = classify_activity(
            rules=rules,
            app_name=clean_app,
            domain=clean_domain,
            is_idle=ev.is_idle,
            explicit_category=ev.category,
        )

        log = ActivityLog(
            user_id=user_id,
            device_id=device.id if device else None,
            client_event_id=ev.client_event_id,
            source=ev.source,
            app_name=clean_app,
            domain=clean_domain,
            category=category,
            is_idle=ev.is_idle,
            goal_id=goal_id,
            task_id=task_id,
            start_time=start_utc,
            end_time=end_utc,
            duration_seconds=duration,
        )
        db.add(log)
        accepted += 1

    if device is not None:
        device.last_seen_at = datetime.now(timezone.utc)

    db.commit()
    return accepted, duplicates_skipped, ignored_due_to_settings, tracking_status


def reclassify_user_activities(db: Session, user_id: str) -> int:
    """Re-apply current classification rules across existing non-idle activities."""
    rules = db.query(ActivityRule).filter(ActivityRule.user_id == user_id).all()
    logs = (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == user_id, ActivityLog.is_idle.is_(False))
        .all()
    )
    updated = 0
    for log in logs:
        new_cat = classify_activity(rules, log.app_name, log.domain, False)
        if log.category != new_cat:
            log.category = new_cat
            updated += 1
    if updated:
        db.commit()
    return updated
