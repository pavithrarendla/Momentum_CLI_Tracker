"""Comprehensive backend test suite covering auth, CRUD, tracking, interval math, isolation, analytics, and AI."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from tests.conftest import auth_headers


def test_health_and_auth_validation(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    # Unauthenticated request rejected
    assert client.get("/api/v1/goals").status_code == 401
    # Invalid bearer token rejected
    assert client.get("/api/v1/goals", headers={"Authorization": "Bearer invalid.jwt.here"}).status_code == 401

    headers = auth_headers(client, "alice@example.com", "Alice Dev")
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["profile"]["email"] == "alice@example.com"
    assert me.json()["tracking_settings"]["consent_given"] is False


def test_goals_and_tasks_crud_and_isolation(client):
    h_alice = auth_headers(client, "alice@example.com", "Alice")
    h_bob = auth_headers(client, "bob@example.com", "Bob")

    # Alice creates a goal
    g_resp = client.post(
        "/api/v1/goals",
        headers=h_alice,
        json={
            "title": "Learn Backend Development",
            "description": "FastAPI, SQL, Auth",
            "category": "development",
            "target_hours": 40,
        },
    )
    assert g_resp.status_code == 201
    goal = g_resp.json()
    goal_id = goal["id"]
    assert goal["progress_percent"] == 0.0

    # Update completed hours -> 37.5% progress
    upd = client.patch(f"/api/v1/goals/{goal_id}", headers=h_alice, json={"completed_hours": 15})
    assert upd.status_code == 200
    assert upd.json()["progress_percent"] == 37.5

    # Alice creates a task under the goal
    t_resp = client.post(
        "/api/v1/tasks",
        headers=h_alice,
        json={"goal_id": goal_id, "title": "Build JWT Auth", "priority": "high", "estimated_minutes": 90},
    )
    assert t_resp.status_code == 201
    task_id = t_resp.json()["id"]

    # Complete task
    t_done = client.patch(f"/api/v1/tasks/{task_id}", headers=h_alice, json={"status": "completed"})
    assert t_done.status_code == 200
    assert t_done.json()["completed_at"] is not None

    # User data isolation: Bob cannot see, edit, or delete Alice's goal or task
    assert client.get("/api/v1/goals", headers=h_bob).json() == []
    assert client.get(f"/api/v1/goals/{goal_id}", headers=h_bob).status_code == 404
    assert client.patch(f"/api/v1/goals/{goal_id}", headers=h_bob, json={"title": "Hacked"}).status_code == 404
    assert client.delete(f"/api/v1/goals/{goal_id}", headers=h_bob).status_code == 404
    assert client.patch(f"/api/v1/tasks/{task_id}", headers=h_bob, json={"status": "todo"}).status_code == 404

    # Alice deletes task and goal
    assert client.delete(f"/api/v1/tasks/{task_id}", headers=h_alice).status_code == 204
    assert client.delete(f"/api/v1/goals/{goal_id}", headers=h_alice).status_code == 204


def test_tracking_consent_dedup_device_token_and_non_overlapping_analytics(client):
    headers = auth_headers(client, "tracker@example.com", "Tracker User")

    # Create a Windows device token
    dev_resp = client.post(
        "/api/v1/auth/devices",
        headers=headers,
        json={"device_name": "Workstation-Win11", "device_type": "windows_agent", "os_info": "Windows 11"},
    )
    assert dev_resp.status_code == 201
    raw_token = dev_resp.json()["raw_token"]
    assert raw_token.startswith("mmt_")

    # Device token cannot access non-tracking user routes
    assert client.get("/api/v1/goals", headers={"Authorization": f"Bearer {raw_token}"}).status_code == 403

    base_time = datetime.now(timezone.utc).replace(hour=10, minute=0, second=0, microsecond=0)

    # Before consent is granted, automatic tracking events must be ignored
    pre_resp = client.post(
        "/api/v1/tracking/events/batch",
        headers={"X-Momentum-Device-Token": raw_token},
        json={
            "events": [
                {
                    "client_event_id": "evt-pre-consent",
                    "source": "windows_app",
                    "app_name": "code.exe",
                    "start_time": base_time.isoformat(),
                    "end_time": (base_time + timedelta(minutes=10)).isoformat(),
                }
            ]
        },
    )
    assert pre_resp.status_code == 200
    assert pre_resp.json()["accepted"] == 0
    assert pre_resp.json()["ignored_due_to_settings"] == 1

    # Grant explicit consent & activate tracking
    consent = client.patch(
        "/api/v1/auth/tracking-settings",
        headers=headers,
        json={"consent_given": True, "tracking_status": "active"},
    )
    assert consent.status_code == 200
    assert consent.json()["tracking_status"] == "active"

    # Customize youtube.com rule -> learning
    rule_resp = client.post(
        "/api/v1/activities/rules",
        headers=headers,
        json={"match_type": "domain", "pattern": "https://www.youtube.com/watch?v=secret", "category": "learning"},
    )
    assert rule_resp.status_code == 201
    # Verify full URL was sanitized down to hostname only
    assert rule_resp.json()["pattern"] == "youtube.com"

    # Send overlapping Windows Chrome + Chrome Extension tabs + Idle interval
    # 10:00-10:20 VS Code (20m development)
    # 10:20-10:50 Windows chrome.exe (30m coarse)
    #   10:20-10:40 Chrome tab youtube.com (20m learning — overrides chrome.exe)
    #   10:40-10:50 Chrome tab instagram.com (10m distracting — overrides chrome.exe)
    # 10:50-11:00 Idle (10m idle — NOT counted in active seconds)
    batch_events = [
        {
            "client_event_id": "evt-1",
            "source": "windows_app",
            "app_name": "C:\\Program Files\\VSCode\\Code.exe",
            "start_time": base_time.isoformat(),
            "end_time": (base_time + timedelta(minutes=20)).isoformat(),
        },
        {
            "client_event_id": "evt-2",
            "source": "windows_app",
            "app_name": "chrome.exe",
            "start_time": (base_time + timedelta(minutes=20)).isoformat(),
            "end_time": (base_time + timedelta(minutes=50)).isoformat(),
        },
        {
            "client_event_id": "evt-3",
            "source": "chrome_extension",
            "app_name": "Chrome",
            "domain": "https://www.youtube.com/watch?v=abc123&token=private",
            "start_time": (base_time + timedelta(minutes=20)).isoformat(),
            "end_time": (base_time + timedelta(minutes=40)).isoformat(),
        },
        {
            "client_event_id": "evt-4",
            "source": "chrome_extension",
            "app_name": "Chrome",
            "domain": "https://instagram.com/direct/inbox",
            "start_time": (base_time + timedelta(minutes=40)).isoformat(),
            "end_time": (base_time + timedelta(minutes=50)).isoformat(),
        },
        {
            "client_event_id": "evt-5",
            "source": "windows_app",
            "app_name": "idle",
            "is_idle": True,
            "start_time": (base_time + timedelta(minutes=50)).isoformat(),
            "end_time": (base_time + timedelta(minutes=60)).isoformat(),
        },
    ]

    ingest1 = client.post(
        "/api/v1/tracking/events/batch",
        headers={"X-Momentum-Device-Token": raw_token},
        json={"events": batch_events},
    )
    assert ingest1.status_code == 200
    assert ingest1.json()["accepted"] == 5

    # Re-sending identical batch must skip all 5 as duplicates
    ingest2 = client.post(
        "/api/v1/tracking/events/batch",
        headers={"X-Momentum-Device-Token": raw_token},
        json={"events": batch_events},
    )
    assert ingest2.status_code == 200
    assert ingest2.json()["accepted"] == 0
    assert ingest2.json()["duplicates_skipped"] == 5

    # Check domain sanitization on stored activities
    acts = client.get("/api/v1/activities", headers=headers).json()["items"]
    domains = {a["domain"] for a in acts if a["domain"]}
    assert "youtube.com" in domains
    assert "instagram.com" in domains
    assert all("watch?v=" not in d and "direct/inbox" not in d for d in domains)

    # Check non-overlapping analytics math:
    # Total active = 20m VSCode + 20m YouTube + 10m Instagram = 50m = 3000s (NOT 80m!)
    # Productive = 20m development + 20m learning = 40m = 2400s
    # Distracting = 10m = 600s
    # Idle = 10m = 600s
    today_str = base_time.date().isoformat()
    report = client.get(
        f"/api/v1/analytics/report?period=daily&start_date={today_str}&end_date={today_str}&tz=UTC",
        headers=headers,
    )
    assert report.status_code == 200
    data = report.json()
    assert data["total_active_seconds"] == 3000
    assert data["productive_seconds"] == 2400
    assert data["distracting_seconds"] == 600
    assert data["idle_seconds"] == 600


def test_focus_timer_lifecycle_and_overlap_prevention(client):
    headers = auth_headers(client, "focus@example.com", "Focus User")
    g = client.post("/api/v1/goals", headers=headers, json={"title": "Deep Work", "target_hours": 10}).json()

    start1 = client.post(
        "/api/v1/focus/start",
        headers=headers,
        json={"mode": "pomodoro", "planned_duration_minutes": 25, "goal_id": g["id"]},
    )
    assert start1.status_code == 201
    sid = start1.json()["id"]
    assert start1.json()["status"] == "running"

    # Overlapping start must fail with 409
    start2 = client.post(
        "/api/v1/focus/start",
        headers=headers,
        json={"mode": "custom", "planned_duration_minutes": 30},
    )
    assert start2.status_code == 409

    # Pause & Resume
    p = client.post(f"/api/v1/focus/{sid}/pause", headers=headers)
    assert p.status_code == 200
    assert p.json()["status"] == "paused"

    r = client.post(f"/api/v1/focus/{sid}/resume", headers=headers)
    assert r.status_code == 200
    assert r.json()["status"] == "running"

    # Stop
    s = client.post(f"/api/v1/focus/{sid}/stop", headers=headers, json={"status": "completed", "notes": "Great sprint"})
    assert s.status_code == 200
    assert s.json()["status"] == "completed"

    # Active should now be None
    assert client.get("/api/v1/focus/active", headers=headers).json() is None


def test_ai_three_features_fallback_caching_and_plan_approval(client):
    headers = auth_headers(client, "ai@example.com", "AI User")

    # Enable tracking & add some data
    client.patch(
        "/api/v1/auth/tracking-settings",
        headers=headers,
        json={"consent_given": True, "tracking_status": "active"},
    )
    now = datetime.now(timezone.utc)
    client.post(
        "/api/v1/tracking/events/batch",
        headers=headers,
        json={
            "events": [
                {
                    "client_event_id": "ai-evt-1",
                    "source": "windows_app",
                    "app_name": "code.exe",
                    "start_time": (now - timedelta(hours=2)).isoformat(),
                    "end_time": (now - timedelta(hours=1)).isoformat(),
                },
                {
                    "client_event_id": "ai-evt-2",
                    "source": "chrome_extension",
                    "app_name": "Chrome",
                    "domain": "instagram.com",
                    "start_time": (now - timedelta(minutes=45)).isoformat(),
                    "end_time": (now - timedelta(minutes=20)).isoformat(),
                },
            ]
        },
    )

    # 1. Personal Productivity Coach
    coach1 = client.post("/api/v1/ai/coach", headers=headers)
    assert coach1.status_code == 200
    c1_data = coach1.json()
    assert c1_data["used_fallback"] is True
    assert len(c1_data["payload"]["recommendations"]) >= 1

    # Second call should hit cache
    coach2 = client.post("/api/v1/ai/coach", headers=headers)
    assert coach2.status_code == 200
    assert coach2.json()["cached"] is True

    # 2. Smart Distraction Analyzer
    dist = client.post("/api/v1/ai/distractions", headers=headers)
    assert dist.status_code == 200
    d_data = dist.json()
    assert d_data["payload"]["top_distractions"][0]["name"] == "instagram.com"
    assert len(d_data["payload"]["practical_recommendations"]) >= 1

    # 3. Intelligent Goal Planner + Approval
    plan = client.post(
        "/api/v1/ai/goal-planner",
        headers=headers,
        json={
            "prompt": "I want to learn Spring Boot within 30 days",
            "timeframe_days": 30,
            "daily_available_minutes": 60,
            "category": "learning",
        },
    )
    assert plan.status_code == 200
    p_payload = plan.json()["payload"]
    assert len(p_payload["weekly_milestones"]) >= 4

    # Approve and persist goal + tasks
    tasks_to_create = [
        {"title": task_title, "priority": "medium", "estimated_minutes": 45}
        for m in p_payload["weekly_milestones"]
        for task_title in m["tasks"]
    ]
    approved = client.post(
        "/api/v1/ai/goal-planner/approve",
        headers=headers,
        json={
            "goal_title": p_payload["goal_title"],
            "goal_description": p_payload["goal_description"],
            "category": p_payload["category"],
            "target_hours": p_payload["recommended_target_hours"],
            "tasks": tasks_to_create,
        },
    )
    assert approved.status_code == 201
    assert approved.json()["tasks_total"] == len(tasks_to_create)


def test_cors_normalization_and_public_auth_config(client, monkeypatch):
    import re
    from app.core.config import Settings, get_settings

    s = Settings(
        cors_origins_raw="https://momentum-web.onrender.com/, https://*.preview.onrender.com/",
        cors_origin_regex_raw=r"^https://custom-[a-z]+\.example\.com$",
    )
    assert s.cors_origins == ["https://momentum-web.onrender.com"]
    regex = re.compile(s.cors_origin_regex)
    assert regex.match("https://pr-12.preview.onrender.com")
    assert regex.match("https://custom-app.example.com")
    assert regex.match("chrome-extension://" + "a" * 32)
    assert not regex.match("https://evil.com")

    monkeypatch.setenv("SUPABASE_URL", "https://demo-ref.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public-anon-key-value")
    monkeypatch.setenv("SUPABASE_JWT_SECRET", "super-secret-jwt-do-not-leak")
    get_settings.cache_clear()
    try:
        resp = client.get("/api/v1/auth/config")
        assert resp.status_code == 200
        body = resp.json()
        assert body["supabase_configured"] is True
        assert body["supabase_url"] == "https://demo-ref.supabase.co"
        assert body["supabase_anon_key"] == "public-anon-key-value"
        assert "super-secret-jwt-do-not-leak" not in str(body)
    finally:
        monkeypatch.delenv("SUPABASE_URL", raising=False)
        monkeypatch.delenv("SUPABASE_ANON_KEY", raising=False)
        monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
        get_settings.cache_clear()


def test_cors_middleware_allows_render_regex_origin(monkeypatch):
    from fastapi.testclient import TestClient
    from app.core.config import get_settings
    from app.main import create_app

    monkeypatch.setenv("CORS_ORIGINS", "https://custom-site.example.com/")
    monkeypatch.setenv("CORS_ORIGIN_REGEX", r"^https://momentum-[a-z0-9-]+\.onrender\.com$")
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as tc:
            allowed = tc.get(
                "/health",
                headers={"Origin": "https://momentum-web-pr-42.onrender.com"},
            )
            assert allowed.status_code == 200
            assert (
                allowed.headers.get("access-control-allow-origin")
                == "https://momentum-web-pr-42.onrender.com"
            )

            blocked = tc.get("/health", headers={"Origin": "https://evil.example.net"})
            assert blocked.status_code == 200
            assert blocked.headers.get("access-control-allow-origin") is None
    finally:
        monkeypatch.delenv("CORS_ORIGINS", raising=False)
        monkeypatch.delenv("CORS_ORIGIN_REGEX", raising=False)
        get_settings.cache_clear()
