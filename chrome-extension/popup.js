function fmtSeconds(sec) {
  const s = Math.max(0, Math.round(sec || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${rem}s`
  return `${rem}s`
}

function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0))
  const m = String(Math.floor(s / 60)).padStart(2, '0')
  const rem = String(s % 60).padStart(2, '0')
  return `${m}:${rem}`
}

let cachedDashboardUrl = 'http://localhost:5173/dashboard'

function renderPopup(resp) {
  if (!resp || !resp.ok) return
  const { state, config } = resp
  cachedDashboardUrl = config.dashboardUrl || cachedDashboardUrl

  const pill = document.getElementById('statusPill')
  const toggleBtn = document.getElementById('toggleBtn')
  const currentDomain = document.getElementById('currentDomain')
  const currentTimer = document.getElementById('currentTimer')
  const queueCount = document.getElementById('queueCount')
  const usageList = document.getElementById('usageList')
  const todayTotal = document.getElementById('todayTotal')
  const connectionLabel = document.getElementById('connectionLabel')
  const apiUrlInput = document.getElementById('apiUrlInput')

  if (state.paused) {
    pill.textContent = 'Paused'
    pill.className = 'pill pill-paused'
    toggleBtn.textContent = 'Resume Tracking'
  } else {
    pill.textContent = config.connected ? 'Active · Synced' : 'Active · Local'
    pill.className = 'pill pill-active'
    toggleBtn.textContent = 'Pause Tracking'
  }

  if (state.activeSession && !state.paused) {
    currentDomain.textContent = state.activeSession.domain
    const elapsed = Math.max(0, Math.floor((Date.now() - state.activeSession.startedAtMs) / 1000))
    currentTimer.textContent = fmtClock(elapsed)
  } else {
    currentDomain.textContent = state.paused ? 'Tracking paused' : 'No active website'
    currentTimer.textContent = '00:00'
  }

  queueCount.textContent = `${(state.queue || []).length} queued`

  if (!apiUrlInput.value) {
    apiUrlInput.value = config.apiBaseUrl || 'http://localhost:8000/api/v1'
  }
  connectionLabel.textContent = config.connected
    ? `CONNECTED (${config.tokenPrefix}…)`
    : 'CONNECT ACCOUNT (TOKEN NEEDED)'

  // Render today's browser usage breakdown including current live session seconds
  const totals = { ...(state.dailyTotals || {}) }
  if (state.activeSession && !state.paused) {
    const liveSec = Math.max(0, Math.floor((Date.now() - state.activeSession.startedAtMs) / 1000))
    totals[state.activeSession.domain] = (totals[state.activeSession.domain] || 0) + liveSec
  }

  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1])
  const sumSec = entries.reduce((acc, [, v]) => acc + v, 0)
  todayTotal.textContent = fmtSeconds(sumSec)

  if (entries.length === 0) {
    usageList.innerHTML = '<p class="empty">Active tab domains will appear here.</p>'
  } else {
    const maxSec = Math.max(1, entries[0][1])
    usageList.innerHTML = entries
      .slice(0, 6)
      .map(([domain, sec]) => {
        const pct = Math.min(100, Math.round((sec / maxSec) * 100))
        return `
          <div class="usage-item">
            <div class="usage-row">
              <span>${domain}</span>
              <span class="mono">${fmtSeconds(sec)}</span>
            </div>
            <div class="usage-bar"><div class="usage-fill" style="width:${pct}%"></div></div>
          </div>
        `
      })
      .join('')
  }
}

function refresh() {
  chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (resp) => {
    if (chrome.runtime.lastError) return
    renderPopup(resp)
  })
}

document.getElementById('toggleBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'TOGGLE_PAUSE' }, () => refresh())
})

document.getElementById('syncBtn').addEventListener('click', () => {
  const msg = document.getElementById('connectMsg')
  chrome.runtime.sendMessage({ type: 'SYNC_NOW' }, (resp) => {
    if (resp?.sync?.ok) {
      msg.textContent = `Synced ${resp.sync.synced} event(s).`
    } else {
      msg.textContent = 'Connect a valid device token to sync.'
    }
    refresh()
  })
})

document.getElementById('configForm').addEventListener('submit', (e) => {
  e.preventDefault()
  const apiBaseUrl = document.getElementById('apiUrlInput').value.trim()
  const token = document.getElementById('tokenInput').value.trim()
  const msg = document.getElementById('connectMsg')
  chrome.runtime.sendMessage(
    {
      type: 'SAVE_CONFIG',
      apiBaseUrl,
      ...(token ? { deviceToken: token } : {}),
    },
    (resp) => {
      msg.textContent = resp?.heartbeatOk
        ? 'Connected & verified with Momentum API!'
        : 'Saved locally (verify backend URL & token).'
      document.getElementById('tokenInput').value = ''
      refresh()
    }
  )
})

document.getElementById('openDashboardBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: cachedDashboardUrl })
})

refresh()
setInterval(refresh, 1000)
