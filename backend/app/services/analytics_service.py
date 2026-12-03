"""Timezone-consistent, non-overlapping productivity analytics engine."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.entities import (
    AIInsight,
    ActivityLog,
    DailySummary,
    FocusSession,
    Goal,
    Profile,
    TrackingDevice,
    UserTrackingSettings,
)
from app.schemas.schemas import (
    ActivityLogResponse,
    AnalyticsReportResponse,
    CategoryBreakdownItem,
    DashboardSummaryResponse,
    FocusStatsSummary,
    TrendPoint,
    UsageRankItem,
)
from app.services.goal_service import list_user_goals_serialized
from app.utils.intervals import (
    ActivitySlice,
    ensure_utc,
    get_zoneinfo,
    local_date_range_to_utc,
    resolve_non_overlapping_slices,
)
from app.utils.sanitization import PRODUCTIVE_BUCKETS


def _logs_to_slices(logs: List[ActivityLog]) -> List[ActivitySlice]:
    return [
        ActivitySlice(
            start=ensure_utc(log.start_time),
            end=ensure_utc(log.end_time),
            source=log.source,
            app_name=log.app_name,
            domain=log.domain,
            category=log.category,
            is_idle=log.is_idle,
        )
        for log in logs
        if log.end_time > log.start_time
    ]


def _split_slice_by_local_day(
    s: ActivitySlice, tz_name: str
) -> List[Tuple[date, ActivitySlice]]:
    """Split a single UTC slice at local midnight boundaries so daily totals are exact."""
    tz = get_zoneinfo(tz_name)
    cur = s.start
    end = s.end
    results: List[Tuple[date, ActivitySlice]] = []

    while cur < end:
        local_cur = cur.astimezone(tz)
        local_day = local_cur.date()
        next_local_midnight = datetime(
            local_day.year, local_day.month, local_day.day, tzinfo=tz
        ) + timedelta(days=1)
        next_utc_boundary = next_local_midnight.astimezone(timezone.utc)
        seg_end = min(end, next_utc_boundary)
        if seg_end > cur:
            results.append(
                (
                    local_day,
                    ActivitySlice(
                        start=cur,
                        end=seg_end,
                        source=s.source,
                        app_name=s.app_name,
                        domain=s.domain,
                        category=s.category,
                        is_idle=s.is_idle,
                    ),
                )
            )
        cur = seg_end

    return results


def _compute_focus_stats(sessions: List[FocusSession]) -> FocusStatsSummary:
    completed = [s for s in sessions if s.status == "completed" and (s.elapsed_seconds or 0) > 0]
    durations = [int(s.elapsed_seconds or 0) for s in completed]
    total_sec = sum(durations)
    avg_sec = int(round(total_sec / len(durations))) if durations else 0
    longest = max(durations) if durations else 0
    return FocusStatsSummary(
        total_sessions=len(sessions),
        completed_sessions=len(completed),
        total_focus_seconds=total_sec,
        average_session_seconds=avg_sec,
        longest_session_seconds=longest,
    )


def _score_from_buckets(productive_sec: int, distracting_sec: int, total_active_sec: int) -> float:
    if total_active_sec <= 0:
        return 0.0
    productive_ratio = productive_sec / total_active_sec
    distraction_penalty = (distracting_sec / total_active_sec) * 0.35
    raw = max(0.0, min(1.0, productive_ratio - distraction_penalty + 0.15 * (1 - distracting_sec / total_active_sec)))
    # Blend weighted productivity ratio cleanly into 0..100
    score = (0.75 * productive_ratio + 0.25 * max(0.0, 1.0 - (distracting_sec / total_active_sec))) * 100.0
    return round(max(0.0, min(100.0, score if total_active_sec else raw * 100.0)), 1)


def _upsert_daily_summary(
    db: Session,
    user_id: str,
    summary_date: date,
    tz_name: str,
    buckets: Dict[str, int],
    focus_count: int,
    focus_sec: int,
) -> None:
    total_active = sum(
        buckets[k]
        for k in ("productive", "development", "learning", "communication", "neutral", "distracting")
    )
    prod_total = buckets["productive"] + buckets["development"] + buckets["learning"]
    score = _score_from_buckets(prod_total, buckets["distracting"], total_active)

    existing = (
        db.query(DailySummary)
        .filter(DailySummary.user_id == user_id, DailySummary.summary_date == summary_date)
        .first()
    )
    if existing is None:
        existing = DailySummary(
            user_id=user_id,
            summary_date=summary_date,
            timezone=tz_name,
        )
        db.add(existing)

    existing.timezone = tz_name
    existing.total_active_seconds = total_active
    existing.productive_seconds = prod_total
    existing.distracting_seconds = buckets["distracting"]
    existing.neutral_seconds = buckets["neutral"]
    existing.communication_seconds = buckets["communication"]
    existing.learning_seconds = buckets["learning"]
    existing.development_seconds = buckets["development"]
    existing.idle_seconds = buckets["idle"]
    existing.focus_sessions_count = focus_count
    existing.focus_seconds = focus_sec
    existing.productivity_score = score


def build_analytics_report(
    db: Session,
    user_id: str,
    period: Literal["daily", "weekly", "monthly"] = "weekly",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    tz_name: Optional[str] = None,
    persist_summaries: bool = True,
) -> AnalyticsReportResponse:
    profile = db.get(Profile, user_id)
    tz_str = tz_name or (profile.timezone if profile else "UTC") or "UTC"
    tz = get_zoneinfo(tz_str)
    today_local = datetime.now(tz).date()

    if end_date is None:
        end_date = today_local
    if start_date is None:
        if period == "daily":
            start_date = end_date
        elif period == "weekly":
            start_date = end_date - timedelta(days=6)
        else:
            start_date = end_date - timedelta(days=29)

    if start_date > end_date:
        start_date, end_date = end_date, start_date

    range_start_utc, range_end_utc = local_date_range_to_utc(start_date, end_date, tz_str)

    logs = (
        db.query(ActivityLog)
        .filter(
            ActivityLog.user_id == user_id,
            ActivityLog.end_time > range_start_utc,
            ActivityLog.start_time < range_end_utc,
        )
        .order_by(ActivityLog.start_time.asc())
        .all()
    )

    resolved_slices = resolve_non_overlapping_slices(
        _logs_to_slices(logs), clip_start=range_start_utc, clip_end=range_end_utc
    )

    focus_sessions = (
        db.query(FocusSession)
        .filter(
            FocusSession.user_id == user_id,
            FocusSession.started_at >= range_start_utc,
            FocusSession.started_at < range_end_utc,
        )
        .order_by(FocusSession.started_at.desc())
        .all()
    )

    # Aggregate buckets overall and per local day
    day_buckets: Dict[date, Dict[str, int]] = {}
    cursor = start_date
    while cursor <= end_date:
        day_buckets[cursor] = {
            "productive": 0,
            "development": 0,
            "learning": 0,
            "communication": 0,
            "neutral": 0,
            "distracting": 0,
            "idle": 0,
        }
        cursor += timedelta(days=1)

    overall_cat: Dict[str, int] = {
        "productive": 0,
        "development": 0,
        "learning": 0,
        "communication": 0,
        "neutral": 0,
        "distracting": 0,
    }
    total_idle = 0

    app_stats: Dict[str, Dict[str, Any]] = {}
    web_stats: Dict[str, Dict[str, Any]] = {}
    hourly_distraction_sec: Dict[int, int] = defaultdict(int)
    hourly_active_sec: Dict[int, int] = defaultdict(int)

    for sl in resolved_slices:
        dur = sl.duration_seconds
        if dur <= 0:
            continue

        # Local day attribution
        for local_day, day_piece in _split_slice_by_local_day(sl, tz_str):
            piece_dur = day_piece.duration_seconds
            if local_day not in day_buckets:
                continue
            if day_piece.is_idle:
                day_buckets[local_day]["idle"] += piece_dur
            else:
                cat = day_piece.category if day_piece.category in overall_cat else "neutral"
                day_buckets[local_day][cat] += piece_dur

        if sl.is_idle:
            total_idle += dur
            continue

        cat = sl.category if sl.category in overall_cat else "neutral"
        overall_cat[cat] += dur

        # Hourly breakdown in user's timezone
        local_hour = sl.start.astimezone(tz).hour
        hourly_active_sec[local_hour] += dur
        if cat == "distracting":
            hourly_distraction_sec[local_hour] += dur

        # App & Website rankings
        if sl.source == "chrome_extension" and sl.domain:
            entry = web_stats.setdefault(
                sl.domain, {"name": sl.domain, "category": cat, "seconds": 0, "sessions": 0}
            )
            entry["seconds"] += dur
            entry["sessions"] += 1
            entry["category"] = cat
        else:
            app_key = sl.app_name or "Unknown"
            entry = app_stats.setdefault(
                app_key, {"name": app_key, "category": cat, "seconds": 0, "sessions": 0}
            )
            entry["seconds"] += dur
            entry["sessions"] += 1
            entry["category"] = cat
            if sl.domain:
                w_entry = web_stats.setdefault(
                    sl.domain, {"name": sl.domain, "category": cat, "seconds": 0, "sessions": 0}
                )
                w_entry["seconds"] += dur
                w_entry["sessions"] += 1
                w_entry["category"] = cat

    # Focus seconds per day
    day_focus_sec: Dict[date, int] = defaultdict(int)
    day_focus_cnt: Dict[date, int] = defaultdict(int)
    for fs in focus_sessions:
        if fs.status == "completed":
            ld = ensure_utc(fs.started_at).astimezone(tz).date()
            day_focus_sec[ld] += int(fs.elapsed_seconds or 0)
            day_focus_cnt[ld] += 1

    trends: List[TrendPoint] = []
    for d in sorted(day_buckets.keys()):
        b = day_buckets[d]
        prod_d = b["productive"] + b["development"] + b["learning"]
        active_d = prod_d + b["communication"] + b["neutral"] + b["distracting"]
        score_d = _score_from_buckets(prod_d, b["distracting"], active_d)
        trends.append(
            TrendPoint(
                date=d.isoformat(),
                productive_seconds=prod_d,
                distracting_seconds=b["distracting"],
                neutral_seconds=b["neutral"],
                communication_seconds=b["communication"],
                idle_seconds=b["idle"],
                total_active_seconds=active_d,
                focus_seconds=day_focus_sec[d],
                productivity_score=score_d,
            )
        )
        if persist_summaries and (active_d > 0 or b["idle"] > 0 or day_focus_cnt[d] > 0):
            _upsert_daily_summary(
                db, user_id, d, tz_str, b, day_focus_cnt[d], day_focus_sec[d]
            )

    if persist_summaries:
        db.commit()

    total_active = sum(overall_cat.values())
    productive_total = sum(overall_cat[k] for k in PRODUCTIVE_BUCKETS)
    distracting_total = overall_cat["distracting"]
    overall_score = _score_from_buckets(productive_total, distracting_total, total_active)

    breakdown = [
        CategoryBreakdownItem(
            category=cat,
            seconds=sec,
            percentage=round((sec / total_active) * 100.0, 1) if total_active > 0 else 0.0,
        )
        for cat, sec in sorted(overall_cat.items(), key=lambda x: x[1], reverse=True)
        if sec > 0
    ]

    top_apps = [
        UsageRankItem(**v)
        for v in sorted(app_stats.values(), key=lambda x: x["seconds"], reverse=True)[:12]
    ]
    top_websites = [
        UsageRankItem(**v)
        for v in sorted(web_stats.values(), key=lambda x: x["seconds"], reverse=True)[:12]
    ]

    hourly_distraction = [
        {
            "hour": h,
            "label": f"{h:02d}:00",
            "distracting_minutes": round(hourly_distraction_sec[h] / 60.0, 1),
            "active_minutes": round(hourly_active_sec[h] / 60.0, 1),
        }
        for h in range(24)
    ]

    focus_stats = _compute_focus_stats(focus_sessions)
    goals = list_user_goals_serialized(db, user_id)

    return AnalyticsReportResponse(
        period=period,
        start_date=start_date.isoformat(),
        end_date=end_date.isoformat(),
        timezone=tz_str,
        total_active_seconds=total_active,
        productive_seconds=productive_total,
        distracting_seconds=distracting_total,
        idle_seconds=total_idle,
        productivity_score=overall_score,
        category_breakdown=breakdown,
        trends=trends,
        top_apps=top_apps,
        top_websites=top_websites,
        hourly_distraction=hourly_distraction,
        focus_stats=focus_stats,
        goal_progress=goals,
    )


def build_dashboard_summary(
    db: Session, user_id: str, tz_name: Optional[str] = None
) -> DashboardSummaryResponse:
    profile = db.get(Profile, user_id)
    tz_str = tz_name or (profile.timezone if profile else "UTC") or "UTC"
    tz = get_zoneinfo(tz_str)
    today_local = datetime.now(tz).date()

    weekly_report = build_analytics_report(
        db=db,
        user_id=user_id,
        period="weekly",
        start_date=today_local - timedelta(days=6),
        end_date=today_local,
        tz_name=tz_str,
        persist_summaries=True,
    )

    today_point = (
        weekly_report.trends[-1]
        if weekly_report.trends
        else TrendPoint(
            date=today_local.isoformat(),
            productive_seconds=0,
            distracting_seconds=0,
            neutral_seconds=0,
            communication_seconds=0,
            idle_seconds=0,
            total_active_seconds=0,
            focus_seconds=0,
            productivity_score=0.0,
        )
    )

    settings_row = (
        db.query(UserTrackingSettings)
        .filter(UserTrackingSettings.user_id == user_id)
        .first()
    )
    devices_count = (
        db.query(TrackingDevice)
        .filter(TrackingDevice.user_id == user_id, TrackingDevice.status == "active")
        .count()
    )

    recent_logs = (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == user_id)
        .order_by(ActivityLog.start_time.desc())
        .limit(15)
        .all()
    )

    all_focus = (
        db.query(FocusSession)
        .filter(FocusSession.user_id == user_id)
        .order_by(FocusSession.started_at.desc())
        .limit(100)
        .all()
    )
    focus_stats = _compute_focus_stats(all_focus)

    goals = weekly_report.goal_progress
    completed_goals_count = sum(1 for g in goals if g.status == "completed")
    active_goals_count = sum(1 for g in goals if g.status == "active")

    latest_insight = (
        db.query(AIInsight)
        .filter(AIInsight.user_id == user_id)
        .order_by(AIInsight.created_at.desc())
        .first()
    )

    return DashboardSummaryResponse(
        date=today_local.isoformat(),
        timezone=tz_str,
        daily_focus_target_minutes=profile.daily_focus_target_minutes if profile else 240,
        tracking_status=settings_row.tracking_status if settings_row else "paused",
        consent_given=settings_row.consent_given if settings_row else False,
        connected_devices_count=devices_count,
        total_active_seconds=today_point.total_active_seconds,
        productive_seconds=today_point.productive_seconds,
        distracting_seconds=today_point.distracting_seconds,
        idle_seconds=today_point.idle_seconds,
        productivity_score=today_point.productivity_score,
        completed_goals_count=completed_goals_count,
        active_goals_count=active_goals_count,
        recent_activities=[ActivityLogResponse.model_validate(item) for item in recent_logs],
        weekly_trend=weekly_report.trends,
        goals=goals,
        focus_stats=focus_stats,
        latest_ai_summary=latest_insight.summary if latest_insight else None,
    )
