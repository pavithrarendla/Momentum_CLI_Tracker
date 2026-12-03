"""Native Windows foreground application & system idle-time detector.

Uses Win32 APIs:
  - GetForegroundWindow()
  - GetWindowThreadProcessId()
  - GetLastInputInfo()

Uses pywin32 (win32gui, win32process, win32api) when installed and falls back cleanly
to ctypes.windll.user32 + ctypes.windll.kernel32, paired with psutil for process resolution.

Privacy guarantee:
  - NEVER captures keystrokes, clipboard contents, passwords, or screenshots.
  - Does NOT persist window titles by default.
"""

from __future__ import annotations

import ctypes
import platform
from dataclasses import dataclass
from typing import Optional

import psutil

try:
    import win32api  # type: ignore
    import win32gui  # type: ignore
    import win32process  # type: ignore

    HAS_PYWIN32 = True
except ImportError:
    win32api = None
    win32gui = None
    win32process = None
    HAS_PYWIN32 = False


class _LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]


@dataclass(frozen=True)
class ForegroundSample:
    app_name: str
    pid: Optional[int]
    idle_seconds: float
    is_idle: bool
    backend_api: str


FRIENDLY_APP_NAMES = {
    "code.exe": "VS Code",
    "cursor.exe": "Cursor",
    "chrome.exe": "Chrome",
    "msedge.exe": "Microsoft Edge",
    "firefox.exe": "Firefox",
    "brave.exe": "Brave",
    "windowsterminal.exe": "Windows Terminal",
    "wt.exe": "Windows Terminal",
    "powershell.exe": "PowerShell",
    "pwsh.exe": "PowerShell",
    "cmd.exe": "Command Prompt (CLI)",
    "conhost.exe": "Console Host (CLI)",
    "mintty.exe": "Git Bash (CLI)",
    "git-bash.exe": "Git Bash (CLI)",
    "wsl.exe": "WSL Terminal",
    "ubuntu.exe": "Ubuntu WSL",
    "pycharm64.exe": "PyCharm",
    "idea64.exe": "IntelliJ IDEA",
    "slack.exe": "Slack",
    "teams.exe": "Microsoft Teams",
    "discord.exe": "Discord",
    "notion.exe": "Notion",
    "figma.exe": "Figma",
    "spotify.exe": "Spotify",
    "explorer.exe": "File Explorer",
}


class WindowsActivityMonitor:
    """Reads foreground application process name and OS idle duration on Windows."""

    def __init__(self, idle_threshold_seconds: int = 300) -> None:
        self.idle_threshold_seconds = max(30, int(idle_threshold_seconds))

    def get_system_idle_seconds(self) -> float:
        """Return seconds since last mouse/keyboard input using Win32 GetLastInputInfo()."""
        if platform.system() != "Windows":
            return 0.0

        if HAS_PYWIN32 and win32api is not None:
            try:
                last_input_tick = win32api.GetLastInputInfo()
                now_tick = win32api.GetTickCount()
                # Handle 32-bit tick rollover safely
                elapsed_ms = (now_tick - last_input_tick) & 0xFFFFFFFF
                return max(0.0, elapsed_ms / 1000.0)
            except Exception:
                pass

        try:
            lii = _LASTINPUTINFO()
            lii.cbSize = ctypes.sizeof(_LASTINPUTINFO)
            if ctypes.windll.user32.GetLastInputInfo(ctypes.byref(lii)):
                tick_count = ctypes.windll.kernel32.GetTickCount64() & 0xFFFFFFFF
                elapsed_ms = (tick_count - lii.dwTime) & 0xFFFFFFFF
                return max(0.0, elapsed_ms / 1000.0)
        except Exception:
            return 0.0
        return 0.0

    def get_foreground_pid(self) -> tuple[Optional[int], str]:
        """Return (pid, api_used) for the currently focused Windows foreground window."""
        if platform.system() != "Windows":
            return None, "unsupported_os"

        if HAS_PYWIN32 and win32gui is not None and win32process is not None:
            try:
                hwnd = win32gui.GetForegroundWindow()
                if hwnd:
                    _, pid = win32process.GetWindowThreadProcessId(hwnd)
                    if pid and pid > 0:
                        return int(pid), "pywin32"
            except Exception:
                pass

        try:
            user32 = ctypes.windll.user32
            hwnd = user32.GetForegroundWindow()
            if hwnd:
                pid = ctypes.c_ulong(0)
                user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                if pid.value > 0:
                    return int(pid.value), "ctypes_win32"
        except Exception:
            return None, "win32_error"

        return None, "no_foreground_window"

    def resolve_process_name(self, pid: Optional[int]) -> str:
        """Resolve PID -> process executable name via psutil (never paths or window titles)."""
        if not pid:
            return "Desktop"
        try:
            proc = psutil.Process(pid)
            name = (proc.name() or "").strip()
            if not name:
                return "Unknown"
            return name
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            return "System"
        except Exception:
            return "Unknown"

    def sample(self) -> ForegroundSample:
        """Capture one privacy-safe foreground + idle sample."""
        idle_sec = self.get_system_idle_seconds()
        is_idle = idle_sec >= self.idle_threshold_seconds

        if is_idle:
            return ForegroundSample(
                app_name="idle",
                pid=None,
                idle_seconds=idle_sec,
                is_idle=True,
                backend_api="pywin32" if HAS_PYWIN32 else "ctypes_win32",
            )

        pid, api_used = self.get_foreground_pid()
        proc_name = self.resolve_process_name(pid)
        return ForegroundSample(
            app_name=proc_name,
            pid=pid,
            idle_seconds=idle_sec,
            is_idle=False,
            backend_api=api_used,
        )

    @staticmethod
    def friendly_name(proc_name: str) -> str:
        return FRIENDLY_APP_NAMES.get(proc_name.lower(), proc_name)
