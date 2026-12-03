/**
 * Momentum Chrome Extension — Manifest V3 Service Worker.
 *
 * Handles:
 * - chrome.tabs.onActivated / onUpdated / onRemoved
 * - chrome.windows.onFocusChanged
 * - chrome.idle.onStateChanged
 * - Persistent state across service worker suspension via chrome.storage.local + chrome.alarms
 * - Authenticated batch synchronization with Momentum FastAPI (/api/v1/tracking/events/batch)
 */

import {
  closeActiveSession,
  createInitialState,
  handleIdleStateChanged,
  handleTabActivated,
  handleTabRemoved,
  handleTabUpdated,
  handleWindowFocusChanged,
  recoverAfterWorkerRestart,
  setPausedState,
} from './tracker_core.js'

const STATE_KEY = 'momentum_tracker_state_v1'
const CONFIG_KEY = 'momentum_tracker_config_v1'
const ALARM_NAME = 'momentum-periodic-sync'

const DEFAULT_CONFIG = {
  apiBaseUrl: 'http://localhost:8000/api/v1',
  dashboardUrl: 'http://localhost:5173/dashboard',
  deviceToken: '',
  idleThresholdSeconds: 300,
}

async function loadConfig() {
  const res = await chrome.storage.local.get(CONFIG_KEY)
  return { ...DEFAULT_CONFIG, ...(res[CONFIG_KEY] || {}) }
}

async function saveConfig(partial) {
  const merged = { ...(await loadConfig()), ...partial }
  await chrome.storage.local.set({ [CONFIG_KEY]: merged })
  if (merged.idleThresholdSeconds) {
    chrome.idle.setDetectionInterval(Math.max(15, Number(merged.idleThresholdSeconds)))
  }
  return merged
}

async function loadState() {
  const res = await chrome.storage.local.get(STATE_KEY)
  return res[STATE_KEY] || createInitialState()
}

async function saveState(state) {
  await chrome.storage.local.set({ [STATE_KEY]: state })
}

async function getCurrentFocusedActiveTab() {
  try {
    const win = await chrome.windows.getLastFocused({ populate: false })
    if (!win || !win.focused) {
      return { focused: false, tab: null }
    }
    const tabs = await chrome.tabs.query({ active: true, windowId: win.id })
    return { focused: true, tab: tabs[0] || null }
  } catch {
    return { focused: false, tab: null }
  }
}

async function syncQueueToBackend(state) {
  const cfg = await loadConfig()
  if (!cfg.deviceToken || !cfg.deviceToken.trim()) {
    return { ok: false, reason: 'not_connected', synced: 0 }
  }
  if (!state.queue || state.queue.length === 0) {
    return { ok: true, synced: 0 }
  }

  const batch = state.queue.slice(0, 50)
  const url = `${cfg.apiBaseUrl.replace(/\/+$/, '')}/tracking/events/batch`

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Momentum-Device-Token': cfg.deviceToken.trim(),
      },
      body: JSON.stringify({
        events: batch,
        os_info: 'Chrome MV3 Extension',
        app_version: '1.0.0',
      }),
    })

    if (!resp.ok) {
      return { ok: false, status: resp.status, synced: 0 }
    }

    const data = await resp.json()
    state.queue = state.queue.slice(batch.length)
    await saveState(state)
    return { ok: true, synced: batch.length, server: data }
  } catch (err) {
    return { ok: false, reason: 'network_error', message: String(err), synced: 0 }
  }
}

async function sendHeartbeat(state) {
  const cfg = await loadConfig()
  if (!cfg.deviceToken || !cfg.deviceToken.trim()) return null
  const url = `${cfg.apiBaseUrl.replace(/\/+$/, '')}/tracking/heartbeat`
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Momentum-Device-Token': cfg.deviceToken.trim(),
      },
      body: JSON.stringify({
        current_domain: state.activeSession?.domain || null,
        is_idle: state.idleState !== 'active',
        os_info: 'Chrome MV3 Extension',
        app_version: '1.0.0',
      }),
    })
    if (!resp.ok) return null
    const hb = await resp.json()
    if (hb.idle_threshold_seconds) {
      chrome.idle.setDetectionInterval(Math.max(15, Number(hb.idle_threshold_seconds)))
    }
    return hb
  } catch {
    return null
  }
}

async function bootstrapWorker() {
  const cfg = await loadConfig()
  chrome.idle.setDetectionInterval(Math.max(15, Number(cfg.idleThresholdSeconds || 300)))
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })

  const state = await loadState()
  const { focused, tab } = await getCurrentFocusedActiveTab()
  recoverAfterWorkerRestart(state, tab, focused, Date.now())
  await saveState(state)
  await syncQueueToBackend(state)
}

