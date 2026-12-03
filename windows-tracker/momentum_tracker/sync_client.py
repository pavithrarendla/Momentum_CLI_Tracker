"""Authenticated HTTP synchronization client with retry & reconnection handling."""

from __future__ import annotations

import logging
import platform
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import requests

from momentum_tracker import __version__
from momentum_tracker.buffer_store import OfflineBufferStore
from momentum_tracker.config import TrackerConfig

logger = logging.getLogger("momentum.tracker.sync")


class SyncClient:
    """Syncs buffered Windows activity intervals and heartbeats with Momentum FastAPI."""

    def __init__(self, config: TrackerConfig, store: OfflineBufferStore) -> None:
        self.config = config
        self.store = store
        self.last_sync_at: Optional[datetime] = None
        self.last_error: Optional[str] = None
        self.online: bool = False
        self.remote_tracking_status: str = "unknown"
        self.os_info = f"{platform.system()} {platform.release()}"

    def _headers(self) -> Dict[str, str]:
        return {
            "Content-Type": "application/json",
            "X-Momentum-Device-Token": self.config.device_token.strip(),
        }

    def send_heartbeat(
        self, current_app: Optional[str] = None, is_idle: bool = False
    ) -> Optional[Dict[str, Any]]:
        if not self.config.device_token.strip():
            self.online = False
            self.last_error = "No device token configured"
            return None

        url = f"{self.config.api_base_url.rstrip('/')}/tracking/heartbeat"
        try:
            resp = requests.post(
                url,
                headers=self._headers(),
                json={
                    "current_app": current_app,
                    "is_idle": is_idle,
                    "os_info": self.os_info,
                    "app_version": __version__,
                },
                timeout=8.0,
            )
            if resp.status_code == 401:
                self.online = False
                self.last_error = "Invalid or revoked device token"
                return None
            resp.raise_for_status()
            data = resp.json()
            self.online = True
            self.last_error = None
            self.remote_tracking_status = str(data.get("tracking_status", "active"))
            return data
        except requests.RequestException as exc:
            self.online = False
            self.last_error = f"Offline ({exc.__class__.__name__})"
            return None

    def flush_buffer(self, batch_size: int = 50) -> Dict[str, Any]:
        """Attempt to flush buffered intervals to FastAPI; keeps events queued if offline."""
        if not self.config.device_token.strip():
            return {"synced": 0, "queued": self.store.count(), "online": False}

        batch = self.store.peek_batch(limit=batch_size)
        if not batch:
            return {"synced": 0, "queued": 0, "online": self.online}

        ids = [item[0] for item in batch]
        events = [item[1] for item in batch]
        url = f"{self.config.api_base_url.rstrip('/')}/tracking/events/batch"

        try:
            resp = requests.post(
                url,
                headers=self._headers(),
                json={
                    "events": events,
                    "os_info": self.os_info,
                    "app_version": __version__,
                },
                timeout=12.0,
            )
            if resp.status_code == 401:
                self.online = False
                self.last_error = "Device token rejected (401)"
                return {"synced": 0, "queued": self.store.count(), "online": False}

            resp.raise_for_status()
            data = resp.json()
            # Server processed batch (accepted, duplicates_skipped, or ignored due to pause/consent)
            self.store.remove_ids(ids)
            self.online = True
            self.last_error = None
            self.last_sync_at = datetime.now(timezone.utc)
            self.remote_tracking_status = str(data.get("tracking_status", "active"))
            return {
                "synced": len(ids),
                "accepted": data.get("accepted", 0),
                "duplicates_skipped": data.get("duplicates_skipped", 0),
                "queued": self.store.count(),
                "online": True,
            }
        except requests.RequestException as exc:
            self.online = False
            self.last_error = f"Offline — buffered locally ({exc.__class__.__name__})"
            logger.debug("Sync failed; keeping %d events buffered: %s", len(ids), exc)
            return {"synced": 0, "queued": self.store.count(), "online": False}
