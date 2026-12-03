"""Dashboard overview and Daily / Weekly / Monthly analytics endpoints."""

from __future__ import annotations

from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Profile
from app.schemas.schemas import AnalyticsReportResponse, DashboardSummaryResponse
from app.services.analytics_service import build_analytics_report, build_dashboard_summary

router = APIRouter(prefix="/analytics", tags=["Analytics & Dashboard"])


@router.get("/dashboard", response_model=DashboardSummaryResponse)
def get_dashboard(
    tz: Optional[str] = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    return build_dashboard_summary(db=db, user_id=user.id, tz_name=tz)


@router.get("/report", response_model=AnalyticsReportResponse)
def get_analytics_report(
    period: Literal["daily", "weekly", "monthly"] = Query(default="weekly"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    tz: Optional[str] = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalyticsReportResponse:
    return build_analytics_report(
        db=db,
        user_id=user.id,
        period=period,
        start_date=start_date,
        end_date=end_date,
        tz_name=tz,
        persist_summaries=True,
    )
