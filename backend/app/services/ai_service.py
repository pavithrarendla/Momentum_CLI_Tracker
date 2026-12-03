"""AI Productivity Services: Coach, Smart Distraction Analyzer, and Intelligent Goal Planner.

Design guarantees:
- Configurable LLM provider via backend env vars (`AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`).
- Structured outputs strictly validated via Pydantic v2 models.
- Timeouts, graceful error handling, and deterministic data-driven rule-based fallback.
- Privacy-safe prompts: sends only aggregated productivity summaries, domains, and goals (no private content).
- Caching by prompt hash + daily per-user usage quotas persisted in `ai_insights`.
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple, Type, TypeVar

import httpx
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.models.entities import AIInsight, ActivityLog, FocusSession, Goal, Profile
from app.schemas.schemas import (
    AIInsightResponse,
    DistractionAnalyzerPayload,
    DistractionWindow,
    GoalMilestonePlan,
    GoalPlannerPayload,
    GoalPlannerRequest,
    ProductivityCoachPayload,
)
from app.services.analytics_service import build_analytics_report
from app.utils.intervals import ensure_utc, get_zoneinfo

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


def _fmt_hours_minutes(seconds: int) -> str:
    mins = max(0, int(round(seconds / 60)))
    h, m = divmod(mins, 60)
    if h and m:
        return f"{h}h {m}m"
    if h:
        return f"{h}h"
    return f"{m}m"


def _remaining_quota(db: Session, user_id: str, settings: Settings) -> int:
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    used = (
        db.query(AIInsight)
        .filter(
            AIInsight.user_id == user_id,
            AIInsight.created_at >= since,
        )
        .count()
    )
    return max(0, settings.ai_daily_request_limit - used)


def _find_cached_insight(
    db: Session, user_id: str, insight_type: str, prompt_hash: str
) -> Optional[AIInsight]:
    now = datetime.now(timezone.utc)
    row = (
        db.query(AIInsight)
        .filter(
            AIInsight.user_id == user_id,
            AIInsight.insight_type == insight_type,
            AIInsight.prompt_hash == prompt_hash,
        )
        .order_by(AIInsight.created_at.desc())
        .first()
    )
    if row and row.expires_at and ensure_utc(row.expires_at) > now:
        return row
    return None


def _extract_json_block(text: str) -> Dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


def _call_configured_llm(
    system_prompt: str,
    user_payload: Dict[str, Any],
    schema_cls: Type[T],
    settings: Settings,
) -> Optional[Tuple[T, str, str]]:
    """Invoke configured external LLM provider and validate output against Pydantic schema.

    Returns (validated_model, provider_name, model_name) or None on unavailability/failure.
    """
    provider = settings.ai_provider
    if provider == "rule_based" or not settings.ai_api_key:
        return None

    schema_json = json.dumps(schema_cls.model_json_schema())
    full_user_msg = (
        "Analyze the following privacy-safe productivity telemetry and return ONLY valid JSON "
        f"strictly matching this JSON schema:\n{schema_json}\n\n"
        f"User Data:\n{json.dumps(user_payload, default=str)}"
    )

    try:
        if provider in ("openai", "openai_compatible"):
            base_url = (
                settings.ai_base_url.rstrip("/")
                if settings.ai_base_url
                else "https://api.openai.com/v1"
            )
            url = f"{base_url}/chat/completions"
            resp = httpx.post(
                url,
                headers={
                    "Authorization": f"Bearer {settings.ai_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.ai_model,
                    "temperature": 0.3,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": full_user_msg},
                    ],
                },
                timeout=float(settings.ai_timeout_seconds),
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
            parsed = schema_cls.model_validate(_extract_json_block(content))
            return parsed, provider, settings.ai_model

        if provider == "gemini":
            model_name = settings.ai_model or "gemini-2.0-flash"
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model_name}:generateContent?key={settings.ai_api_key}"
            )
            resp = httpx.post(
                url,
                headers={"Content-Type": "application/json"},
                json={
                    "contents": [
                        {
                            "role": "user",
                            "parts": [{"text": f"{system_prompt}\n\n{full_user_msg}"}],
                        }
                    ],
                    "generationConfig": {
                        "temperature": 0.3,
                        "responseMimeType": "application/json",
                    },
                },
                timeout=float(settings.ai_timeout_seconds),
            )
            resp.raise_for_status()
            candidates = resp.json().get("candidates") or []
            text = candidates[0]["content"]["parts"][0]["text"]
            parsed = schema_cls.model_validate(_extract_json_block(text))
            return parsed, "gemini", model_name

    except Exception as exc:
        logger.warning("AI provider '%s' failed, falling back to rule-based engine: %s", provider, exc)
        return None

    return None


def _persist_insight(
    db: Session,
    user_id: str,
    insight_type: str,
    provider: str,
    model: str,
    prompt_hash: str,
    summary: str,
    payload: Dict[str, Any],
    used_fallback: bool,
    settings: Settings,
) -> AIInsightResponse:
    now = datetime.now(timezone.utc)
    row = AIInsight(
        user_id=user_id,
        insight_type=insight_type,
        provider=provider,
        model=model,
        prompt_hash=prompt_hash,
        summary=summary,
        payload_json=payload,
        used_fallback=used_fallback,
        created_at=now,
        expires_at=now + timedelta(minutes=settings.ai_cache_ttl_minutes),
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    return AIInsightResponse(
        id=row.id,
        insight_type=row.insight_type,
        provider=row.provider,
        model=row.model,
        used_fallback=row.used_fallback,
        cached=False,
        summary=row.summary,
        payload=row.payload_json,
        created_at=ensure_utc(row.created_at),
        remaining_daily_requests=_remaining_quota(db, user_id, settings),
    )


# ---------------------------------------------------------------------------
# AI FEATURE 1: Personal Productivity Coach
# ---------------------------------------------------------------------------
def _rule_based_productivity_coach(telemetry: Dict[str, Any]) -> ProductivityCoachPayload:
    active_sec = telemetry["today_active_seconds"]
    prod_sec = telemetry["today_productive_seconds"]
    dist_sec = telemetry["today_distracting_seconds"]
    idle_sec = telemetry["today_idle_seconds"]
    target_min = telemetry["daily_focus_target_minutes"]
    score = telemetry["weekly_productivity_score"]
    goals = telemetry["active_goals"]
    focus_stats = telemetry["focus_stats"]
    top_distractions = telemetry["top_distracting_sources"]

    if active_sec == 0 and focus_stats["total_sessions"] == 0:
        summary = (
            "No activity or focus sessions have been recorded yet today. "
            f"Your daily focus target is {target_min} minutes — start a 25-minute Pomodoro session "
            "or enable the Windows tracker / Chrome extension to begin generating personalized insights."
        )
        assessment = "Baseline ready — awaiting tracked sessions."
        recs = [
            "Start with one 25-minute focus session linked to your highest-priority goal.",
            "Connect the Windows Activity Agent and Chrome Extension in Activity Tracking for automatic time insights.",
            "Review your Activity Rules so work tools and learning sites are classified accurately.",
        ]
        improvements = [
            "Establish a consistent morning focus block within your configured working hours.",
        ]
        goal_suggs = (
            [f"Begin tracking progress on '{goals[0]['title']}' ({goals[0]['remaining_hours']}h remaining)."]
            if goals
            else ["Create your first measurable goal with target hours and a realistic deadline."]
        )
        next_steps = [
            "Launch a 25-minute Focus Timer session.",
            "Enable tracking consent in Settings once ready.",
        ]
        return ProductivityCoachPayload(
            summary=summary,
            productivity_score_assessment=assessment,
            recommendations=recs,
            areas_for_improvement=improvements,
            goal_suggestions=goal_suggs,
            next_steps=next_steps,
        )

    prod_min = round(prod_sec / 60)
    dist_min = round(dist_sec / 60)
    gap_min = max(0, target_min - prod_min)

    summary = (
        f"Today you logged {_fmt_hours_minutes(active_sec)} of active time, including "
        f"{_fmt_hours_minutes(prod_sec)} of productive work and {_fmt_hours_minutes(dist_sec)} of distracting activity. "
    )
    if gap_min > 0:
        summary += (
            f"You are {gap_min} minutes away from your {target_min}-minute daily focus target. "
            f"Consider scheduling a {min(45, max(25, gap_min))}-minute focused block next."
        )
    else:
        summary += f"You have already met your {target_min}-minute daily focus target — strong consistency!"

    if score >= 75:
        assessment = f"Strong momentum ({score}/100 weekly score). Your productive-to-distraction balance is healthy."
    elif score >= 50:
        assessment = f"Steady progress ({score}/100 weekly score). Trimming recurring interruptions can boost deep work."
    else:
        assessment = f"Room to refocus ({score}/100 weekly score). Reclaiming short distraction windows will lift output."

    recs: List[str] = []
    if gap_min > 0:
        recs.append(
            f"Schedule a {min(50, max(25, gap_min))}-minute Pomodoro block to close the remaining {gap_min}m toward your daily target."
        )
    if dist_min >= 20 and top_distractions:
        top_name = top_distractions[0]["name"]
        recs.append(
            f"'{top_name}' accounted for {round(top_distractions[0]['seconds'] / 60)}m of distracting time this week. "
            "Try closing that tab during active Focus Timer intervals."
        )
    if focus_stats["completed_sessions"] == 0:
        recs.append(
            "You haven't completed a manual Focus Timer session this week. Structured 25–45m sessions linked to goals improve retention."
        )
    else:
        avg_m = max(1, round(focus_stats["average_session_seconds"] / 60))
        recs.append(
            f"Your average focus session lasts {avg_m} minutes across {focus_stats['completed_sessions']} completed sessions — keep protecting uninterrupted blocks."
        )
    if idle_sec > 3600:
        recs.append(
            f"You recorded {_fmt_hours_minutes(idle_sec)} of idle time today. Intentional 5-minute breaks keep energy steady without unplanned drift."
        )

    improvements: List[str] = []
    if dist_sec > prod_sec * 0.25:
        improvements.append("Reduce distracting time below 20% of active hours by batching social checks into scheduled breaks.")
    if telemetry["weekly_active_days"] < 5:
        improvements.append("Build daily continuity — aim for at least one focused session on 5+ days each week.")
    if not improvements:
        improvements.append("Maintain your current rhythm and periodically audit Activity Rules as your workflow evolves.")

    goal_suggs: List[str] = []
    for g in goals[:3]:
        rem = g["remaining_hours"]
        if g.get("days_until_deadline") is not None and g["days_until_deadline"] > 0:
            daily_needed = round((rem / g["days_until_deadline"]) * 60)
            goal_suggs.append(
                f"'{g['title']}' has {rem}h remaining with {g['days_until_deadline']} days left — allocate ~{max(15, daily_needed)}m/day."
            )
        else:
            goal_suggs.append(
                f"'{g['title']}' is {g['progress_percent']}% complete ({g['completed_hours']}/{g['target_hours']}h). Link your next focus session to push it forward."
            )
    if not goal_suggs:
        goal_suggs.append("Create 1–2 active goals with weekly hour targets so Momentum can track progress against your schedule.")

    next_steps = [
        f"Start a {min(45, max(25, gap_min or 25))}-minute focus session"
        + (f" linked to '{goals[0]['title']}'." if goals else "."),
        "Review today's Activity Timeline and tag any misclassified apps or websites.",
        "Plan tomorrow's top 3 tasks before wrapping up your workday.",
    ]

    return ProductivityCoachPayload(
        summary=summary,
        productivity_score_assessment=assessment,
        recommendations=recs[:4],
        areas_for_improvement=improvements[:3],
        goal_suggestions=goal_suggs[:3],
        next_steps=next_steps,
    )


def generate_productivity_coach(
    db: Session, user_id: str, force_refresh: bool = False, tz_name: Optional[str] = None
) -> AIInsightResponse:
    settings = get_settings()
    profile = db.get(Profile, user_id)
    tz_str = tz_name or (profile.timezone if profile else "UTC") or "UTC"

    report = build_analytics_report(db, user_id, period="weekly", tz_name=tz_str, persist_summaries=False)
    today_point = report.trends[-1] if report.trends else None
    active_days = sum(1 for t in report.trends if t.total_active_seconds > 0)

    today_date = date.today()
    active_goals = []
    for g in report.goal_progress:
        if g.status == "active":
            days_left = (g.deadline - today_date).days if g.deadline else None
            active_goals.append(
                {
                    "title": g.title,
                    "category": g.category,
                    "target_hours": g.target_hours,
                    "completed_hours": g.completed_hours,
                    "remaining_hours": round(max(0.0, g.target_hours - g.completed_hours), 1),
                    "progress_percent": g.progress_percent,
                    "days_until_deadline": days_left,
                }
            )

    top_distracting = [
        {"name": x.name, "seconds": x.seconds}
        for x in (report.top_apps + report.top_websites)
        if x.category == "distracting"
    ]
    top_distracting.sort(key=lambda x: x["seconds"], reverse=True)

    telemetry = {
        "today_active_seconds": today_point.total_active_seconds if today_point else 0,
        "today_productive_seconds": today_point.productive_seconds if today_point else 0,
        "today_distracting_seconds": today_point.distracting_seconds if today_point else 0,
        "today_idle_seconds": today_point.idle_seconds if today_point else 0,
        "weekly_total_active_seconds": report.total_active_seconds,
        "weekly_productive_seconds": report.productive_seconds,
        "weekly_distracting_seconds": report.distracting_seconds,
        "weekly_productivity_score": report.productivity_score,
        "weekly_active_days": active_days,
        "daily_focus_target_minutes": profile.daily_focus_target_minutes if profile else 240,
        "work_hours": f"{profile.work_start_time}-{profile.work_end_time}" if profile else "09:00-17:30",
        "focus_stats": report.focus_stats.model_dump(),
        "active_goals": active_goals[:5],
        "top_distracting_sources": top_distracting[:5],
        "top_productive_sources": [
            {"name": x.name, "seconds": x.seconds}
            for x in (report.top_apps + report.top_websites)
            if x.category in ("productive", "development", "learning")
        ][:5],
    }

    prompt_hash = hashlib.sha256(
        json.dumps({"type": "productivity_coach", "data": telemetry}, sort_keys=True).encode("utf-8")
    ).hexdigest()

    if not force_refresh:
        cached = _find_cached_insight(db, user_id, "productivity_coach", prompt_hash)
        if cached:
            return AIInsightResponse(
                id=cached.id,
                insight_type=cached.insight_type,
                provider=cached.provider,
                model=cached.model,
                used_fallback=cached.used_fallback,
                cached=True,
                summary=cached.summary,
                payload=cached.payload_json,
                created_at=ensure_utc(cached.created_at),
                remaining_daily_requests=_remaining_quota(db, user_id, settings),
            )

    if _remaining_quota(db, user_id, settings) <= 0:
        fallback = _rule_based_productivity_coach(telemetry)
        return AIInsightResponse(
            id="quota-fallback",
            insight_type="productivity_coach",
            provider="rule_based",
            model="deterministic-v1",
            used_fallback=True,
            cached=False,
            summary=fallback.summary,
            payload=fallback.model_dump(),
            created_at=datetime.now(timezone.utc),
            remaining_daily_requests=0,
        )

    system_prompt = (
        "You are Momentum's Personal Productivity Coach. Provide constructive, evidence-based, "
        "encouraging coaching strictly grounded in the provided telemetry. Never invent statistics, "
        "never make psychological diagnoses, and keep recommendations concrete and actionable."
    )
    llm_result = _call_configured_llm(system_prompt, telemetry, ProductivityCoachPayload, settings)
    if llm_result is not None:
        parsed, prov, mod = llm_result
        return _persist_insight(
            db, user_id, "productivity_coach", prov, mod, prompt_hash,
            parsed.summary, parsed.model_dump(), False, settings,
        )

    fallback = _rule_based_productivity_coach(telemetry)
    return _persist_insight(
        db, user_id, "productivity_coach", "rule_based", "deterministic-v1", prompt_hash,
        fallback.summary, fallback.model_dump(), True, settings,
    )


# ---------------------------------------------------------------------------
# AI FEATURE 2: Smart Distraction Analyzer
# ---------------------------------------------------------------------------
def _rule_based_distraction_analyzer(data: Dict[str, Any]) -> DistractionAnalyzerPayload:
    top_d = data["top_distractions"]
    windows = data["peak_windows"]
    switches = data["context_switches_count"]
    long_idle = data["long_idle_periods_count"]
    interrupts = data["focus_interruptions_count"]
    total_dist_min = data["total_distracting_minutes"]

    if total_dist_min == 0 and switches < 5 and long_idle == 0:
        summary = (
            "Very low distraction footprint detected over the past 7 days. "
            "No recurring distracting websites or apps crossed the attention threshold."
        )
        recs = [
            "Keep your current workspace layout and notification settings.",
            "If any distracting site is currently labeled Neutral, customize it in Activity Rules for sharper detection.",
        ]
    else:
        parts = []
        if top_d:
            names = ", ".join(item["name"] for item in top_d[:2])
            parts.append(
                f"Over the past 7 days, {total_dist_min} minutes were spent on distracting activities, "
                f"led by {names}."
            )
        if windows:
            top_win = windows[0]
            parts.append(
                f"Distraction activity peaks around {top_win['time_window']} ({top_win['distracting_minutes']}m)."
            )
        if switches >= 25:
            parts.append(
                f"You switched applications or tabs {switches} times, indicating frequent context switching."
            )
        summary = " ".join(parts) or "Moderate distraction patterns were identified across your recent activity."

        recs = []
        if windows:
            top_win = windows[0]
            recs.append(
                f"Your distracting usage peaks during {top_win['time_window']}. Consider scheduling a dedicated Focus Timer session before this period."
            )
        if top_d:
            recs.append(
                f"Keep '{top_d[0]['name']}' closed or muted during your primary work blocks and check it intentionally during breaks."
            )
        if switches >= 20:
            recs.append(
                "Group communication and quick web lookups into 10-minute batches to reduce rapid app switching."
            )
        if long_idle >= 3:
            recs.append(
                f"{long_idle} extended idle periods (>15m) occurred — pause the tracker or take structured breaks so timelines stay clean."
            )
        if interrupts >= 1:
            recs.append(
                f"{interrupts} distracting switch(es) occurred during active focus sessions. Try full-screen mode during Pomodoros."
            )
        if not recs:
            recs.append("Maintain short 25–40m focus sprints with scheduled 5m recovery breaks.")

    return DistractionAnalyzerPayload(
        summary=summary,
        top_distractions=top_d[:6],
        high_distraction_periods=[DistractionWindow(**w) for w in windows[:4]],
        context_switches_count=switches,
        long_idle_periods_count=long_idle,
        focus_interruptions_count=interrupts,
        practical_recommendations=recs[:5],
    )


def generate_distraction_analysis(
    db: Session, user_id: str, force_refresh: bool = False, tz_name: Optional[str] = None
) -> AIInsightResponse:
    settings = get_settings()
    profile = db.get(Profile, user_id)
    tz_str = tz_name or (profile.timezone if profile else "UTC") or "UTC"
    tz = get_zoneinfo(tz_str)

    since = datetime.now(timezone.utc) - timedelta(days=7)
    logs = (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == user_id, ActivityLog.start_time >= since)
        .order_by(ActivityLog.start_time.asc())
        .all()
    )
    focus_sessions = (
        db.query(FocusSession)
        .filter(FocusSession.user_id == user_id, FocusSession.started_at >= since)
        .all()
    )

    dist_by_source: Dict[str, int] = defaultdict(int)
    dist_by_bucket: Dict[int, Dict[str, Any]] = {}
    long_idle_count = 0
    context_switches = 0
    focus_interruptions = 0

    prev_key = None
    prev_end = None
    for log in logs:
        if log.is_idle:
            if log.duration_seconds >= 900:
                long_idle_count += 1
            continue

        cur_key = log.domain or log.app_name
        if prev_key and cur_key != prev_key and prev_end:
            gap = (ensure_utc(log.start_time) - ensure_utc(prev_end)).total_seconds()
            if 0 <= gap <= 60:
                context_switches += 1
        prev_key = cur_key
        prev_end = log.end_time

        if log.category == "distracting":
            label = log.domain or log.app_name or "Unknown"
            dist_by_source[label] += log.duration_seconds

            local_hour = ensure_utc(log.start_time).astimezone(tz).hour
            bucket_start = (local_hour // 2) * 2
            bucket = dist_by_bucket.setdefault(
                bucket_start, {"seconds": 0, "sources": defaultdict(int)}
            )
            bucket["seconds"] += log.duration_seconds
            bucket["sources"][label] += log.duration_seconds

            # Check if distraction overlapped a focus session
            l_start = ensure_utc(log.start_time)
            l_end = ensure_utc(log.end_time)
            for fs in focus_sessions:
                fs_start = ensure_utc(fs.started_at)
                fs_end = ensure_utc(fs.ended_at) if fs.ended_at else datetime.now(timezone.utc)
                if l_start < fs_end and l_end > fs_start:
                    focus_interruptions += 1
                    break

    top_distractions = [
        {
            "name": name,
            "minutes": round(sec / 60.0, 1),
            "seconds": sec,
        }
        for name, sec in sorted(dist_by_source.items(), key=lambda x: x[1], reverse=True)[:8]
    ]

    def _fmt_hour(h: int) -> str:
        suffix = "AM" if h < 12 else "PM"
        h12 = h % 12 or 12
        return f"{h12} {suffix}"

    peak_windows = []
    for b_start, info in sorted(dist_by_bucket.items(), key=lambda x: x[1]["seconds"], reverse=True):
        mins = max(1, round(info["seconds"] / 60))
        top_srcs = [
            k for k, _ in sorted(info["sources"].items(), key=lambda x: x[1], reverse=True)[:3]
        ]
        peak_windows.append(
            {
                "time_window": f"{_fmt_hour(b_start)} – {_fmt_hour((b_start + 2) % 24)}",
                "distracting_minutes": mins,
                "primary_sources": top_srcs,
            }
        )

    total_dist_min = round(sum(dist_by_source.values()) / 60)

    analysis_input = {
        "total_distracting_minutes": total_dist_min,
        "top_distractions": top_distractions,
        "peak_windows": peak_windows[:4],
        "context_switches_count": context_switches,
        "long_idle_periods_count": long_idle_count,
        "focus_interruptions_count": focus_interruptions,
    }

    prompt_hash = hashlib.sha256(
        json.dumps({"type": "distraction_analyzer", "data": analysis_input}, sort_keys=True).encode("utf-8")
    ).hexdigest()

    if not force_refresh:
        cached = _find_cached_insight(db, user_id, "distraction_analyzer", prompt_hash)
        if cached:
            return AIInsightResponse(
                id=cached.id,
                insight_type=cached.insight_type,
                provider=cached.provider,
                model=cached.model,
                used_fallback=cached.used_fallback,
                cached=True,
                summary=cached.summary,
                payload=cached.payload_json,
                created_at=ensure_utc(cached.created_at),
                remaining_daily_requests=_remaining_quota(db, user_id, settings),
            )

    system_prompt = (
        "You are Momentum's Smart Distraction Analyzer. Identify practical distraction patterns "
        "from the aggregated activity metrics. Be supportive, neutral, and practical — never label "
        "users negatively or make unsupported psychological claims."
    )
    if _remaining_quota(db, user_id, settings) > 0:
        llm_result = _call_configured_llm(
            system_prompt, analysis_input, DistractionAnalyzerPayload, settings
        )
        if llm_result is not None:
            parsed, prov, mod = llm_result
            return _persist_insight(
                db, user_id, "distraction_analyzer", prov, mod, prompt_hash,
                parsed.summary, parsed.model_dump(), False, settings,
            )

    fallback = _rule_based_distraction_analyzer(analysis_input)
    return _persist_insight(
        db, user_id, "distraction_analyzer", "rule_based", "deterministic-v1", prompt_hash,
        fallback.summary, fallback.model_dump(), True, settings,
    )


# ---------------------------------------------------------------------------
# AI FEATURE 3: Intelligent Goal Planner
# ---------------------------------------------------------------------------
def _rule_based_goal_planner(req: GoalPlannerRequest) -> GoalPlannerPayload:
    prompt_clean = req.prompt.strip()
    # Extract a crisp goal title from natural language prompt
    title = re.sub(
        r"^(i want to|i'd like to|help me|plan to|goal:)\s+", "", prompt_clean, flags=re.IGNORECASE
    ).strip()
    title = title[0].upper() + title[1:] if title else "Focused Skill Goal"
    if len(title) > 120:
        title = title[:117] + "..."

    weeks = max(1, min(12, math.ceil(req.timeframe_days / 7)))
    active_days_per_week = 5 if req.timeframe_days >= 14 else min(7, req.timeframe_days)
    total_sessions_days = max(3, int(round((req.timeframe_days / 7.0) * active_days_per_week)))
    recommended_hours = round(max(3.0, (total_sessions_days * req.daily_available_minutes) / 60.0), 1)
    hours_per_week = round(recommended_hours / weeks, 1)

    phase_templates = [
        ("Foundations & Environment Setup", [
            f"Define concrete scope and success criteria for: {title}",
            "Set up workspace, core tools, and starter references",
            "Complete first foundational walkthrough and summarize key concepts",
        ]),
        ("Core Building Blocks & Guided Practice", [
            "Practice core patterns with hands-on exercises",
            "Build a focused mini-module applying foundational concepts",
            "Review blockers and document lessons learned",
        ]),
        ("Applied Project & Integration", [
            "Design and implement an end-to-end milestone deliverable",
            "Add validation, testing, and error handling",
            "Refactor weak spots and measure progress against target hours",
        ]),
        ("Polish, Review & Mastery Verification", [
            "Complete final project polish and edge-case verification",
            "Conduct self-assessment or peer walkthrough",
            "Archive notes and define next-level follow-up goal",
        ]),
    ]

    milestones: List[GoalMilestonePlan] = []
    for w in range(1, weeks + 1):
        idx = min(len(phase_templates) - 1, int(((w - 1) / max(1, weeks - 1)) * (len(phase_templates) - 1))) if weeks > 1 else 0
        phase_title, phase_tasks = phase_templates[idx]
        if weeks > len(phase_templates):
            m_title = f"Week {w}: {phase_title} (Part {w})"
        else:
            m_title = f"Week {w}: {phase_title}"
        milestones.append(
            GoalMilestonePlan(
                week=w,
                title=m_title,
                focus_hours=hours_per_week,
                tasks=list(phase_tasks),
            )
        )

    schedule_advice = (
        f"Commit {req.daily_available_minutes} minutes per day (~{active_days_per_week} days/week) "
        f"over {req.timeframe_days} days to reach {recommended_hours} total hours. "
        "Split each day into focused 25–30 minute Pomodoro sessions linked directly to this goal."
    )

    return GoalPlannerPayload(
        goal_title=title,
        goal_description=f"Structured {req.timeframe_days}-day plan generated for: {prompt_clean}",
        category=req.category,
        recommended_target_hours=recommended_hours,
        daily_minutes_allocation=req.daily_available_minutes,
        timeframe_days=req.timeframe_days,
        weekly_milestones=milestones,
        schedule_advice=schedule_advice,
    )


def generate_goal_plan(
    db: Session, user_id: str, req: GoalPlannerRequest
) -> AIInsightResponse:
    settings = get_settings()
    prompt_hash = hashlib.sha256(
        json.dumps({"type": "goal_planner", "req": req.model_dump()}, sort_keys=True).encode("utf-8")
    ).hexdigest()

    cached = _find_cached_insight(db, user_id, "goal_planner", prompt_hash)
    if cached:
        return AIInsightResponse(
            id=cached.id,
            insight_type=cached.insight_type,
            provider=cached.provider,
            model=cached.model,
            used_fallback=cached.used_fallback,
            cached=True,
            summary=cached.summary,
            payload=cached.payload_json,
            created_at=ensure_utc(cached.created_at),
            remaining_daily_requests=_remaining_quota(db, user_id, settings),
        )

    system_prompt = (
        "You are Momentum's Intelligent Goal Planner. Break the user's goal into realistic weekly "
        "milestones, concrete actionable tasks, recommended target hours, and daily time allocation."
    )
    if _remaining_quota(db, user_id, settings) > 0:
        llm_result = _call_configured_llm(
            system_prompt, req.model_dump(), GoalPlannerPayload, settings
        )
        if llm_result is not None:
            parsed, prov, mod = llm_result
            summary = f"Planned '{parsed.goal_title}' ({parsed.recommended_target_hours}h across {len(parsed.weekly_milestones)} weeks)."
            return _persist_insight(
                db, user_id, "goal_planner", prov, mod, prompt_hash,
                summary, parsed.model_dump(), False, settings,
            )

    fallback = _rule_based_goal_planner(req)
    summary = f"Planned '{fallback.goal_title}' ({fallback.recommended_target_hours}h across {len(fallback.weekly_milestones)} weeks)."
    return _persist_insight(
        db, user_id, "goal_planner", "rule_based", "deterministic-v1", prompt_hash,
        summary, fallback.model_dump(), True, settings,
    )
