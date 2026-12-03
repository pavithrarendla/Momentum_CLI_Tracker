"""Focus Timer REST routes with session persistence and overlap prevention."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import FocusSession, Goal, Profile, Task
from app.schemas.schemas import (
    FocusSessionResponse,
    FocusSessionStartRequest,
    FocusSessionStopRequest,
)
from app.services.focus_service import (
    finalize_focus_session,
    get_active_focus_session,
    serialize_focus_session,
)
from app.utils.intervals import ensure_utc
from app.utils.sanitization import sanitize_text

router = APIRouter(prefix="/focus", tags=["Focus Timer"])


@router.get("/active", response_model=Optional[FocusSessionResponse])
def get_active_session(
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Optional[FocusSessionResponse]:
    active = get_active_focus_session(db, user.id)
    if not active:
        return None
    return serialize_focus_session(db, active)


@router.post("/start", response_model=FocusSessionResponse, status_code=status.HTTP_201_CREATED)
def start_focus_session(
    body: FocusSessionStartRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FocusSessionResponse:
    existing = get_active_focus_session(db, user.id)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A focus session is already active. Stop or complete it before starting a new one.",
        )

    if body.goal_id:
        goal = db.query(Goal).filter(Goal.id == body.goal_id, Goal.user_id == user.id).first()
        if not goal:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")

    if body.task_id:
        task = db.query(Task).filter(Task.id == body.task_id, Task.user_id == user.id).first()
        if not task:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

    session = FocusSession(
        user_id=user.id,
        goal_id=body.goal_id,
        task_id=body.task_id,
        mode=body.mode,
        planned_duration_minutes=body.planned_duration_minutes,
        break_duration_minutes=body.break_duration_minutes,
        status="running",
        started_at=datetime.now(timezone.utc),
        total_paused_seconds=0,
        elapsed_seconds=0,
        notes=sanitize_text(body.notes, 1000),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return serialize_focus_session(db, session)


@router.post("/{session_id}/pause", response_model=FocusSessionResponse)
def pause_focus_session(
    session_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FocusSessionResponse:
    session = (
        db.query(FocusSession)
        .filter(FocusSession.id == session_id, FocusSession.user_id == user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Focus session not found")
    if session.status != "running":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot pause a focus session in '{session.status}' state",
        )

    session.status = "paused"
    session.paused_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)
    return serialize_focus_session(db, session)


@router.post("/{session_id}/resume", response_model=FocusSessionResponse)
def resume_focus_session(
    session_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FocusSessionResponse:
    session = (
        db.query(FocusSession)
        .filter(FocusSession.id == session_id, FocusSession.user_id == user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Focus session not found")
    if session.status != "paused":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot resume a focus session in '{session.status}' state",
        )

    now = datetime.now(timezone.utc)
    if session.paused_at is not None:
        session.total_paused_seconds += max(
            0, int((now - ensure_utc(session.paused_at)).total_seconds())
        )
    session.paused_at = None
    session.status = "running"
    db.commit()
    db.refresh(session)
    return serialize_focus_session(db, session)


@router.post("/{session_id}/stop", response_model=FocusSessionResponse)
def stop_focus_session(
    session_id: str,
    body: FocusSessionStopRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FocusSessionResponse:
    session = (
        db.query(FocusSession)
        .filter(FocusSession.id == session_id, FocusSession.user_id == user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Focus session not found")
    if session.status in ("completed", "cancelled"):
        return serialize_focus_session(db, session)

    updated = finalize_focus_session(
        db=db,
        session=session,
        status=body.status,
        notes=sanitize_text(body.notes, 1000) if body.notes is not None else None,
    )
    return serialize_focus_session(db, updated)


@router.get("/history", response_model=List[FocusSessionResponse])
def focus_history(
    limit: int = Query(default=30, ge=1, le=200),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FocusSessionResponse]:
    sessions = (
        db.query(FocusSession)
        .filter(FocusSession.user_id == user.id)
        .order_by(FocusSession.started_at.desc())
        .limit(limit)
        .all()
    )
    return [serialize_focus_session(db, s) for s in sessions]
