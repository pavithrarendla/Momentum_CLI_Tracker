/**
 * Pure, deterministic tracking state machine for the Momentum Chrome Extension (MV3).
 *
 * Invariants:
 * - Tracks ONLY the currently active tab in the currently focused browser window.
 * - Background tabs NEVER accumulate active usage time.
 * - Stores ONLY normalized domain hostnames (never paths, query strings, or page contents).
 * - Fully serializable to chrome.storage.local to survive MV3 service-worker suspension/restart.
 */

const IGNORED_PREFIXES = [
  'chrome://',
  'edge://',
  'about:',
  'chrome-extension://',
  'moz-extension://',
  'file://',
  'devtools://',
  'view-source:',
]

/**
 * Extract only the sanitized website hostname from a tab URL.
 * Returns null for internal browser pages or invalid URLs.
 */
export function extractDomain(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim()
  const lower = trimmed.toLowerCase()
  if (IGNORED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    let host = (parsed.hostname || '').toLowerCase()
    if (!host) return null
    if (host.startsWith('www.') && host.length > 4) {
      host = host.slice(4)
    }
    return host
  } catch {
    return null
  }
}

export function getLocalDateKey(nowMs = Date.now()) {
  const d = new Date(nowMs)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function createInitialState(nowMs = Date.now()) {
  return {
    paused: false,
    browserFocused: true,
    idleState: 'active', // 'active' | 'idle' | 'locked'
    activeSession: null, // { tabId, windowId, domain, startedAtMs }
    queue: [],
    dailyDate: getLocalDateKey(nowMs),
    dailyTotals: {}, // { [domain]: seconds }
    lastHeartbeatMs: nowMs,
  }
}

function generateEventId(domain, startedAtMs, endedAtMs) {
  const rand = Math.random().toString(36).slice(2, 10)
  return `chr-${startedAtMs}-${endedAtMs}-${domain.replace(/[^a-z0-9]/g, '').slice(0, 12)}-${rand}`
}

function ensureDailyBucket(state, nowMs) {
  const today = getLocalDateKey(nowMs)
  if (state.dailyDate !== today) {
    state.dailyDate = today
    state.dailyTotals = {}
  }
}

/**
 * Close the currently active tab session if open, queuing an event when duration >= minSeconds.
 */
export function closeActiveSession(state, nowMs = Date.now(), minSeconds = 2) {
  const cur = state.activeSession
  state.activeSession = null
  state.lastHeartbeatMs = nowMs

  if (!cur || !cur.domain) return null

  const endMs = Math.max(cur.startedAtMs, nowMs)
  const durationSec = Math.round((endMs - cur.startedAtMs) / 1000)
  if (durationSec < minSeconds) return null

  // Guard against extreme clock jump / laptop sleep (> 6 hours in one silent span)
  const cappedEndMs = durationSec > 21600 ? cur.startedAtMs + 21600 * 1000 : endMs
  const cappedSec = Math.round((cappedEndMs - cur.startedAtMs) / 1000)

  const event = {
    client_event_id: generateEventId(cur.domain, cur.startedAtMs, cappedEndMs),
    source: 'chrome_extension',
    app_name: 'Chrome',
    domain: cur.domain,
    is_idle: false,
    start_time: new Date(cur.startedAtMs).toISOString(),
    end_time: new Date(cappedEndMs).toISOString(),
  }

  state.queue.push(event)
  // Keep offline queue bounded to 1000 events
  if (state.queue.length > 1000) {
    state.queue = state.queue.slice(-1000)
  }

  ensureDailyBucket(state, cappedEndMs)
  state.dailyTotals[cur.domain] = (state.dailyTotals[cur.domain] || 0) + cappedSec
  return event
}

/**
 * Activate a specific tab in the focused window.
 * Ignores non-active tabs or calls when tracking is paused, unfocused, or idle.
 */
export function handleTabActivated(state, tabInfo, nowMs = Date.now()) {
  if (!tabInfo) {
    return closeActiveSession(state, nowMs)
  }

  // Strictly refuse to track inactive background tabs
  if (tabInfo.active === false) {
    return null
  }

  if (state.paused || !state.browserFocused || state.idleState !== 'active') {
    return closeActiveSession(state, nowMs)
  }

  const nextDomain = extractDomain(tabInfo.url)
  const cur = state.activeSession

  if (!nextDomain) {
    return closeActiveSession(state, nowMs)
  }

  // Same domain on the same active tab -> keep accumulating seamlessly
  if (cur && cur.domain === nextDomain && cur.tabId === tabInfo.id) {
    state.lastHeartbeatMs = nowMs
    return null
  }

  const closed = closeActiveSession(state, nowMs)
  state.activeSession = {
    tabId: tabInfo.id,
    windowId: tabInfo.windowId,
    domain: nextDomain,
    startedAtMs: nowMs,
  }
  state.lastHeartbeatMs = nowMs
  return closed
}

/**
 * Handle tab URL updates. Background tabs are strictly ignored.
 */
export function handleTabUpdated(state, tabId, changeInfo, tab, nowMs = Date.now()) {
  if (!tab || !tab.active) {
    return null
  }
  if (!changeInfo || !changeInfo.url) {
    return null
  }
  if (!state.browserFocused || state.paused || state.idleState !== 'active') {
    return null
  }
  // If we know the focused window, ensure this tab belongs to it
  if (
    state.activeSession &&
    state.activeSession.windowId != null &&
    tab.windowId != null &&
    tab.windowId !== state.activeSession.windowId
  ) {
    return null
  }
  return handleTabActivated(
    state,
    { id: tabId, windowId: tab.windowId, url: changeInfo.url, active: true },
    nowMs
  )
}

/**
 * Handle tab close: only close if the closed tab was the currently tracked active tab.
 */
export function handleTabRemoved(state, tabId, nowMs = Date.now()) {
  if (state.activeSession && state.activeSession.tabId === tabId) {
    return closeActiveSession(state, nowMs)
  }
  return null
}

/**
 * Handle Chrome window focus change.
 * When windowId === -1 (chrome.windows.WINDOW_ID_NONE), Chrome lost OS focus -> stop tracking.
 */
export function handleWindowFocusChanged(state, windowId, activeTabInFocusedWindow, nowMs = Date.now()) {
  if (windowId === -1 || windowId === null || windowId === undefined) {
    state.browserFocused = false
    return closeActiveSession(state, nowMs)
  }

  state.browserFocused = true
  if (state.paused || state.idleState !== 'active') {
    return null
  }
  if (activeTabInFocusedWindow && activeTabInFocusedWindow.active !== false) {
    return handleTabActivated(state, activeTabInFocusedWindow, nowMs)
  }
  return closeActiveSession(state, nowMs)
}

/**
 * Handle chrome.idle state transitions ('active' | 'idle' | 'locked').
 */
export function handleIdleStateChanged(state, newIdleState, currentActiveTab, nowMs = Date.now()) {
  state.idleState = newIdleState
  if (newIdleState !== 'active') {
    return closeActiveSession(state, nowMs)
  }
  if (!state.paused && state.browserFocused && currentActiveTab) {
    return handleTabActivated(state, currentActiveTab, nowMs)
  }
  return null
}

export function setPausedState(state, paused, currentActiveTab, nowMs = Date.now()) {
  state.paused = Boolean(paused)
  if (state.paused) {
    return closeActiveSession(state, nowMs)
  }
  if (state.browserFocused && state.idleState === 'active' && currentActiveTab) {
    return handleTabActivated(state, currentActiveTab, nowMs)
  }
  return null
}

/**
 * Recover accurately after MV3 service-worker suspension and restart.
 * - If active domain changed while worker slept, closes the old session at `lastHeartbeatMs`
 *   (or `nowMs` if close) and begins tracking the current active tab.
 * - If the same domain stayed active and exceeded `maxChunkSeconds`, emits an incremental chunk.
 */
export function recoverAfterWorkerRestart(
  state,
  currentFocusedActiveTab,
  browserFocused,
  nowMs = Date.now(),
  maxChunkSeconds = 600
) {
  state.browserFocused = Boolean(browserFocused)
  if (state.paused || !state.browserFocused || state.idleState !== 'active') {
    return closeActiveSession(state, nowMs)
  }

  const liveDomain = currentFocusedActiveTab ? extractDomain(currentFocusedActiveTab.url) : null
  const cur = state.activeSession

  if (!liveDomain) {
    return closeActiveSession(state, nowMs)
  }

  if (cur && cur.domain === liveDomain) {
    const elapsedSec = Math.round((nowMs - cur.startedAtMs) / 1000)
    if (elapsedSec >= maxChunkSeconds) {
      const emitted = closeActiveSession(state, nowMs)
      state.activeSession = {
        tabId: currentFocusedActiveTab.id,
        windowId: currentFocusedActiveTab.windowId,
        domain: liveDomain,
        startedAtMs: nowMs,
      }
      state.lastHeartbeatMs = nowMs
      return emitted
    }
    state.lastHeartbeatMs = nowMs
    return null
  }

  // Domain changed while SW was suspended — close old session cleanly at nowMs and start live one
  return handleTabActivated(state, currentFocusedActiveTab, nowMs)
}
