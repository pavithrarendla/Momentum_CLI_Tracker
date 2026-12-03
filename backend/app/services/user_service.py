"""User profile provisioning and default editable classification rules."""

from __future__ import annotations

from typing import List, Tuple

from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal
from app.models.entities import ActivityRule, Profile, UserTrackingSettings

STARTER_ACTIVITY_RULES: List[Tuple[str, str, str, int]] = [
    ("app", "code.exe", "development", 50),
    ("app", "cursor.exe", "development", 50),
    ("app", "windowsterminal.exe", "development", 50),
    ("app", "wt.exe", "development", 50),
    ("app", "powershell.exe", "development", 50),
    ("app", "pwsh.exe", "development", 50),
    ("app", "cmd.exe", "development", 50),
    ("app", "mintty.exe", "development", 50),
    ("app", "pycharm64.exe", "development", 50),
    ("app", "idea64.exe", "development", 50),
    ("app", "postman.exe", "development", 50),
    ("app", "notion.exe", "productive", 50),
    ("app", "figma.exe", "productive", 50),
    ("app", "obsidian.exe", "productive", 50),
    ("app", "winword.exe", "productive", 50),
    ("app", "excel.exe", "productive", 50),
    ("app", "slack.exe", "communication", 50),
    ("app", "teams.exe", "communication", 50),
    ("app", "discord.exe", "communication", 50),
    ("app", "outlook.exe", "communication", 50),
    ("domain", "github.com", "development", 50),
    ("domain", "gitlab.com", "development", 50),
    ("domain", "stackoverflow.com", "development", 50),
    ("domain", "localhost", "development", 50),
    ("domain", "docs.python.org", "learning", 50),
    ("domain", "developer.mozilla.org", "learning", 50),
    ("domain", "coursera.org", "learning", 50),
    ("domain", "udemy.com", "learning", 50),
    ("domain", "mail.google.com", "communication", 50),
    ("domain", "calendar.google.com", "productive", 50),
    ("domain", "notion.so", "productive", 50),
    ("domain", "youtube.com", "neutral", 50),
    ("domain", "instagram.com", "distracting", 50),
    ("domain", "tiktok.com", "distracting", 50),
    ("domain", "reddit.com", "distracting", 50),
    ("domain", "x.com", "distracting", 50),
    ("domain", "twitter.com", "distracting", 50),
    ("domain", "netflix.com", "distracting", 50),
]


def ensure_user_provisioned(db: Session, principal: AuthPrincipal) -> Profile:
    """Ensure Profile, UserTrackingSettings, and starter ActivityRules exist for a verified user."""
    profile = db.get(Profile, principal.user_id)
    created_profile = False
    if profile is None:
        email = principal.email or f"{principal.user_id}@users.momentum.local"
        # Handle potential email collision if re-created under a different auth ID in dev
        existing_by_email = db.query(Profile).filter(Profile.email == email).first()
        if existing_by_email is not None:
            profile = existing_by_email
        else:
            profile = Profile(
                id=principal.user_id,
                email=email,
                full_name=principal.full_name or email.split("@")[0].replace(".", " ").title(),
            )
            db.add(profile)
            db.flush()
            created_profile = True

    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == profile.id)
        .first()
    )
    if settings_row is None:
        settings_row = UserTrackingSettings(
            user_id=profile.id,
            consent_given=False,
            tracking_status="paused",
            desktop_tracking_enabled=True,
            browser_tracking_enabled=True,
            idle_threshold_seconds=300,
            poll_interval_seconds=3,
            store_window_titles=False,
        )
        db.add(settings_row)
        db.flush()

    if created_profile:
        existing_count = (
            db.query(ActivityRule).filter(ActivityRule.user_id == profile.id).count()
        )
        if existing_count == 0:
            for match_type, pattern, category, priority in STARTER_ACTIVITY_RULES:
                db.add(
                    ActivityRule(
                        user_id=profile.id,
                        match_type=match_type,
                        pattern=pattern,
                        category=category,
                        priority=priority,
                        is_default=True,
                    )
                )
        db.commit()
        db.refresh(profile)
    else:
        db.commit()

    return profile
