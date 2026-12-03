"""Activity logs, manual session linking, and customizable classification rules API."""

from __future__ import annotations

from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import ActivityLog, ActivityRule, Goal, Profile, Task
from app.schemas.schemas import (
    ActivityEventIngest,
    ActivityListResponse,
    ActivityLogResponse,
    ActivityLogUpdate,
    ActivityRuleCreate,
    ActivityRuleResponse,
    ActivityRuleUpdate,
)
from app.services.activity_service import ingest_activity_batch, reclassify_user_activities
from app.services.goal_service import add_hours_to_goal
from app.utils.intervals import local_date_range_to_utc
from app.utils.sanitization import sanitize_app_name, sanitize_domain

router = APIRouter(prefix="/activities", tags=["Activities & Classification Rules"])


@router.get("", response_model=ActivityListResponse)
def list_activities(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    source: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    include_idle: bool = Query(default=True),
    tz: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityListResponse:
    q = db.query(ActivityLog).filter(ActivityLog.user_id == user.id)
    tz_str = tz or user.timezone or "UTC"

    if start_date or end_date:
        s_date = start_date or end_date
        e_date = end_date or start_date
        assert s_date is not None and e_date is not None
        start_utc, end_utc = local_date_range_to_utc(s_date, e_date, tz_str)
        q = q.filter(ActivityLog.end_time > start_utc, ActivityLog.start_time < end_utc)

    if source:
        q = q.filter(ActivityLog.source == source)
    if category:
        q = q.filter(ActivityLog.category == category)
    if not include_idle:
        q = q.filter(ActivityLog.is_idle.is_(False))

    total = q.count()
    items = (
        q.order_by(ActivityLog.start_time.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return ActivityListResponse(
        items=[ActivityLogResponse.model_validate(x) for x in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("/manual", response_model=ActivityLogResponse, status_code=status.HTTP_201_CREATED)
def log_manual_activity(
    body: ActivityEventIngest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityLogResponse:
    payload = body.model_copy(update={"source": "manual"})
    accepted, _, _, _ = ingest_activity_batch(db, user.id, [payload])
    if accepted == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate or zero-duration activity interval",
        )
    latest = (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == user.id, ActivityLog.source == "manual")
        .order_by(ActivityLog.created_at.desc())
        .first()
    )
    if latest and latest.goal_id:
        add_hours_to_goal(db, user.id, latest.goal_id, latest.duration_seconds)
        db.commit()
    return ActivityLogResponse.model_validate(latest)


@router.patch("/{activity_id}", response_model=ActivityLogResponse)
def update_activity_log(
    activity_id: str,
    body: ActivityLogUpdate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityLogResponse:
    log = (
        db.query(ActivityLog)
        .filter(ActivityLog.id == activity_id, ActivityLog.user_id == user.id)
        .first()
    )
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity log not found")

    data = body.model_dump(exclude_unset=True)
    if "category" in data and data["category"] is not None:
        log.category = data["category"]

    if "goal_id" in data:
        new_goal_id = data["goal_id"]
        if new_goal_id is not None:
            g = db.query(Goal).filter(Goal.id == new_goal_id, Goal.user_id == user.id).first()
            if not g:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")
            if log.goal_id != new_goal_id:
                add_hours_to_goal(db, user.id, new_goal_id, log.duration_seconds)
        log.goal_id = new_goal_id

    if "task_id" in data:
        new_task_id = data["task_id"]
        if new_task_id is not None:
            t = db.query(Task).filter(Task.id == new_task_id, Task.user_id == user.id).first()
            if not t:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        log.task_id = new_task_id

    db.commit()
    db.refresh(log)
    return ActivityLogResponse.model_validate(log)


@router.delete("/{activity_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_activity_log(
    activity_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    log = (
        db.query(ActivityLog)
        .filter(ActivityLog.id == activity_id, ActivityLog.user_id == user.id)
        .first()
    )
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity log not found")
    db.delete(log)
    db.commit()


# ---------------------------------------------------------------------------
# Customizable Activity Classification Rules CRUD
# ---------------------------------------------------------------------------
@router.get("/rules", response_model=List[ActivityRuleResponse])
def list_rules(
    match_type: Optional[str] = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[ActivityRuleResponse]:
    q = db.query(ActivityRule).filter(ActivityRule.user_id == user.id)
    if match_type:
        q = q.filter(ActivityRule.match_type == match_type)
    rules = q.order_by(ActivityRule.priority.desc(), ActivityRule.pattern.asc()).all()
    return [ActivityRuleResponse.model_validate(r) for r in rules]


@router.post("/rules", response_model=ActivityRuleResponse, status_code=status.HTTP_201_CREATED)
def create_rule(
    body: ActivityRuleCreate,
    apply_existing: bool = Query(default=True),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityRuleResponse:
    if body.match_type == "domain":
        pattern = sanitize_domain(body.pattern) or body.pattern.strip().lower()
    else:
        pattern = sanitize_app_name(body.pattern).lower()

    existing = (
        db.query(ActivityRule)
        .filter(
            ActivityRule.user_id == user.id,
            ActivityRule.match_type == body.match_type,
            ActivityRule.pattern == pattern,
        )
        .first()
    )
    if existing:
        existing.category = body.category
        existing.priority = body.priority
        existing.is_default = False
        db.commit()
        db.refresh(existing)
        if apply_existing:
            reclassify_user_activities(db, user.id)
        return ActivityRuleResponse.model_validate(existing)

    rule = ActivityRule(
        user_id=user.id,
        match_type=body.match_type,
        pattern=pattern,
        category=body.category,
        priority=body.priority,
        is_default=False,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    if apply_existing:
        reclassify_user_activities(db, user.id)
    return ActivityRuleResponse.model_validate(rule)


@router.patch("/rules/{rule_id}", response_model=ActivityRuleResponse)
def update_rule(
    rule_id: str,
    body: ActivityRuleUpdate,
    apply_existing: bool = Query(default=True),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityRuleResponse:
    rule = (
        db.query(ActivityRule)
        .filter(ActivityRule.id == rule_id, ActivityRule.user_id == user.id)
        .first()
    )
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")

    data = body.model_dump(exclude_unset=True)
    if "pattern" in data and data["pattern"] is not None:
        rule.pattern = (
            sanitize_domain(data["pattern"]) or data["pattern"].strip().lower()
            if rule.match_type == "domain"
            else sanitize_app_name(data["pattern"]).lower()
        )
    if "category" in data and data["category"] is not None:
        rule.category = data["category"]
    if "priority" in data and data["priority"] is not None:
        rule.priority = data["priority"]
    rule.is_default = False

    db.commit()
    db.refresh(rule)
    if apply_existing:
        reclassify_user_activities(db, user.id)
    return ActivityRuleResponse.model_validate(rule)


@router.delete("/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(
    rule_id: str,
    apply_existing: bool = Query(default=True),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    rule = (
        db.query(ActivityRule)
        .filter(ActivityRule.id == rule_id, ActivityRule.user_id == user.id)
        .first()
    )
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
    db.delete(rule)
    db.commit()
    if apply_existing:
        reclassify_user_activities(db, user.id)
