import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createInitialState,
  extractDomain,
  handleIdleStateChanged,
  handleTabActivated,
  handleTabRemoved,
  handleTabUpdated,
  handleWindowFocusChanged,
  recoverAfterWorkerRestart,
  setPausedState,
} from '../tracker_core.js'

test('extractDomain strips paths, queries, www, and ignores internal URLs', () => {
  assert.equal(extractDomain('https://www.youtube.com/watch?v=dQw4w9WgXcQ&token=abc'), 'youtube.com')
  assert.equal(extractDomain('https://mail.google.com/mail/u/0/#inbox'), 'mail.google.com')
  assert.equal(extractDomain('https://instagram.com/direct/inbox/'), 'instagram.com')
  assert.equal(extractDomain('chrome://extensions/'), null)
  assert.equal(extractDomain('edge://settings'), null)
  assert.equal(extractDomain('about:blank'), null)
  assert.equal(extractDomain('file:///C:/secrets.txt'), null)
})

test('tracks YouTube -> Gmail -> Instagram switching with exact durations and no overlap', () => {
  const t0 = Date.UTC(2026, 11, 3, 10, 0, 0)
  const state = createInitialState(t0)

  // 10:00 YouTube active
  assert.equal(
    handleTabActivated(state, { id: 1, windowId: 10, url: 'https://www.youtube.com/watch?v=1', active: true }, t0),
    null
  )
  // 10:20 Switch to Gmail -> closes YouTube (20m = 1200s)
  const ev1 = handleTabActivated(
    state,
    { id: 2, windowId: 10, url: 'https://mail.google.com/mail/u/0/', active: true },
    t0 + 20 * 60_000
  )
  assert.equal(ev1.domain, 'youtube.com')
  assert.equal(Date.parse(ev1.end_time) - Date.parse(ev1.start_time), 20 * 60_000)

  // 10:35 Switch to Instagram -> closes Gmail (15m = 900s)
  const ev2 = handleTabActivated(
    state,
    { id: 3, windowId: 10, url: 'https://instagram.com/', active: true },
    t0 + 35 * 60_000
  )
  assert.equal(ev2.domain, 'mail.google.com')
  assert.equal(Date.parse(ev2.end_time) - Date.parse(ev2.start_time), 15 * 60_000)

  // 10:45 Close Instagram tab -> closes Instagram (10m = 600s)
  const ev3 = handleTabRemoved(state, 3, t0 + 45 * 60_000)
  assert.equal(ev3.domain, 'instagram.com')
  assert.equal(Date.parse(ev3.end_time) - Date.parse(ev3.start_time), 10 * 60_000)

  assert.equal(state.queue.length, 3)
  assert.equal(state.dailyTotals['youtube.com'], 1200)
  assert.equal(state.dailyTotals['mail.google.com'], 900)
  assert.equal(state.dailyTotals['instagram.com'], 600)
})

test('background tabs NEVER accumulate active usage time', () => {
  const t0 = Date.UTC(2026, 11, 3, 11, 0, 0)
  const state = createInitialState(t0)

  handleTabActivated(state, { id: 1, windowId: 10, url: 'https://github.com/org/repo', active: true }, t0)

  // Background tab #2 updates URL to reddit.com -> MUST be ignored!
  const bg = handleTabUpdated(
    state,
    2,
    { url: 'https://reddit.com/r/programming' },
    { id: 2, windowId: 10, active: false },
    t0 + 5 * 60_000
  )
  assert.equal(bg, null)
  assert.equal(state.activeSession.domain, 'github.com')
  assert.equal(state.queue.length, 0)

  // Direct call with active: false must also be ignored
  assert.equal(
    handleTabActivated(state, { id: 2, windowId: 10, url: 'https://reddit.com', active: false }, t0 + 6 * 60_000),
    null
  )
  assert.equal(state.activeSession.domain, 'github.com')
})

test('browser focus loss, idle state, and pause stop accumulating time cleanly', () => {
  const t0 = Date.UTC(2026, 11, 3, 12, 0, 0)
  const state = createInitialState(t0)

  const tab = { id: 1, windowId: 10, url: 'https://docs.python.org/3/', active: true }
  handleTabActivated(state, tab, t0)

  // User switches to VS Code (Chrome loses focus) after 10 minutes
  const focusEv = handleWindowFocusChanged(state, -1, null, t0 + 10 * 60_000)
  assert.equal(focusEv.domain, 'docs.python.org')
  assert.equal(state.activeSession, null)
  assert.equal(state.browserFocused, false)

  // User returns to Chrome at +25m -> resumes fresh from +25m (15m away is NOT counted!)
  handleWindowFocusChanged(state, 10, tab, t0 + 25 * 60_000)
  assert.equal(state.activeSession.startedAtMs, t0 + 25 * 60_000)

  // Browser goes idle at +30m -> emits 5m only
  const idleEv = handleIdleStateChanged(state, 'idle', null, t0 + 30 * 60_000)
  assert.equal(Date.parse(idleEv.end_time) - Date.parse(idleEv.start_time), 5 * 60_000)

  // Back active at +40m, then user pauses at +45m
  handleIdleStateChanged(state, 'active', tab, t0 + 40 * 60_000)
  const pauseEv = setPausedState(state, true, tab, t0 + 45 * 60_000)
  assert.equal(Date.parse(pauseEv.end_time) - Date.parse(pauseEv.start_time), 5 * 60_000)
  assert.equal(state.paused, true)
})

test('recovers cleanly after MV3 service-worker suspension and restart', () => {
  const t0 = Date.UTC(2026, 11, 3, 15, 0, 0)
  const state = createInitialState(t0)

  handleTabActivated(state, { id: 1, windowId: 10, url: 'https://github.com/project', active: true }, t0)

  // Simulate MV3 worker serialization & reload from chrome.storage.local 12 minutes later
  const persisted = JSON.parse(JSON.stringify(state))
  const emitted = recoverAfterWorkerRestart(
    persisted,
    { id: 1, windowId: 10, url: 'https://github.com/project', active: true },
    true,
    t0 + 12 * 60_000,
    600
  )

  assert.ok(emitted)
  assert.equal(emitted.domain, 'github.com')
  assert.equal(Date.parse(emitted.end_time) - Date.parse(emitted.start_time), 12 * 60_000)
  // Continues seamlessly from restart timestamp without gaps or overlaps
  assert.equal(persisted.activeSession.domain, 'github.com')
  assert.equal(persisted.activeSession.startedAtMs, t0 + 12 * 60_000)
})
