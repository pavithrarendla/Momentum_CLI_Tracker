"""Local Desktop Status Indicator & Control GUI for Momentum Windows Tracker.

Built with Python's built-in Tkinter so it bundles cleanly into a standalone Windows .exe
with zero fragile external GUI binary dependencies.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import messagebox
import webbrowser

from momentum_tracker.config import TrackerConfig
from momentum_tracker.daemon import TrackerSnapshot, TrackingDaemon


class MomentumTrackerGUI:
    def __init__(self, config: TrackerConfig) -> None:
        self.config = config
        self.daemon = TrackingDaemon(config)

        self.root = tk.Tk()
        self.root.title("Momentum — Windows Activity Tracker")
        self.root.geometry("460x480")
        self.root.configure(bg="#070E20")
        self.root.resizable(False, False)

        self._build_ui()
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

        if self.config.device_token.strip():
            self.daemon.start()
        self._schedule_refresh()

    def _build_ui(self) -> None:
        # Header
        header = tk.Frame(self.root, bg="#0C1732", padx=18, pady=14)
        header.pack(fill="x")
        tk.Label(
            header,
            text="MOMENTUM",
            font=("Segoe UI", 13, "bold"),
            fg="#818CF8",
            bg="#0C1732",
        ).pack(anchor="w")
        tk.Label(
            header,
            text="Local Windows Activity Agent · Privacy-First",
            font=("Segoe UI", 9),
            fg="#94A3B8",
            bg="#0C1732",
        ).pack(anchor="w")

        # Status Card
        card = tk.Frame(self.root, bg="#0F1C3A", padx=16, pady=14, highlightthickness=1, highlightbackground="#1E293B")
        card.pack(fill="x", padx=16, pady=(14, 10))

        self.status_lbl = tk.Label(
            card,
            text="● PAUSED",
            font=("Segoe UI", 11, "bold"),
            fg="#F59E0B",
            bg="#0F1C3A",
        )
        self.status_lbl.pack(anchor="w")

        self.app_lbl = tk.Label(
            card,
            text="Current App: Waiting...",
            font=("Segoe UI", 10),
            fg="#F8FAFC",
            bg="#0F1C3A",
        )
        self.app_lbl.pack(anchor="w", pady=(6, 2))

        self.sync_lbl = tk.Label(
            card,
            text="Sync: Not connected | Buffered: 0 events",
            font=("Segoe UI", 9),
            fg="#94A3B8",
            bg="#0F1C3A",
        )
        self.sync_lbl.pack(anchor="w")

        # Controls Row
        btn_row = tk.Frame(self.root, bg="#070E20")
        btn_row.pack(fill="x", padx=16, pady=6)

        tk.Button(
            btn_row,
            text="Start / Resume",
            command=self._handle_start_resume,
            bg="#4F46E5",
            fg="white",
            relief="flat",
            padx=12,
            pady=7,
            font=("Segoe UI", 9, "bold"),
        ).pack(side="left", expand=True, fill="x", padx=(0, 4))

        tk.Button(
            btn_row,
            text="Pause",
            command=self.daemon.pause,
            bg="#1E293B",
            fg="#E2E8F0",
            relief="flat",
            padx=12,
            pady=7,
            font=("Segoe UI", 9, "bold"),
        ).pack(side="left", expand=True, fill="x", padx=4)

        tk.Button(
            btn_row,
            text="Stop",
            command=self.daemon.stop,
            bg="#7F1D1D",
            fg="white",
            relief="flat",
            padx=12,
            pady=7,
            font=("Segoe UI", 9, "bold"),
        ).pack(side="left", expand=True, fill="x", padx=(4, 0))

        # Configuration Section
        cfg_box = tk.Frame(self.root, bg="#0C1732", padx=14, pady=12, highlightthickness=1, highlightbackground="#1E293B")
        cfg_box.pack(fill="x", padx=16, pady=10)

        tk.Label(cfg_box, text="API Base URL", font=("Segoe UI", 8, "bold"), fg="#94A3B8", bg="#0C1732").pack(anchor="w")
        self.api_entry = tk.Entry(cfg_box, bg="#070E20", fg="white", insertbackground="white", relief="flat")
        self.api_entry.insert(0, self.config.api_base_url)
        self.api_entry.pack(fill="x", pady=(2, 8), ipady=4)

        tk.Label(cfg_box, text="Device Tracking Token (mmt_...)", font=("Segoe UI", 8, "bold"), fg="#94A3B8", bg="#0C1732").pack(anchor="w")
        self.token_entry = tk.Entry(cfg_box, bg="#070E20", fg="white", insertbackground="white", relief="flat", show="*")
        self.token_entry.insert(0, self.config.device_token)
        self.token_entry.pack(fill="x", pady=(2, 8), ipady=4)

        tk.Label(cfg_box, text="Idle Threshold (seconds)", font=("Segoe UI", 8, "bold"), fg="#94A3B8", bg="#0C1732").pack(anchor="w")
        self.idle_entry = tk.Entry(cfg_box, bg="#070E20", fg="white", insertbackground="white", relief="flat")
        self.idle_entry.insert(0, str(self.config.idle_threshold_seconds))
        self.idle_entry.pack(fill="x", pady=(2, 10), ipady=4)

        action_row = tk.Frame(cfg_box, bg="#0C1732")
        action_row.pack(fill="x")
        tk.Button(
            action_row,
            text="Save & Connect",
            command=self._handle_save_config,
            bg="#0EA5E9",
            fg="#040814",
            relief="flat",
            padx=10,
            pady=6,
            font=("Segoe UI", 9, "bold"),
        ).pack(side="left", expand=True, fill="x", padx=(0, 4))

        tk.Button(
            action_row,
            text="Sync Now",
            command=self.daemon.sync_now,
            bg="#1E293B",
            fg="#E2E8F0",
            relief="flat",
            padx=10,
            pady=6,
            font=("Segoe UI", 9),
        ).pack(side="left", expand=True, fill="x", padx=4)

        tk.Button(
            action_row,
            text="Open Dashboard",
            command=lambda: webbrowser.open(self.config.dashboard_url),
            bg="#1E293B",
            fg="#818CF8",
            relief="flat",
            padx=10,
            pady=6,
            font=("Segoe UI", 9),
        ).pack(side="left", expand=True, fill="x", padx=(4, 0))

        # Privacy Footer
        tk.Label(
            self.root,
            text="Privacy: Only active app process names, idle time, and durations are recorded.\nNo keystrokes, passwords, clipboard contents, window titles, or screenshots.",
            font=("Segoe UI", 8),
            fg="#64748B",
            bg="#070E20",
            justify="center",
        ).pack(side="bottom", pady=10)

    def _handle_start_resume(self) -> None:
        if not self.config.device_token.strip():
            messagebox.showinfo(
                "Token Required",
                "Paste a Windows Agent device token from your Momentum dashboard and click Save & Connect first.",
            )
            return
        if self.daemon.aggregator.state == "stopped":
            self.daemon.start()
        else:
            self.daemon.resume()

    def _handle_save_config(self) -> None:
        try:
            idle_val = int(self.idle_entry.get().strip() or "300")
        except ValueError:
            idle_val = 300
        self.daemon.update_config(
            api_base_url=self.api_entry.get(),
            device_token=self.token_entry.get(),
            idle_threshold=idle_val,
        )
        if self.config.device_token.strip():
            self.daemon.start()

    def _schedule_refresh(self) -> None:
        snap: TrackerSnapshot = self.daemon.snapshot()
        state_map = {
            "running": ("● ACTIVE TRACKING", "#10B981"),
            "paused": ("● PAUSED", "#F59E0B"),
            "stopped": ("● STOPPED", "#F43F5E"),
        }
        txt, color = state_map.get(snap.state, ("● IDLE", "#94A3B8"))
        self.status_lbl.config(text=txt, fg=color)

        if snap.is_idle:
            self.app_lbl.config(text=f"Status: System Idle ({int(snap.idle_seconds)}s)")
        else:
            self.app_lbl.config(
                text=f"Active App: {snap.current_app}  ({snap.current_duration_seconds}s)"
            )

        conn = "Connected" if snap.online else (snap.last_error or "Offline")
        self.sync_lbl.config(text=f"{conn} | Queued: {snap.queued_events} | API: {snap.backend_api}")
        self.root.after(1500, self._schedule_refresh)

    def _on_close(self) -> None:
        self.daemon.stop()
        self.root.destroy()

    def run(self) -> None:
        self.root.mainloop()
