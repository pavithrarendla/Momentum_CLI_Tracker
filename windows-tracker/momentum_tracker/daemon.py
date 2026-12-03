"""Background Windows tracking daemon thread combining Win32 monitor, aggregator, buffer, and sync."""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable, Optional

from momentum_tracker.aggregator import SessionAggregator
from momentum_tracker.buffer_store import OfflineBufferStore
from momentum_tracker.config import TrackerConfig
from momentum_tracker.sync_client import SyncClient
from momentum_tracker.win_monitor import WindowsActivityMonitor

logger = logging.getLogger("momentum.tracker.daemon")


@dataclass
class TrackerSnapshot:
    state: str
    current_app: str
    is_idle: bool
    idle_seconds: float
    current_duration_seconds: int
    queued_events: int
    online: bool
    last_sync_iso: Optional[str]
    last_error: Optional[str]
    backend_api: str


class TrackingDaemon:
    """Runs efficient 2-5s Win32 foreground polling, session aggregation, and resilient batch sync."""

    def __init__(
        self,
        config: TrackerConfig,
        store: Optional[OfflineBufferStore] = None,
        monitor: Optional[WindowsActivityMonitor] = None,
        on_update: Optional[Callable[[TrackerSnapshot], None]] = None,
    ) -> None:
        self.config = config
        self.store = store or OfflineBufferStore()
        self.monitor = monitor or WindowsActivityMonitor(config.idle_threshold_seconds)
        self.aggregator = SessionAggregator(
            max_chunk_seconds=config.max_interval_chunk_seconds
        )
        self.sync = SyncClient(config, self.store)
        self.on_update = on_update

        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self._last_sample_app = "Waiting..."
        self._last_idle = False
        self._last_idle_seconds = 0.0
        self._last_backend_api = "win32"

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self.aggregator.resume()
        self._thread = threading.Thread(target=self._loop, name="MomentumTrackerLoop", daemon=True)
        self._thread.start()
        logger.info("Momentum Windows Tracker started (poll=%ss)", self.config.poll_interval_seconds)

    def pause(self) -> None:
        with self._lock:
            ev = self.aggregator.pause()
            if ev:
                self.store.enqueue(ev)
        self.sync.flush_buffer()
        self._emit_snapshot()

    def resume(self) -> None:
        with self._lock:
            self.aggregator.resume()
        self._emit_snapshot()

    def stop(self) -> None:
        self._stop_event.set()
        with self._lock:
            ev = self.aggregator.stop()
            if ev:
                self.store.enqueue(ev)
        self.sync.flush_buffer()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3.0)
        self._emit_snapshot()
        logger.info("Momentum Windows Tracker stopped cleanly.")

    def sync_now(self) -> dict:
        with self._lock:
            cur = self.aggregator.current_activity
            if cur and self.aggregator.state == "running":
                # Flush current active slice on manual sync
                ev = self.aggregator.flush()
                if ev:
                    self.store.enqueue(ev)
        res = self.sync.flush_buffer()
        self._emit_snapshot()
        return res

    def update_config(self, api_base_url: str, device_token: str, idle_threshold: int) -> None:
        with self._lock:
            self.config.api_base_url = api_base_url.strip()
            self.config.device_token = device_token.strip()
            self.config.idle_threshold_seconds = max(30, int(idle_threshold))
            self.config.save()
            self.monitor.idle_threshold_seconds = self.config.idle_threshold_seconds
        self.sync.send_heartbeat(self._last_sample_app, self._last_idle)
        self.sync.flush_buffer()
        self._emit_snapshot()

    def snapshot(self) -> TrackerSnapshot:
        with self._lock:
            cur = self.aggregator.current_activity
            cur_dur = 0
            if cur and cur.get("start_time"):
                cur_dur = max(0, int((datetime.now(timezone.utc) - cur["start_time"]).total_seconds()))
            return TrackerSnapshot(
                state=self.aggregator.state,
                current_app=WindowsActivityMonitor.friendly_name(self._last_sample_app),
                is_idle=self._last_idle,
                idle_seconds=self._last_idle_seconds,
                current_duration_seconds=cur_dur,
                queued_events=self.store.count(),
                online=self.sync.online,
                last_sync_iso=self.sync.last_sync_at.isoformat() if self.sync.last_sync_at else None,
                last_error=self.sync.last_error,
                backend_api=self._last_backend_api,
            )

    def _emit_snapshot(self) -> None:
        if self.on_update:
            try:
                self.on_update(self.snapshot())
            except Exception:
                pass

    def _loop(self) -> None:
        last_sync_ts = -999.0
        last_heartbeat_ts = -999.0
        last_logged_app: Optional[str] = None

        while not self._stop_event.is_set():
            now_mono = time.monotonic()

            try:
                sample = self.monitor.sample()
                with self._lock:
                    self._last_sample_app = sample.app_name
                    self._last_idle = sample.is_idle
                    self._last_idle_seconds = sample.idle_seconds
                    self._last_backend_api = sample.backend_api

                    if sample.app_name != last_logged_app:
                        logger.info(
                            "Detected foreground: %s (idle=%s)",
                            WindowsActivityMonitor.friendly_name(sample.app_name),
                            sample.is_idle,
                        )
                        last_logged_app = sample.app_name

                    if self.aggregator.state == "running":
                        events = self.aggregator.observe(
                            app_name=sample.app_name,
                            is_idle=sample.is_idle,
                        )
                        for ev in events:
                            self.store.enqueue(ev)

                # Periodic heartbeat (immediately on start, then every 30s)
                if now_mono - last_heartbeat_ts >= 30.0:
                    hb = self.sync.send_heartbeat(sample.app_name, sample.is_idle)
                    last_heartbeat_ts = now_mono
                    if hb:
                        remote_idle = int(hb.get("idle_threshold_seconds", self.config.idle_threshold_seconds))
                        self.monitor.idle_threshold_seconds = max(30, remote_idle)

                # Periodic buffer sync
                if now_mono - last_sync_ts >= self.config.sync_interval_seconds:
                    res = self.sync.flush_buffer()
                    if res.get("synced", 0) > 0:
                        logger.info(
                            "Synced %s interval(s) -> accepted=%s, queued=%s",
                            res.get("synced"),
                            res.get("accepted", 0),
                            res.get("queued", 0),
                        )
                    last_sync_ts = now_mono

                self._emit_snapshot()
            except Exception as exc:
                logger.exception("Error inside tracking poll iteration: %s", exc)

            self._stop_event.wait(timeout=max(2, int(self.config.poll_interval_seconds)))
