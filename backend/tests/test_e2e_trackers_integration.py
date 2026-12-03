"""End-to-end integration test linking Windows Tracker + Chrome Extension payloads with FastAPI."""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from tests.conftest import auth_headers

# Add windows-tracker to path to exercise real aggregator + SQLite offline buffer + SyncClient
ROOT_DIR = Path(__file__).resolve().parents[2]
TRACKER_DIR = ROOT_DIR / "windows-tracker"
if str(TRACKER_DIR) not in sys.path:
    sys.path.insert(0, str(TRACKER_DIR))

from momentum_tracker.aggregator import SessionAggregator  # noqa: E402
from momentum_tracker.buffer_store import OfflineBufferStore  # noqa: E402
from momentum_tracker.config import TrackerConfig  # noqa: E402
from momentum_tracker.sync_client import SyncClient  # noqa: E402


def test_windows_tracker_and_chrome_extension_end_to_end_sync(client, tmp_path):
    headers = auth_headers(client, "e2e@momentum.dev", "E2E Architect")

    # 1. Complete onboarding with explicit consent
    onb = client.post(
        "/api/v1/auth/onboarding",
        headers=headers,
        json={
            "full_name": "E2E Architect",
            "timezone": "UTC",
            "work_start_time": "09:00",
            "work_end_time": "17:30",
            "daily_focus_target_minutes": 180,
            "desktop_tracking_enabled": True,
            "browser_tracking_enabled": True,
            "idle_threshold_seconds": 300,
            "consent_given": True,
            "initial_goal_title": "Ship Momentum v1",
            "initial_goal_target_hours": 30,
        },
    )
    assert onb.status_code == 200
    assert onb.json()["tracking_settings"]["tracking_status"] == "active"

    # 2. Provision separate device tokens for Windows Agent & Chrome Extension
    win_dev = client.post(
        "/api/v1/auth/devices",
        headers=headers,
        json={"device_name": "Dev-Win11", "device_type": "windows_agent"},
    ).json()
    chr_dev = client.post(
        "/api/v1/auth/devices",
        headers=headers,
        json={"device_name": "Dev-Chrome", "device_type": "chrome_extension"},
    ).json()

    # 3. Record realistic Windows intervals via the real SessionAggregator & OfflineBufferStore
    agg = SessionAggregator(min_emit_seconds=2)
    store = OfflineBufferStore(db_path=tmp_path / "e2e_buffer.db")

    now_base = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) - timedelta(hours=2)
    # 20m VS Code, 30m Chrome (during which Chrome extension tracks 15m github.com + 15m instagram.com), 10m idle
    for app, idle, offset_m in [
        ("code.exe", False, 0),
        ("chrome.exe", False, 20),
        ("idle", True, 50),
    ]:
        for ev in agg.observe(app, idle, now_base + timedelta(minutes=offset_m)):
            store.enqueue(ev)
    final_ev = agg.flush(now_base + timedelta(minutes=60))
    assert final_ev is not None
    store.enqueue(final_ev)
    assert store.count() == 3

    # Bridge SyncClient's requests.post directly onto FastAPI TestClient
    def _bridge_post(url, headers=None, json=None, timeout=10):
        path = "/" + url.split("://", 1)[1].split("/", 1)[1]
        resp = client.post(path, headers=headers, json=json)

        class _RespAdapter:
            status_code = resp.status_code

            def raise_for_status(self):
                if self.status_code >= 400:
                    raise RuntimeError(resp.text)

            def json(self):
                return resp.json()

        return _RespAdapter()

    cfg = TrackerConfig(
        api_base_url="http://testserver/api/v1",
        device_token=win_dev["raw_token"],
    )
    sync_client = SyncClient(cfg, store)

    with patch("momentum_tracker.sync_client.requests.post", side_effect=_bridge_post):
        hb = sync_client.send_heartbeat("code.exe", False)
        assert hb is not None
        assert hb["tracking_status"] == "active"

        res = sync_client.flush_buffer()
        assert res["online"] is True
        assert res["synced"] == 3
        assert store.count() == 0

    # 4. Sync overlapping Chrome Extension active-tab events over the 20m..50m Chrome window
    chr_resp = client.post(
        "/api/v1/tracking/events/batch",
        headers={"X-Momentum-Device-Token": chr_dev["raw_token"]},
        json={
            "events": [
                {
                    "client_event_id": "chr-e2e-1",
                    "source": "chrome_extension",
                    "app_name": "Chrome",
                    "domain": "github.com",
                    "is_idle": False,
                    "start_time": (now_base + timedelta(minutes=20)).isoformat(),
                    "end_time": (now_base + timedelta(minutes=35)).isoformat(),
                },
                {
                    "client_event_id": "chr-e2e-2",
                    "source": "chrome_extension",
                    "app_name": "Chrome",
                    "domain": "instagram.com",
                    "is_idle": False,
                    "start_time": (now_base + timedelta(minutes=35)).isoformat(),
                    "end_time": (now_base + timedelta(minutes=50)).isoformat(),
                },
            ]
        },
    )
    assert chr_resp.status_code == 200
    assert chr_resp.json()["accepted"] == 2

    # 5. Verify Analytics Report has ZERO double-counting:
    # Active = 20m code.exe + 15m github.com + 15m instagram.com = 50m (3000s)
    # Productive (development) = 35m (2100s), Distracting = 15m (900s), Idle = 10m (600s)
    report = client.get("/api/v1/analytics/report?period=daily&tz=UTC", headers=headers)
    assert report.status_code == 200
    rdata = report.json()
    assert rdata["total_active_seconds"] == 3000
    assert rdata["productive_seconds"] == 2100
    assert rdata["distracting_seconds"] == 900
    assert rdata["idle_seconds"] == 600

    # 6. Verify Dashboard & Export work cleanly on live synced records
    dash = client.get("/api/v1/analytics/dashboard?tz=UTC", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["connected_devices_count"] == 2
    assert dash.json()["total_active_seconds"] == 3000

    exp = client.get("/api/v1/auth/export", headers=headers)
    assert exp.status_code == 200
    assert len(exp.json()["activity_logs"]) == 5
