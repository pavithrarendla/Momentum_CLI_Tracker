"""AI Productivity Coach, Smart Distraction Analyzer, and Intelligent Goal Planner routes."""

from __future__ import annotations

from datetime import timedelta, date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models.entities import AIInsight, Goal, Profile, Task
from app.schemas.schemas import (
    AIInsightResponse,
    GoalPlanApproveRequest,
    GoalPlannerRequest,
    GoalResponse,
)
from app.services.ai_service import (
    _remaining_quota,
    generate_distraction_analysis,
    generate_goal_plan,
    generate_productivity_coach,
)
from app.services.goal_service import serialize_goal
from app.utils.intervals import ensure_utc
from app.utils.sanitization import sanitize_text

router = APIRouter(prefix="/ai", tags=["AI Productivity Insights"])


@router.post("/coach", response_model=AIInsightResponse)
def run_productivity_coach(
    force_refresh: bool = Query(default=False),
    tz: Optional[str] = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIInsightResponse:
    return generate_productivity_coach(
        db=db, user_id=user.id, force_refresh=force_refresh, tz_name=tz
    )


@router.post("/distractions", response_model=AIInsightResponse)
def run_distraction_analyzer(
    force_refresh: bool = Query(default=False),
    tz: Optional[str] = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIInsightResponse:
    return generate_distraction_analysis(
        db=db, user_id=user.id, force_refresh=force_refresh, tz_name=tz
    )


@router.post("/goal-planner", response_model=AIInsightResponse)
def run_goal_planner(
    body: GoalPlannerRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIInsightResponse:
    return generate_goal_plan(db=db, user_id=user.id, req=body)


@router.post("/goal-planner/approve", response_model=GoalResponse, status_code=status.HTTP_201_CREATED)
def approve_and_save_goal_plan(
    body: GoalPlanApproveRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalResponse:
    """Save an AI-generated goal plan ONLY after explicit user review and approval."""
    deadline = body.deadline or (date.today() + timedelta(days=30))
    goal = Goal(
        user_id=user.id,
        title=sanitize_text(body.goal_title, 200),
        description=sanitize_text(body.goal_description, 2000),
        category=body.category,
        target_hours=body.target_hours,
        completed_hours=0.0,
        deadline=deadline,
        status="active",
        color="#6366F1",
    )
    db.add(goal)
    db.flush()

    created_tasks: List[Task] = []
    for idx, t in enumerate(body.tasks[:50]):
        title = sanitize_text(str(t.get("title", "")), 255)
        if not title:
            continue
        priority = str(t.get("priority", "medium")).lower()
        if priority not in ("low", "medium", "high", "urgent"):
            priority = "medium"
        est_min = int(t.get("estimated_minutes", 45) or 45)
        task = Task(
            user_id=user.id,
            goal_id=goal.id,
            title=title,
            description=sanitize_text(str(t.get("description", "")), 1000),
            priority=priority,
            status="todo",
            estimated_minutes=max(5, min(480, est_min)),
            due_date=date.today() + timedelta(days=min(365, (idx // 3 + 1) * 7)),
        )
        db.add(task)
        created_tasks.append(task)

    db.commit()
    db.refresh(goal)
    return serialize_goal(goal, created_tasks)


@router.get("/history", response_model=List[AIInsightResponse])
def ai_insight_history(
    insight_type: Optional[str] = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[AIInsightResponse]:
    settings = get_settings()
    q = db.query(AIInsight).filter(AIInsight.user_id == user.id)
    if insight_type:
        q = q.filter(AIInsight.insight_type == insight_type)
    rows = q.order_by(AIInsight.created_at.desc()).limit(limit).all()
    rem = _remaining_quota(db, user.id, settings)
    return [
        AIInsightResponse(
            id=r.id,
            insight_type=r.insight_type,
            provider=r.provider,
            model=r.model,
            used_fallback=r.used_fallback,
            cached=True,
            summary=r.summary,
            payload=r.payload_json,
            created_at=ensure_utc(r.created_at),
            remaining_daily_requests=rem,
        )
        for r in rows
    ]


@router.get("/status")
def ai_status(
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    cfg = get_settings()
    return {
        "provider": cfg.ai_provider if cfg.ai_api_key else "rule_based",
        "model": cfg.ai_model if cfg.ai_api_key else "deterministic-v1",
        "llm_configured": bool(cfg.ai_api_key and cfg.ai_provider != "rule_based"),
        "daily_limit": cfg.ai_daily_request_limit,
        "remaining_daily_requests": _remaining_quota(db, user.id, cfg),
    }
