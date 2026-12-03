"""CLI & GUI entry point for Momentum Native Windows Activity Tracker."""

from __future__ import annotations

import argparse
import json
import logging
import signal
import sys
import time

from momentum_tracker.config import TrackerConfig
from momentum_tracker.daemon import TrackingDaemon
from momentum_tracker.win_monitor import WindowsActivityMonitor

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Momentum Native Windows Activity Tracker")
    parser.add_argument("--headless", action="store_true", help="Run background tracker without GUI")
    parser.add_argument("--test-detect", action="store_true", help="Print a single Win32 foreground/idle sample and exit")
    parser.add_argument("--api-url", type=str, default=None, help="Override/save Momentum API base URL")
    parser.add_argument("--token", type=str, default=None, help="Override/save Momentum Device Tracking Token")
    parser.add_argument("--poll-interval", type=int, default=None, help="Polling interval in seconds (2-30)")
    parser.add_argument("--idle-threshold", type=int, default=None, help="Idle threshold in seconds (30-3600)")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    config = TrackerConfig.load()

    changed = False
    if args.api_url:
        config.api_base_url = args.api_url.strip()
        changed = True
    if args.token:
        config.device_token = args.token.strip()
        changed = True
    if args.poll_interval:
        config.poll_interval_seconds = max(2, min(30, args.poll_interval))
        changed = True
    if args.idle_threshold:
        config.idle_threshold_seconds = max(30, min(3600, args.idle_threshold))
        changed = True
    if changed:
        config.save()

    if args.test_detect:
        monitor = WindowsActivityMonitor(idle_threshold_seconds=config.idle_threshold_seconds)
        sample = monitor.sample()
        print(
            json.dumps(
                {
                    "app_name": sample.app_name,
                    "friendly_name": monitor.friendly_name(sample.app_name),
                    "pid": sample.pid,
                    "idle_seconds": round(sample.idle_seconds, 2),
                    "is_idle": sample.is_idle,
                    "backend_api": sample.backend_api,
                },
                indent=2,
            )
        )
        return 0

    if args.headless:
        daemon = TrackingDaemon(config)

        def _handle_sig(_signum, _frame):
            daemon.stop()
            sys.exit(0)

        signal.signal(signal.SIGINT, _handle_sig)
        signal.signal(signal.SIGTERM, _handle_sig)

        print(f"Momentum Windows Tracker started -> syncing to {config.api_base_url}")
        print("Tracking active foreground apps & CLI windows (Press Ctrl+C to stop)...")
        daemon.start()
        try:
            while True:
                time.sleep(1.0)
        except KeyboardInterrupt:
            daemon.stop()
        return 0

    # Launch local Tkinter status indicator GUI
    from momentum_tracker.tray_ui import MomentumTrackerGUI

    gui = MomentumTrackerGUI(config)
    gui.run()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
