"""Focus timer session lifecycle with persistence, overlap protection, and goal accounting."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.models.entities import FocusSession, Goal, Task, TimeEntry
from app.schemas.schemas import FocusSessionResponse
from app.services.goal_service import add_hours_to_goal
from app.utils.intervals import ensure_utc


def compute_live_elapsed_seconds(session: FocusSession, now: Optional[datetime] = None) -> int:
    """Compute exact active elapsed seconds for a running, paused, or completed focus session."""
    if session.status in ("completed", "cancelled"):
        return max(0, int(session.elapsed_seconds or 0))

    ref = ensure_utc(now or datetime.now(timezone.utc))
    started = ensure_utc(session.started_at)
    paused_total = int(session.total_paused_seconds or 0)

    if session.status == "paused" and session.paused_at is not None:
        paused_at = ensure_utc(session.paused_at)
        elapsed = int((paused_at - started).total_seconds()) - paused_total
        return max(0, elapsed)

    elapsed = int((ref - started).total_seconds()) - paused_total
    return max(0, elapsed)


def serialize_focus_session(
    db: Session, session: FocusSession, now: Optional[datetime] = None
) -> FocusSessionResponse:
    elapsed = compute_live_elapsed_seconds(session, now=now)
    planned_seconds = session.planned_duration_minutes * 60
    remaining = max(0, planned_seconds - elapsed) if session.status in ("running", "paused") else 0

    goal_title = None
    if session.goal_id:
        g = db.query(Goal.title).filter(Goal.id == session.goal_id).first()
        goal_title = g[0] if g else None

    task_title = None
    if session.task_id:
        t = db.query(Task.title).filter(Task.id == session.task_id).first()
        task_title = t[0] if t else None

    return FocusSessionResponse(
        id=session.id,
        goal_id=session.goal_id,
        goal_title=goal_title,
        task_id=session.task_id,
        task_title=task_title,
        mode=session.mode,
        planned_duration_minutes=session.planned_duration_minutes,
        break_duration_minutes=session.break_duration_minutes,
        status=session.status,
        started_at=ensure_utc(session.started_at),
        paused_at=ensure_utc(session.paused_at) if session.paused_at else None,
        ended_at=ensure_utc(session.ended_at) if session.ended_at else None,
        total_paused_seconds=session.total_paused_seconds,
        elapsed_seconds=elapsed,
        remaining_seconds=remaining,
        notes=session.notes,
    )


def get_active_focus_session(db: Session, user_id: str) -> Optional[FocusSession]:
    return (
        db.query(FocusSession)
        .filter(
            FocusSession.user_id == user_id,
            FocusSession.status.in_(["running", "paused"]),
        )
        .order_by(FocusSession.started_at.desc())
        .first()
    )


def finalize_focus_session(
    db: Session,
    session: FocusSession,
    status: str = "completed",
    notes: Optional[str] = None,
) -> FocusSession:
    """Stop a focus session cleanly, record a TimeEntry, and credit Goal/Task progress."""
    now = datetime.now(timezone.utc)
    if session.status == "paused" and session.paused_at is not None:
        session.total_paused_seconds += max(
            0, int((now - ensure_utc(session.paused_at)).total_seconds())
        )
        session.paused_at = None

    elapsed = compute_live_elapsed_seconds(session, now=now)
    session.elapsed_seconds = elapsed
    session.status = status
    session.ended_at = now
    if notes is not None:
        session.notes = notes

    # Credit time entry & goal/task progress only when meaningful focus occurred
    if elapsed >= 5 and status == "completed":
        entry = TimeEntry(
            user_id=session.user_id,
            goal_id=session.goal_id,
            task_id=session.task_id,
            source="focus_session",
            description=session.notes or f"{session.mode.title()} focus session",
            start_time=ensure_utc(session.started_at),
            end_time=now,
            duration_seconds=elapsed,
        )
        db.add(entry)
        add_hours_to_goal(db, session.user_id, session.goal_id, elapsed)
        if session.task_id:
            task = (
                db.query(Task)
                .filter(Task.id == session.task_id, Task.user_id == session.user_id)
                .first()
            )
            if task:
                task.actual_minutes = (task.actual_minutes or 0) + max(1, round(elapsed / 60))

    db.commit()
    db.refresh(session)
    return session
