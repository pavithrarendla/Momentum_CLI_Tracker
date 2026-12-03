"""Goals CRUD & progress tracking API routes."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Goal, Profile, Task
from app.schemas.schemas import GoalCreate, GoalResponse, GoalUpdate
from app.services.goal_service import list_user_goals_serialized, serialize_goal
from app.utils.sanitization import sanitize_text

router = APIRouter(prefix="/goals", tags=["Goals"])


@router.get("", response_model=List[GoalResponse])
def list_goals(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[GoalResponse]:
    return list_user_goals_serialized(db, user.id, status=status_filter)


@router.post("", response_model=GoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(
    body: GoalCreate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalResponse:
    goal = Goal(
        user_id=user.id,
        title=sanitize_text(body.title, 200),
        description=sanitize_text(body.description, 2000),
        category=body.category,
        target_hours=body.target_hours,
        completed_hours=0.0,
        deadline=body.deadline,
        status="active",
        color=body.color,
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return serialize_goal(goal, [])


@router.get("/{goal_id}", response_model=GoalResponse)
def get_goal(
    goal_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalResponse:
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user.id).first()
    if not goal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")
    tasks = db.query(Task).filter(Task.goal_id == goal.id, Task.user_id == user.id).all()
    return serialize_goal(goal, tasks)


@router.patch("/{goal_id}", response_model=GoalResponse)
def update_goal(
    goal_id: str,
    body: GoalUpdate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalResponse:
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user.id).first()
    if not goal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")

    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        if k == "title" and v is not None:
            v = sanitize_text(v, 200)
        elif k == "description" and v is not None:
            v = sanitize_text(v, 2000)
        setattr(goal, k, v)

    if goal.completed_hours >= goal.target_hours and "status" not in data and goal.status == "active":
        goal.status = "completed"

    db.commit()
    db.refresh(goal)
    tasks = db.query(Task).filter(Task.goal_id == goal.id, Task.user_id == user.id).all()
    return serialize_goal(goal, tasks)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(
    goal_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user.id).first()
    if not goal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")
    db.delete(goal)
    db.commit()