// Lifecycle events
chrome.runtime.onInstalled.addListener(() => {
  void bootstrapWorker()
})

chrome.runtime.onStartup.addListener(() => {
  void bootstrapWorker()
})

// Periodic alarm wakes MV3 service worker to recover/chunk/sync cleanly
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return
  const state = await loadState()
  const { focused, tab } = await getCurrentFocusedActiveTab()
  recoverAfterWorkerRestart(state, tab, focused, Date.now(), 300)
  await saveState(state)
  await syncQueueToBackend(state)
  await sendHeartbeat(state)
})

// Active tab changed
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const state = await loadState()
  try {
    const win = await chrome.windows.get(activeInfo.windowId)
    if (!win.focused) return
    const tab = await chrome.tabs.get(activeInfo.tabId)
    state.browserFocused = true
    handleTabActivated(state, tab, Date.now())
    await saveState(state)
    if (state.queue.length >= 3) {
      await syncQueueToBackend(state)
    }
  } catch {
    // Tab may have closed before query finished
  }
})

// Active tab navigated to a new domain (background tabs ignored inside tracker_core)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!changeInfo.url || !tab.active) return
  const state = await loadState()
  handleTabUpdated(state, tabId, changeInfo, tab, Date.now())
  await saveState(state)
})

// Tab closed
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await loadState()
  const emitted = handleTabRemoved(state, tabId, Date.now())
  if (emitted) {
    await saveState(state)
    await syncQueueToBackend(state)
  }
})

// Chrome window focus changed
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  const state = await loadState()
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    handleWindowFocusChanged(state, -1, null, Date.now())
    await saveState(state)
    await syncQueueToBackend(state)
    return
  }
  try {
    const tabs = await chrome.tabs.query({ active: true, windowId })
    handleWindowFocusChanged(state, windowId, tabs[0] || null, Date.now())
    await saveState(state)
  } catch {
    handleWindowFocusChanged(state, -1, null, Date.now())
    await saveState(state)
  }
})

// Browser idle detection
chrome.idle.onStateChanged.addListener(async (newState) => {
  const state = await loadState()
  const { focused, tab } = await getCurrentFocusedActiveTab()
  state.browserFocused = focused
  handleIdleStateChanged(state, newState, tab, Date.now())
  await saveState(state)
  if (newState !== 'active') {
    await syncQueueToBackend(state)
  }
})

// Popup message interface
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  ;(async () => {
    const state = await loadState()
    const cfg = await loadConfig()

    if (message.type === 'GET_STATUS') {
      const { focused, tab } = await getCurrentFocusedActiveTab()
      if (!state.paused && focused && tab && !state.activeSession) {
        handleTabActivated(state, tab, Date.now())
        await saveState(state)
      }
      sendResponse({
        ok: true,
        state,
        config: {
          apiBaseUrl: cfg.apiBaseUrl,
          dashboardUrl: cfg.dashboardUrl,
          connected: Boolean(cfg.deviceToken && cfg.deviceToken.trim()),
          tokenPrefix: cfg.deviceToken ? cfg.deviceToken.slice(0, 12) : '',
        },
      })
      return
    }

    if (message.type === 'TOGGLE_PAUSE') {
      const { tab } = await getCurrentFocusedActiveTab()
      setPausedState(state, !state.paused, tab, Date.now())
      await saveState(state)
      if (state.paused) {
        await syncQueueToBackend(state)
      }
      sendResponse({ ok: true, paused: state.paused })
      return
    }

    if (message.type === 'SAVE_CONFIG') {
      const updated = await saveConfig({
        apiBaseUrl: message.apiBaseUrl || cfg.apiBaseUrl,
        dashboardUrl: message.dashboardUrl || cfg.dashboardUrl,
        deviceToken: message.deviceToken !== undefined ? message.deviceToken : cfg.deviceToken,
      })
      const hb = await sendHeartbeat(state)
      const sync = await syncQueueToBackend(state)
      sendResponse({
        ok: true,
        connected: Boolean(updated.deviceToken && updated.deviceToken.trim()),
        heartbeatOk: Boolean(hb),
        sync,
      })
      return
    }

    if (message.type === 'SYNC_NOW') {
      const { tab } = await getCurrentFocusedActiveTab()
      closeActiveSession(state, Date.now(), 1)
      if (!state.paused && state.browserFocused && tab) {
        handleTabActivated(state, tab, Date.now())
      }
      await saveState(state)
      const sync = await syncQueueToBackend(state)
      sendResponse({ ok: true, sync })
      return
    }

    sendResponse({ ok: false, error: 'Unknown message type' })
  })()
  return true
})
