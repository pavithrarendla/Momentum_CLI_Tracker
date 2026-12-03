"""Non-overlapping interval resolution & timezone-safe duration accounting.

Prevents double-counting when:
1. Windows desktop tracker logs a browser process (e.g., chrome.exe) while Chrome extension logs active tabs.
2. Duplicate or overlapping sync chunks arrive from multiple devices.
3. Idle intervals overlap with active app intervals.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Iterable, List, Optional, Tuple
from zoneinfo import ZoneInfo

from app.utils.sanitization import is_browser_process


@dataclass(frozen=True)
class ActivitySlice:
    start: datetime
    end: datetime
    source: str
    app_name: str
    domain: Optional[str]
    category: str
    is_idle: bool

    @property
    def duration_seconds(self) -> int:
        delta = (self.end - self.start).total_seconds()
        return max(0, int(round(delta)))


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_zoneinfo(tz_name: str | None) -> ZoneInfo:
    if not tz_name:
        return ZoneInfo("UTC")
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return ZoneInfo("UTC")


def local_date_range_to_utc(
    start_date: date, end_date: date, tz_name: str = "UTC"
) -> Tuple[datetime, datetime]:
    """Return [start_utc, end_utc) covering inclusive local dates in tz_name."""
    tz = get_zoneinfo(tz_name)
    local_start = datetime.combine(start_date, time.min, tzinfo=tz)
    local_end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=tz)
    return local_start.astimezone(timezone.utc), local_end.astimezone(timezone.utc)


def _slice_priority(s: ActivitySlice) -> int:
    """Higher number wins when two slices cover the exact same timestamp."""
    if s.is_idle:
        # Idle detection supersedes passive open window
        return 40
    if s.source == "chrome_extension" and s.domain:
        # Granular active browser tab supersedes coarse browser window process
        return 30
    if s.source == "manual":
        return 25
    if s.source == "windows_app":
        # Non-browser native desktop apps supersede coarse browser windows
        return 10 if is_browser_process(s.app_name) else 20
    return 5


def resolve_non_overlapping_slices(
    slices: Iterable[ActivitySlice],
    clip_start: Optional[datetime] = None,
    clip_end: Optional[datetime] = None,
) -> List[ActivitySlice]:
    """Sweep-line algorithm that turns arbitrary overlapping slices into strictly disjoint slices.

    Guarantees:
    - No second is ever counted twice.
    - Chrome extension active-tab slices cleanly override coarse Windows browser process slices.
    - Adjacent slices with identical attributes are coalesced back together.
    """
    clip_s = ensure_utc(clip_start) if clip_start else None
    clip_e = ensure_utc(clip_end) if clip_end else None

    normalized: List[ActivitySlice] = []
    endpoints = set()

    for raw in slices:
        s = ensure_utc(raw.start)
        e = ensure_utc(raw.end)
        if clip_s is not None and s < clip_s:
            s = clip_s
        if clip_e is not None and e > clip_e:
            e = clip_e
        if e <= s:
            continue
        item = ActivitySlice(
            start=s,
            end=e,
            source=raw.source,
            app_name=raw.app_name,
            domain=raw.domain,
            category=raw.category,
            is_idle=raw.is_idle,
        )
        normalized.append(item)
        endpoints.add(s)
        endpoints.add(e)

    if not normalized:
        return []

    sorted_points = sorted(endpoints)
    resolved: List[ActivitySlice] = []

    for i in range(len(sorted_points) - 1):
        seg_start = sorted_points[i]
        seg_end = sorted_points[i + 1]
        if seg_end <= seg_start:
            continue

        # Find highest-priority slice covering [seg_start, seg_end)
        winner: Optional[ActivitySlice] = None
        winner_prio = -1
        for item in normalized:
            if item.start <= seg_start and item.end >= seg_end:
                prio = _slice_priority(item)
                if prio > winner_prio:
                    winner = item
                    winner_prio = prio

        if winner is None:
            continue

        piece = ActivitySlice(
            start=seg_start,
            end=seg_end,
            source=winner.source,
            app_name=winner.app_name,
            domain=winner.domain,
            category=winner.category,
            is_idle=winner.is_idle,
        )

        # Coalesce adjacent slices with identical identity
        if (
            resolved
            and resolved[-1].end == piece.start
            and resolved[-1].source == piece.source
            and resolved[-1].app_name == piece.app_name
            and resolved[-1].domain == piece.domain
            and resolved[-1].category == piece.category
            and resolved[-1].is_idle == piece.is_idle
        ):
            prev = resolved[-1]
            resolved[-1] = ActivitySlice(
                start=prev.start,
                end=piece.end,
                source=prev.source,
                app_name=prev.app_name,
                domain=prev.domain,
                category=prev.category,
                is_idle=prev.is_idle,
            )
        else:
            resolved.append(piece)

    return resolved


def merge_time_ranges(ranges: Iterable[Tuple[datetime, datetime]]) -> int:
    """Return total unique seconds across potentially overlapping (start, end) ranges."""
    clean = sorted(
        ((ensure_utc(s), ensure_utc(e)) for s, e in ranges if ensure_utc(e) > ensure_utc(s)),
        key=lambda r: r[0],
    )
    if not clean:
        return 0
    total = 0.0
    cur_s, cur_e = clean[0]
    for s, e in clean[1:]:
        if s <= cur_e:
            if e > cur_e:
                cur_e = e
        else:
            total += (cur_e - cur_s).total_seconds()
            cur_s, cur_e = s, e
    total += (cur_e - cur_s).total_seconds()
    return int(round(total))
