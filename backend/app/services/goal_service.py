"""Goal and task progress calculation helpers."""

from __future__ import annotations

from typing import Dict, List

from sqlalchemy.orm import Session

from app.models.entities import Goal, Task
from app.schemas.schemas import GoalResponse


def serialize_goal(goal: Goal, tasks: List[Task]) -> GoalResponse:
    total_tasks = len(tasks)
    completed_tasks = sum(1 for t in tasks if t.status == "completed")
    target = max(goal.target_hours, 0.01)
    progress = min(100.0, round((goal.completed_hours / target) * 100.0, 1))
    return GoalResponse(
        id=goal.id,
        user_id=goal.user_id,
        title=goal.title,
        description=goal.description,
        category=goal.category,
        target_hours=round(goal.target_hours, 2),
        completed_hours=round(goal.completed_hours, 2),
        progress_percent=progress,
        deadline=goal.deadline,
        status=goal.status,
        color=goal.color,
        tasks_total=total_tasks,
        tasks_completed=completed_tasks,
        created_at=goal.created_at,
        updated_at=goal.updated_at,
    )


def list_user_goals_serialized(db: Session, user_id: str, status: str | None = None) -> List[GoalResponse]:
    q = db.query(Goal).filter(Goal.user_id == user_id)
    if status:
        q = q.filter(Goal.status == status)
    goals = q.order_by(Goal.created_at.desc()).all()
    if not goals:
        return []

    goal_ids = [g.id for g in goals]
    all_tasks = (
        db.query(Task)
        .filter(Task.user_id == user_id, Task.goal_id.in_(goal_ids))
        .all()
    )
    tasks_by_goal: Dict[str, List[Task]] = {gid: [] for gid in goal_ids}
    for t in all_tasks:
        if t.goal_id in tasks_by_goal:
            tasks_by_goal[t.goal_id].append(t)

    return [serialize_goal(g, tasks_by_goal[g.id]) for g in goals]


def add_hours_to_goal(db: Session, user_id: str, goal_id: str | None, seconds: int) -> None:
    """Credit tracked focus or linked activity seconds to a user-owned goal."""
    if not goal_id or seconds <= 0:
        return
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user_id).first()
    if not goal:
        return
    goal.completed_hours = round((goal.completed_hours or 0.0) + (seconds / 3600.0), 2)
    if goal.completed_hours >= goal.target_hours and goal.status == "active":
        goal.status = "completed"
