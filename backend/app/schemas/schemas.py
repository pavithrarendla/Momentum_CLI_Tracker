"""Pydantic v2 schemas for Momentum REST APIs and structured AI responses."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

CategoryType = Literal[
    "productive", "distracting", "neutral", "communication", "learning", "development"
]
PriorityType = Literal["low", "medium", "high", "urgent"]
TaskStatusType = Literal["todo", "in_progress", "completed"]
GoalStatusType = Literal["active", "completed", "paused", "archived"]
TrackingStatusType = Literal["active", "paused", "stopped"]
DeviceType = Literal["windows_agent", "chrome_extension"]
ActivitySourceType = Literal["windows_app", "chrome_extension", "manual"]


# ---------------------------------------------------------------------------
# Auth & Profile
# ---------------------------------------------------------------------------
class DevSessionRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    full_name: str = Field(default="", max_length=120)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Enter a valid email address")
        return cleaned


class DevSessionResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    email: str
    full_name: str
    mode: str = "local_dev"


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    avatar_url: Optional[str] = None
    timezone: str
    daily_focus_target_minutes: int
    work_start_time: str
    work_end_time: str
    onboarding_completed: bool
    created_at: datetime


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    avatar_url: Optional[str] = Field(default=None, max_length=500)
    timezone: Optional[str] = Field(default=None, max_length=64)
    daily_focus_target_minutes: Optional[int] = Field(default=None, ge=15, le=960)
    work_start_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    work_end_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    onboarding_completed: Optional[bool] = None


class TrackingSettingsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    consent_given: bool
    consent_timestamp: Optional[datetime] = None
    tracking_status: TrackingStatusType
    desktop_tracking_enabled: bool
    browser_tracking_enabled: bool
    idle_threshold_seconds: int
    poll_interval_seconds: int
    store_window_titles: bool


class TrackingSettingsUpdate(BaseModel):
    consent_given: Optional[bool] = None
    tracking_status: Optional[TrackingStatusType] = None
    desktop_tracking_enabled: Optional[bool] = None
    browser_tracking_enabled: Optional[bool] = None
    idle_threshold_seconds: Optional[int] = Field(default=None, ge=30, le=3600)
    poll_interval_seconds: Optional[int] = Field(default=None, ge=2, le=30)
    store_window_titles: Optional[bool] = None


class OnboardingCompleteRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    timezone: str = Field(default="UTC", max_length=64)
    work_start_time: str = Field(default="09:00", pattern=r"^\d{2}:\d{2}$")
    work_end_time: str = Field(default="17:30", pattern=r"^\d{2}:\d{2}$")
    daily_focus_target_minutes: int = Field(default=240, ge=15, le=960)
    desktop_tracking_enabled: bool = True
    browser_tracking_enabled: bool = True
    idle_threshold_seconds: int = Field(default=300, ge=30, le=3600)
    consent_given: bool = False
    initial_goal_title: Optional[str] = Field(default=None, max_length=200)
    initial_goal_target_hours: Optional[float] = Field(default=20.0, gt=0, le=2000)


class DeviceCreateRequest(BaseModel):
    device_name: str = Field(..., min_length=1, max_length=120)
    device_type: DeviceType
    os_info: str = Field(default="", max_length=120)


class DeviceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    device_name: str
    device_type: DeviceType
    token_prefix: str
    status: str
    last_seen_at: Optional[datetime] = None
    os_info: str
    app_version: str
    created_at: datetime


class DeviceCreatedResponse(DeviceResponse):
    raw_token: str


# ---------------------------------------------------------------------------
# Goals & Tasks
# ---------------------------------------------------------------------------
class GoalCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    category: CategoryType = "development"
    target_hours: float = Field(default=10.0, gt=0, le=5000)
    deadline: Optional[date] = None
    color: str = Field(default="#6366F1", max_length=20)


class GoalUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    category: Optional[CategoryType] = None
    target_hours: Optional[float] = Field(default=None, gt=0, le=5000)
    completed_hours: Optional[float] = Field(default=None, ge=0, le=5000)
    deadline: Optional[date] = None
    status: Optional[GoalStatusType] = None
    color: Optional[str] = Field(default=None, max_length=20)


class GoalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    title: str
    description: str
    category: str
    target_hours: float
    completed_hours: float
    progress_percent: float = 0.0
    deadline: Optional[date] = None
    status: str
    color: str
    tasks_total: int = 0
    tasks_completed: int = 0
    created_at: datetime
    updated_at: datetime


class TaskCreate(BaseModel):
    goal_id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(default="", max_length=2000)
    priority: PriorityType = "medium"
    status: TaskStatusType = "todo"
    estimated_minutes: int = Field(default=30, ge=0, le=10080)
    due_date: Optional[date] = None


class TaskUpdate(BaseModel):
    goal_id: Optional[str] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    priority: Optional[PriorityType] = None
    status: Optional[TaskStatusType] = None
    estimated_minutes: Optional[int] = Field(default=None, ge=0, le=10080)
    actual_minutes: Optional[int] = Field(default=None, ge=0, le=100800)
    due_date: Optional[date] = None


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    goal_id: Optional[str] = None
    goal_title: Optional[str] = None
    title: str
    description: str
    priority: str
    status: str
    estimated_minutes: int
    actual_minutes: int
    due_date: Optional[date] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Activity Rules & Tracking Ingestion
# ---------------------------------------------------------------------------
class ActivityRuleCreate(BaseModel):
    match_type: Literal["app", "domain"]
    pattern: str = Field(..., min_length=1, max_length=255)
    category: CategoryType
    priority: int = Field(default=100, ge=1, le=1000)


class ActivityRuleUpdate(BaseModel):
    pattern: Optional[str] = Field(default=None, min_length=1, max_length=255)
    category: Optional[CategoryType] = None
    priority: Optional[int] = Field(default=None, ge=1, le=1000)


class ActivityRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    match_type: str
    pattern: str
    category: str
    priority: int
    is_default: bool
    created_at: datetime


class ActivityEventIngest(BaseModel):
    client_event_id: Optional[str] = Field(default=None, max_length=128)
    source: ActivitySourceType
    app_name: str = Field(default="", max_length=200)
    domain: Optional[str] = Field(default=None, max_length=512)
    is_idle: bool = False
    start_time: datetime
    end_time: datetime
    goal_id: Optional[str] = None
    task_id: Optional[str] = None
    category: Optional[CategoryType] = None

    @field_validator("end_time")
    @classmethod
    def validate_times(cls, v: datetime, info) -> datetime:
        start = info.data.get("start_time")
        if start and v < start:
            raise ValueError("end_time must be >= start_time")
        return v


class ActivityBatchIngestRequest(BaseModel):
    events: List[ActivityEventIngest] = Field(..., min_length=1, max_length=500)
    os_info: Optional[str] = Field(default=None, max_length=120)
    app_version: Optional[str] = Field(default=None, max_length=40)


class ActivityBatchIngestResponse(BaseModel):
    accepted: int
    duplicates_skipped: int
    ignored_due_to_settings: int
    tracking_status: str


class ActivityLogUpdate(BaseModel):
    category: Optional[CategoryType] = None
    goal_id: Optional[str] = None
    task_id: Optional[str] = None


class ActivityLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source: str
    app_name: str
    domain: Optional[str] = None
    category: str
    is_idle: bool
    goal_id: Optional[str] = None
    task_id: Optional[str] = None
    start_time: datetime
    end_time: datetime
    duration_seconds: int


class ActivityListResponse(BaseModel):
    items: List[ActivityLogResponse]
    total: int
    limit: int
    offset: int


class TrackingHeartbeatRequest(BaseModel):
    current_app: Optional[str] = Field(default=None, max_length=200)
    current_domain: Optional[str] = Field(default=None, max_length=255)
    is_idle: bool = False
    os_info: Optional[str] = Field(default=None, max_length=120)
    app_version: Optional[str] = Field(default=None, max_length=40)


class TrackingHeartbeatResponse(BaseModel):
    tracking_status: str
    consent_given: bool
    desktop_tracking_enabled: bool
    browser_tracking_enabled: bool
    idle_threshold_seconds: int
    poll_interval_seconds: int
    server_time: datetime


# ---------------------------------------------------------------------------
# Focus Sessions
# ---------------------------------------------------------------------------
class FocusSessionStartRequest(BaseModel):
    mode: Literal["pomodoro", "custom"] = "pomodoro"
    planned_duration_minutes: int = Field(default=25, ge=1, le=480)
    break_duration_minutes: int = Field(default=5, ge=0, le=120)
    goal_id: Optional[str] = None
    task_id: Optional[str] = None
    notes: str = Field(default="", max_length=1000)


class FocusSessionStopRequest(BaseModel):
    status: Literal["completed", "cancelled"] = "completed"
    notes: Optional[str] = Field(default=None, max_length=1000)


class FocusSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    goal_id: Optional[str] = None
    goal_title: Optional[str] = None
    task_id: Optional[str] = None
    task_title: Optional[str] = None
    mode: str
    planned_duration_minutes: int
    break_duration_minutes: int
    status: str
    started_at: datetime
    paused_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    total_paused_seconds: int
    elapsed_seconds: int
    remaining_seconds: int = 0
    notes: str


# ---------------------------------------------------------------------------
# Analytics & Dashboard
# ---------------------------------------------------------------------------
class CategoryBreakdownItem(BaseModel):
    category: str
    seconds: int
    percentage: float


class UsageRankItem(BaseModel):
    name: str
    category: str
    seconds: int
    sessions: int


class TrendPoint(BaseModel):
    date: str
    productive_seconds: int
    distracting_seconds: int
    neutral_seconds: int
    communication_seconds: int
    idle_seconds: int
    total_active_seconds: int
    focus_seconds: int
    productivity_score: float


class FocusStatsSummary(BaseModel):
    total_sessions: int
    completed_sessions: int
    total_focus_seconds: int
    average_session_seconds: int
    longest_session_seconds: int


class DashboardSummaryResponse(BaseModel):
    date: str
    timezone: str
    daily_focus_target_minutes: int
    tracking_status: str
    consent_given: bool
    connected_devices_count: int
    total_active_seconds: int
    productive_seconds: int
    distracting_seconds: int
    idle_seconds: int
    productivity_score: float
    completed_goals_count: int
    active_goals_count: int
    recent_activities: List[ActivityLogResponse]
    weekly_trend: List[TrendPoint]
    goals: List[GoalResponse]
    focus_stats: FocusStatsSummary
    latest_ai_summary: Optional[str] = None


class AnalyticsReportResponse(BaseModel):
    period: Literal["daily", "weekly", "monthly"]
    start_date: str
    end_date: str
    timezone: str
    total_active_seconds: int
    productive_seconds: int
    distracting_seconds: int
    idle_seconds: int
    productivity_score: float
    category_breakdown: List[CategoryBreakdownItem]
    trends: List[TrendPoint]
    top_apps: List[UsageRankItem]
    top_websites: List[UsageRankItem]
    hourly_distraction: List[Dict[str, Any]]
    focus_stats: FocusStatsSummary
    goal_progress: List[GoalResponse]


# ---------------------------------------------------------------------------
# AI Features (Structured Pydantic Outputs)
# ---------------------------------------------------------------------------
class ProductivityCoachPayload(BaseModel):
    summary: str
    productivity_score_assessment: str
    recommendations: List[str]
    areas_for_improvement: List[str]
    goal_suggestions: List[str]
    next_steps: List[str]


class DistractionWindow(BaseModel):
    time_window: str
    distracting_minutes: int
    primary_sources: List[str]


class DistractionAnalyzerPayload(BaseModel):
    summary: str
    top_distractions: List[Dict[str, Any]]
    high_distraction_periods: List[DistractionWindow]
    context_switches_count: int
    long_idle_periods_count: int
    focus_interruptions_count: int
    practical_recommendations: List[str]


class GoalMilestonePlan(BaseModel):
    week: int
    title: str
    focus_hours: float
    tasks: List[str]


class GoalPlannerRequest(BaseModel):
    prompt: str = Field(..., min_length=5, max_length=500)
    timeframe_days: int = Field(default=30, ge=3, le=365)
    daily_available_minutes: int = Field(default=60, ge=15, le=480)
    category: CategoryType = "learning"


class GoalPlannerPayload(BaseModel):
    goal_title: str
    goal_description: str
    category: CategoryType
    recommended_target_hours: float
    daily_minutes_allocation: int
    timeframe_days: int
    weekly_milestones: List[GoalMilestonePlan]
    schedule_advice: str


class GoalPlanApproveRequest(BaseModel):
    goal_title: str = Field(..., min_length=1, max_length=200)
    goal_description: str = Field(default="", max_length=2000)
    category: CategoryType = "learning"
    target_hours: float = Field(..., gt=0, le=5000)
    deadline: Optional[date] = None
    tasks: List[Dict[str, Any]] = Field(default_factory=list)


class AIInsightResponse(BaseModel):
    id: str
    insight_type: str
    provider: str
    model: str
    used_fallback: bool
    cached: bool = False
    summary: str
    payload: Dict[str, Any]
    created_at: datetime
    remaining_daily_requests: int
