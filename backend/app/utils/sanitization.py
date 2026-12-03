"""Privacy-first input sanitization utilities.

Ensures Momentum never stores raw URLs, query strings, paths, or sensitive window titles.
"""

from __future__ import annotations

import os
import re
from urllib.parse import urlparse

VALID_CATEGORIES = frozenset(
    {"productive", "distracting", "neutral", "communication", "learning", "development"}
)

PRODUCTIVE_BUCKETS = frozenset({"productive", "development", "learning"})

BROWSER_PROCESS_NAMES = frozenset(
    {
        "chrome.exe",
        "chrome",
        "google chrome",
        "msedge.exe",
        "msedge",
        "firefox.exe",
        "firefox",
        "brave.exe",
        "brave",
        "opera.exe",
        "opera",
        "vivaldi.exe",
        "vivaldi",
        "arc.exe",
        "arc",
    }
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")


def sanitize_text(value: str, max_length: int = 255) -> str:
    """Remove control characters and clamp length."""
    cleaned = _CONTROL_CHARS_RE.sub(" ", (value or "")).strip()
    return cleaned[:max_length]


def sanitize_app_name(app_name: str) -> str:
    """Normalize an application/process name without leaking filesystem paths."""
    cleaned = sanitize_text(app_name, max_length=200)
    if not cleaned:
        return "unknown"
    # Strip any accidental full filesystem path
    base = os.path.basename(cleaned.replace("\\", "/")).strip()
    return (base or cleaned)[:160]


def sanitize_domain(raw_domain_or_url: str | None) -> str | None:
    """Extract only the normalized domain (hostname), stripping scheme, path, query, and credentials."""
    if not raw_domain_or_url:
        return None
    raw = sanitize_text(raw_domain_or_url, max_length=512).lower()
    if not raw:
        return None

    # Ignore internal browser schemes
    if raw.startswith(("chrome://", "edge://", "about:", "chrome-extension://", "file://", "devtools://")):
        return None

    candidate = raw if "://" in raw else f"https://{raw}"
    try:
        parsed = urlparse(candidate)
        host = (parsed.hostname or "").strip().lower()
    except Exception:
        return None

    if not host:
        return None
    if host.startswith("www.") and len(host) > 4:
        host = host[4:]
    # Reject invalid characters
    if not re.match(r"^[a-z0-9.-]+$", host):
        return None
    return host[:255]


def is_browser_process(app_name: str) -> bool:
    return sanitize_app_name(app_name).lower() in BROWSER_PROCESS_NAMES


def normalize_category(category: str) -> str:
    c = (category or "neutral").strip().lower()
    return c if c in VALID_CATEGORIES else "neutral"
