# Momentum — Native Windows Activity Tracker

Privacy-first background desktop activity tracker for Windows using native Win32 APIs (`GetForegroundWindow`, `GetWindowThreadProcessId`, `GetLastInputInfo`) via `pywin32` / `ctypes` and `psutil`.

## Why It Runs Natively (Not Inside Docker)

Docker containers on Linux/WSL2 are isolated from the Windows host desktop session and cannot call Win32 GUI APIs (`GetForegroundWindow` / `GetLastInputInfo`). Therefore, the Windows tracker runs natively on the user's Windows machine and securely syncs aggregated intervals to the Momentum FastAPI backend over HTTP/HTTPS.

## Privacy Guarantees

- Records **only** the foreground process name (e.g., `code.exe`, `chrome.exe`), idle state, and start/end timestamps.
- Does **not** persist full window titles by default.
- **Never** collects keystrokes, passwords, clipboard contents, private messages, or screen recordings.

## Quick Start (Python)

```powershell
cd windows-tracker
pip install -r requirements.txt

# Verify live Win32 foreground & idle detection
python -m momentum_tracker.main --test-detect

# Launch local status indicator & control UI
python -m momentum_tracker.main

# Or run headless with a device token generated in Momentum -> Activity Tracking
python -m momentum_tracker.main --headless --api-url http://localhost:8000/api/v1 --token mmt_YOUR_TOKEN
```

## Packaging as a Standalone Windows Executable (.exe)

```powershell
cd windows-tracker
pip install pyinstaller
python build_exe.py
# Output: windows-tracker/dist/MomentumTracker.exe
```

## Running Tests

```powershell
pytest windows-tracker/tests -v
```
