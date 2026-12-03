"""Persistent SQLite offline queue for reliable event buffering across disconnects."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Tuple

from momentum_tracker.aggregator import ActivityIntervalEvent
from momentum_tracker.config import default_data_dir


class OfflineBufferStore:
    """Stores unsynced activity intervals in local SQLite until acknowledged by FastAPI."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or (default_data_dir() / "tracker_buffer.db")
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(str(self.db_path), timeout=10.0)

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_events (
                    client_event_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.commit()

    def enqueue(self, event: ActivityIntervalEvent) -> None:
        payload = json.dumps(event.to_api_dict())
        with self._connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO pending_events (client_event_id, payload_json) VALUES (?, ?)",
                (event.client_event_id, payload),
            )
            conn.commit()

    def peek_batch(self, limit: int = 50) -> List[Tuple[str, Dict[str, Any]]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT client_event_id, payload_json FROM pending_events ORDER BY rowid ASC LIMIT ?",
                (limit,),
            ).fetchall()
        return [(row[0], json.loads(row[1])) for row in rows]

    def remove_ids(self, ids: List[str]) -> int:
        if not ids:
            return 0
        placeholders = ",".join("?" for _ in ids)
        with self._connect() as conn:
            cur = conn.execute(
                f"DELETE FROM pending_events WHERE client_event_id IN ({placeholders})",
                ids,
            )
            conn.commit()
            return cur.rowcount

    def count(self) -> int:
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) FROM pending_events").fetchone()
            return int(row[0]) if row else 0
