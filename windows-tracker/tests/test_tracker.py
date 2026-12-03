"""Unit & live Windows API tests for Momentum Windows Activity Tracker."""

from __future__ import annotations

import platform
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

TRACKER_DIR = Path(__file__).resolve().parents[1]
if str(TRACKER_DIR) not in sys.path:
    sys.path.insert(0, str(TRACKER_DIR))

from momentum_tracker.aggregator import SessionAggregator
from momentum_tracker.buffer_store import OfflineBufferStore
from momentum_tracker.config import TrackerConfig
from momentum_tracker.sync_client import SyncClient
from momentum_tracker.win_monitor import WindowsActivityMonitor


def test_real_windows_foreground_and_idle_detection():
    """Verify live Win32 API detection on Windows (GetForegroundWindow + GetLastInputInfo + psutil)."""
    monitor = WindowsActivityMonitor(idle_threshold_seconds=300)
    sample = monitor.sample()
    assert isinstance(sample.app_name, str) and len(sample.app_name) > 0
    assert sample.idle_seconds >= 0.0
    if platform.system() == "Windows":
        assert sample.backend_api in ("pywin32", "ctypes_win32", "no_foreground_window")


def test_application_switching_aggregation_and_no_overlaps():
    """Verify VS Code -> Chrome -> Instagram -> VS Code produces 4 clean aggregated sessions."""
    agg = SessionAggregator(max_chunk_seconds=900, min_emit_seconds=2)
    t0 = datetime(2026, 12, 3, 10, 0, 0, tzinfo=timezone.utc)

    emitted = []
    # 10:00 - 10:20 VS Code (polled every 5m here to simulate repeated identical polls)
    emitted += agg.observe("code.exe", False, t0)
    emitted += agg.observe("code.exe", False, t0 + timedelta(minutes=5))
    emitted += agg.observe("code.exe", False, t0 + timedelta(minutes=10))
    assert len(emitted) == 0  # Still open, NOT emitting per-poll!

    # 10:20 Switch to Chrome -> closes VS Code (10:00-10:20)
    emitted += agg.observe("chrome.exe", False, t0 + timedelta(minutes=20))
    assert len(emitted) == 1
    assert emitted[0].app_name == "code.exe"
    assert emitted[0].duration_seconds == 1200

    # 10:35 Switch to Instagram Desktop -> closes Chrome (10:20-10:35)
    emitted += agg.observe("instagram.exe", False, t0 + timedelta(minutes=35))
    assert len(emitted) == 2
    assert emitted[1].app_name == "chrome.exe"
    assert emitted[1].duration_seconds == 900

    # 10:45 Switch back to VS Code -> closes Instagram (10:35-10:45)
    emitted += agg.observe("code.exe", False, t0 + timedelta(minutes=45))
    assert len(emitted) == 3
    assert emitted[2].app_name == "instagram.exe"
    assert emitted[2].duration_seconds == 600

    # 11:00 Shutdown flush -> closes VS Code (10:45-11:00)
    final = agg.flush(t0 + timedelta(minutes=60))
    assert final is not None
    emitted.append(final)
    assert final.app_name == "code.exe"
    assert final.duration_seconds == 900

    # Strictly non-overlapping monotonic timeline
    for prev, nxt in zip(emitted, emitted[1:]):
        assert prev.end_time <= nxt.start_time
        assert prev.client_event_id != nxt.client_event_id


def test_idle_detection_and_pause_resume():
    agg = SessionAggregator(max_chunk_seconds=900, min_emit_seconds=2)
    t0 = datetime(2026, 12, 3, 14, 0, 0, tzinfo=timezone.utc)

    assert agg.observe("code.exe", False, t0) == []
    # Transition to idle after 10 minutes
    ev_list = agg.observe("idle", True, t0 + timedelta(minutes=10))
    assert len(ev_list) == 1
    assert ev_list[0].is_idle is False
    assert ev_list[0].duration_seconds == 600

    # Stay idle 5 minutes, then return to code.exe
    ev_list2 = agg.observe("code.exe", False, t0 + timedelta(minutes=15))
    assert len(ev_list2) == 1
    assert ev_list2[0].is_idle is True
    assert ev_list2[0].duration_seconds == 300

    # Pause at 14:20 -> flushes 5m active
    paused_ev = agg.pause(t0 + timedelta(minutes=20))
    assert paused_ev is not None
    assert paused_ev.duration_seconds == 300

    # Polls while paused must NOT accumulate or emit anything
    assert agg.observe("chrome.exe", False, t0 + timedelta(minutes=25)) == []
    assert agg.observe("code.exe", False, t0 + timedelta(minutes=30)) == []

    # Resume at 14:35
    agg.resume()
    assert agg.observe("code.exe", False, t0 + timedelta(minutes=35)) == []
    stopped_ev = agg.stop(t0 + timedelta(minutes=40))
    assert stopped_ev is not None
    assert stopped_ev.duration_seconds == 300


def test_offline_buffering_and_reconnect_sync(tmp_path):
    store = OfflineBufferStore(db_path=tmp_path / "buffer.db")
    agg = SessionAggregator(min_emit_seconds=2)
    t0 = datetime(2026, 12, 3, 9, 0, 0, tzinfo=timezone.utc)

    agg.observe("code.exe", False, t0)
    ev = agg.flush(t0 + timedelta(minutes=15))
    assert ev is not None
    store.enqueue(ev)
    assert store.count() == 1

    cfg = TrackerConfig(api_base_url="http://localhost:8000/api/v1", device_token="mmt_test_token")
    client = SyncClient(cfg, store)

    # Simulate network failure -> event remains safely buffered in SQLite
    import requests as req_lib

    with patch("momentum_tracker.sync_client.requests.post", side_effect=req_lib.ConnectionError("offline")):
        res_offline = client.flush_buffer()
        assert res_offline["online"] is False
        assert store.count() == 1

    # Simulate reconnect -> server accepts batch and buffer empties
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"accepted": 1, "duplicates_skipped": 0, "tracking_status": "active"}
    with patch("momentum_tracker.sync_client.requests.post", return_value=mock_resp):
        res_online = client.flush_buffer()
        assert res_online["online"] is True
        assert res_online["synced"] == 1
        assert store.count() == 0
