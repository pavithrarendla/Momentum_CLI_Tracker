"""Momentum FastAPI Application Entry Point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import activities, ai, analytics, auth, focus, goals, tasks, tracking
from app.core.config import get_settings
from app.core.database import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("momentum.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Initializing Momentum API...")
    init_db()
    yield
    logger.info("Shutting down Momentum API...")


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="Momentum — Goal-Driven Productivity & Activity Tracking API",
        version="1.0.0",
        description=(
            "Production-ready REST API powering Momentum's web dashboard, "
            "native Windows activity tracker, Chrome Manifest V3 extension, "
            "timezone-safe analytics engine, and AI productivity insights."
        ),
        lifespan=lifespan,
    )

    # Allow configured web origins plus chrome-extension:// origins for the MV3 browser extension
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=r"^chrome-extension://[a-z]{32}$",
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Momentum-Device-Token"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal error occurred. Please try again."},
        )

    @app.get("/health", tags=["System"])
    def health_check():
        return {
            "status": "ok",
            "service": settings.app_name,
            "environment": settings.app_env,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    prefix = settings.api_v1_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(goals.router, prefix=prefix)
    app.include_router(tasks.router, prefix=prefix)
    app.include_router(activities.router, prefix=prefix)
    app.include_router(tracking.router, prefix=prefix)
    app.include_router(focus.router, prefix=prefix)
    app.include_router(analytics.router, prefix=prefix)
    app.include_router(ai.router, prefix=prefix)

    return app


app = create_app()
