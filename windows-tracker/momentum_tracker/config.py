"""Local configuration persistence for Momentum Windows Activity Tracker."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path


def default_data_dir() -> Path:
    base = os.getenv("MOMENTUM_DATA_DIR") or os.getenv("LOCALAPPDATA") or str(Path.home())
    target = Path(base) / "MomentumTracker"
    try:
        target.mkdir(parents=True, exist_ok=True)
        return target
    except PermissionError:
        fallback = Path.cwd() / ".momentum_tracker"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


@dataclass
class TrackerConfig:
    api_base_url: str = "http://localhost:8000/api/v1"
    dashboard_url: str = "http://localhost:5173/dashboard"
    device_token: str = ""
    poll_interval_seconds: int = 3
    idle_threshold_seconds: int = 300
    sync_interval_seconds: int = 10
    max_interval_chunk_seconds: int = 60
    consent_acknowledged: bool = False
    store_window_titles: bool = False  # Strictly False by default for privacy

    @classmethod
    def load(cls, path: Path | None = None) -> "TrackerConfig":
        cfg_path = path or (default_data_dir() / "config.json")
        if not cfg_path.exists():
            return cls()
        try:
            raw = json.loads(cfg_path.read_text(encoding="utf-8"))
            allowed = {f.name for f in cls.__dataclass_fields__.values()}
            filtered = {k: v for k, v in raw.items() if k in allowed}
            return cls(**filtered)
        except Exception:
            return cls()

    def save(self, path: Path | None = None) -> Path:
        cfg_path = path or (default_data_dir() / "config.json")
        cfg_path.parent.mkdir(parents=True, exist_ok=True)
        cfg_path.write_text(json.dumps(asdict(self), indent=2), encoding="utf-8")
        return cfg_path
