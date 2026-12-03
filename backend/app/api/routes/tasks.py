"""Tasks CRUD & completion management routes."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Goal, Profile, Task
from app.schemas.schemas import TaskCreate, TaskResponse, TaskUpdate
from app.utils.sanitization import sanitize_text

router = APIRouter(prefix="/tasks", tags=["Tasks"])


def _serialize_task(task: Task, goal_titles: Dict[str, str]) -> TaskResponse:
    return TaskResponse(
        id=task.id,
        user_id=task.user_id,
        goal_id=task.goal_id,
        goal_title=goal_titles.get(task.goal_id) if task.goal_id else None,
        title=task.title,
        description=task.description,
        priority=task.priority,
        status=task.status,
        estimated_minutes=task.estimated_minutes,
        actual_minutes=task.actual_minutes,
        due_date=task.due_date,
        completed_at=task.completed_at,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


@router.get("", response_model=List[TaskResponse])
def list_tasks(
    goal_id: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[TaskResponse]:
    q = db.query(Task).filter(Task.user_id == user.id)
    if goal_id:
        q = q.filter(Task.goal_id == goal_id)
    if status_filter:
        q = q.filter(Task.status == status_filter)
    if priority:
        q = q.filter(Task.priority == priority)

    tasks = q.order_by(Task.created_at.desc()).all()
    goals = db.query(Goal.id, Goal.title).filter(Goal.user_id == user.id).all()
    goal_titles = {gid: title for gid, title in goals}
    return [_serialize_task(t, goal_titles) for t in tasks]


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    body: TaskCreate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResponse:
    goal_title = None
    if body.goal_id:
        goal = db.query(Goal).filter(Goal.id == body.goal_id, Goal.user_id == user.id).first()
        if not goal:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Referenced goal not found"
            )
        goal_title = goal.title

    task = Task(
        user_id=user.id,
        goal_id=body.goal_id,
        title=sanitize_text(body.title, 255),
        description=sanitize_text(body.description, 2000),
        priority=body.priority,
        status=body.status,
        estimated_minutes=body.estimated_minutes,
        due_date=body.due_date,
        completed_at=datetime.now(timezone.utc) if body.status == "completed" else None,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, {body.goal_id: goal_title} if body.goal_id and goal_title else {})


@router.patch("/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: str,
    body: TaskUpdate,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResponse:
    task = db.query(Task).filter(Task.id == task_id, Task.user_id == user.id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

    data = body.model_dump(exclude_unset=True)
    if "goal_id" in data and data["goal_id"] is not None:
        goal = db.query(Goal).filter(Goal.id == data["goal_id"], Goal.user_id == user.id).first()
        if not goal:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Referenced goal not found"
            )

    for k, v in data.items():
        if k == "title" and v is not None:
            v = sanitize_text(v, 255)
        elif k == "description" and v is not None:
            v = sanitize_text(v, 2000)
        setattr(task, k, v)

    if "status" in data:
        if data["status"] == "completed" and task.completed_at is None:
            task.completed_at = datetime.now(timezone.utc)
        elif data["status"] != "completed":
            task.completed_at = None

    db.commit()
    db.refresh(task)
    goal_titles = {}
    if task.goal_id:
        g = db.query(Goal.title).filter(Goal.id == task.goal_id).first()
        if g:
            goal_titles[task.goal_id] = g[0]
    return _serialize_task(task, goal_titles)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    task = db.query(Task).filter(Task.id == task_id, Task.user_id == user.id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    db.delete(task)
    db.commit()
