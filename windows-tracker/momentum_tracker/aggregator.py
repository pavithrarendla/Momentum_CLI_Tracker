"""Session aggregation engine converting 2-5s polls into clean non-overlapping intervals."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, List, Optional


@dataclass
class ActivityIntervalEvent:
    client_event_id: str
    source: str
    app_name: str
    is_idle: bool
    start_time: datetime
    end_time: datetime

    def to_api_dict(self) -> Dict[str, object]:
        return {
            "client_event_id": self.client_event_id,
            "source": self.source,
            "app_name": self.app_name,
            "domain": None,
            "is_idle": self.is_idle,
            "start_time": self.start_time.astimezone(timezone.utc).isoformat(),
            "end_time": self.end_time.astimezone(timezone.utc).isoformat(),
        }

    @property
    def duration_seconds(self) -> int:
        return max(0, int(round((self.end_time - self.start_time).total_seconds())))


class SessionAggregator:
    """Aggregates consecutive foreground samples into sensible, non-overlapping sessions.

    Guarantees:
    - Does NOT emit one record per polling tick.
    - Closes the previous interval cleanly when the foreground app changes or idle state toggles.
    - Guarantees strictly monotonic, non-overlapping timestamps (`prev.end <= next.start`).
    - Respects pause/resume/stop controls without accumulating time while paused.
    - Chunks very long continuous sessions (default 15m) so dashboard stays fresh.
    """

    def __init__(
        self,
        max_chunk_seconds: int = 900,
        min_emit_seconds: int = 2,
    ) -> None:
        self.max_chunk_seconds = max(30, int(max_chunk_seconds))
        self.min_emit_seconds = max(1, int(min_emit_seconds))
        self._state: str = "running"  # running | paused | stopped
        self._current_app: Optional[str] = None
        self._current_idle: bool = False
        self._current_start: Optional[datetime] = None
        self._last_tick: Optional[datetime] = None

    @property
    def state(self) -> str:
        return self._state

    @property
    def current_activity(self) -> Optional[Dict[str, object]]:
        if self._current_app is None or self._current_start is None:
            return None
        return {
            "app_name": self._current_app,
            "is_idle": self._current_idle,
            "start_time": self._current_start,
        }

    def _close_current(self, end_time: datetime) -> Optional[ActivityIntervalEvent]:
        if self._current_app is None or self._current_start is None:
            return None

        start = self._current_start
        end = max(end_time, start)
        duration = (end - start).total_seconds()

        app = self._current_app
        is_idle = self._current_idle
        self._current_app = None
        self._current_start = None
        self._current_idle = False

        if duration < self.min_emit_seconds:
            return None

        return ActivityIntervalEvent(
            client_event_id=f"win-{uuid.uuid4().hex}",
            source="windows_app",
            app_name=app,
            is_idle=is_idle,
            start_time=start,
            end_time=end,
        )

    def observe(
        self,
        app_name: str,
        is_idle: bool,
        now: Optional[datetime] = None,
    ) -> List[ActivityIntervalEvent]:
        """Process a single poll tick; returns 0 or 1 finalized interval events."""
        ts = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        emitted: List[ActivityIntervalEvent] = []

        if self._state != "running":
            return emitted

        normalized_app = "idle" if is_idle else (app_name.strip() or "Unknown")

        # First sample after start/resume
        if self._current_app is None or self._current_start is None:
            self._current_app = normalized_app
            self._current_idle = is_idle
            self._current_start = ts
            self._last_tick = ts
            return emitted

        # Guard against backwards clock jumps
        if ts < self._current_start:
            ts = self._current_start

        # Application switch or idle state transition
        if normalized_app != self._current_app or is_idle != self._current_idle:
            closed = self._close_current(ts)
            if closed:
                emitted.append(closed)
            self._current_app = normalized_app
            self._current_idle = is_idle
            self._current_start = ts
            self._last_tick = ts
            return emitted

        # Same app & idle state — check if chunk threshold reached to flush incrementally
        elapsed = (ts - self._current_start).total_seconds()
        if elapsed >= self.max_chunk_seconds:
            closed = self._close_current(ts)
            if closed:
                emitted.append(closed)
            self._current_app = normalized_app
            self._current_idle = is_idle
            self._current_start = ts

        self._last_tick = ts
        return emitted

    def pause(self, now: Optional[datetime] = None) -> Optional[ActivityIntervalEvent]:
        ts = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        self._state = "paused"
        return self._close_current(ts)

    def resume(self) -> None:
        self._state = "running"

    def stop(self, now: Optional[datetime] = None) -> Optional[ActivityIntervalEvent]:
        ts = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        self._state = "stopped"
        return self._close_current(ts)

    def flush(self, now: Optional[datetime] = None) -> Optional[ActivityIntervalEvent]:
        """Flush active interval on clean shutdown."""
        ts = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        return self._close_current(ts)
