import React, { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertCircle,
  Chrome,
  Copy,
  Cpu,
  Download,
  KeyRound,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sliders,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, Input, Skeleton } from '@/components/ui/Primitives'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { activitiesApi, authApi, extractApiError, goalsApi } from '@/services/api'
import type { ActivityLog, ActivityRule, CategoryType, Goal, TrackingDevice } from '@/types'
import { CATEGORY_META, formatDuration, formatTimeShort, getBrowserTimezone } from '@/utils/format'

export function ActivityPage() {
  const { profile, trackingSettings, setTrackingSettingsState, refreshAccount } = useAuth()
  const { toast } = useToast()

  const [tab, setTab] = useState<'timeline' | 'rules' | 'devices'>('timeline')
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [rules, setRules] = useState<ActivityRule[]>([])
  const [devices, setDevices] = useState<TrackingDevice[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [sourceFilter, setSourceFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')

  // New Rule form
  const [ruleType, setRuleType] = useState<'app' | 'domain'>('domain')
  const [rulePattern, setRulePattern] = useState('')
  const [ruleCategory, setRuleCategory] = useState<CategoryType>('productive')

  // New Device form
  const [deviceName, setDeviceName] = useState('My Windows PC')
  const [deviceType, setDeviceType] = useState<'windows_agent' | 'chrome_extension'>('windows_agent')
  const [freshToken, setFreshToken] = useState<{ token: string; type: 'windows_agent' | 'chrome_extension' } | null>(null)
  const [cleaningUnused, setCleaningUnused] = useState(false)

  // Manual Activity quick log
  const [manualApp, setManualApp] = useState('')
  const [manualDomain, setManualDomain] = useState('')
  const [manualMinutes, setManualMinutes] = useState(30)
  const [manualCategory, setManualCategory] = useState<CategoryType>('development')
  const [manualGoalId, setManualGoalId] = useState('')

  const tz = profile?.timezone || getBrowserTimezone()

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [actRes, ruleRes, devRes, goalRes] = await Promise.all([
        activitiesApi.list({
          source: sourceFilter || undefined,
          category: categoryFilter || undefined,
          tz,
          limit: 100,
        }),
        activitiesApi.listRules(),
        authApi.listDevices(),
        goalsApi.list(),
      ])
      setLogs(actRes.items)
      setRules(ruleRes)
      setDevices(devRes)
      setGoals(goalRes)
    } catch (err) {
      toast('Failed to load activity data', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [categoryFilter, sourceFilter, toast, tz])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleControl = async (action: 'start' | 'pause' | 'resume' | 'stop') => {
    try {
      if ((action === 'start' || action === 'resume') && !trackingSettings?.consent_given) {
        const updated = await authApi.updateTrackingSettings({
          consent_given: true,
          tracking_status: 'active',
        })
        setTrackingSettingsState(updated)
        toast('Consent granted & tracking active', { variant: 'success' })
        return
      }
      const res = await activitiesApi.controlTracking(action)
      if (trackingSettings) {
        setTrackingSettingsState({ ...trackingSettings, tracking_status: res.tracking_status })
      }
      toast(`Tracking ${res.tracking_status}`, { variant: 'success' })
    } catch (err) {
      toast('Tracking control failed', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rulePattern.trim()) return
    try {
      await activitiesApi.createRule({
        match_type: ruleType,
        pattern: rulePattern.trim(),
        category: ruleCategory,
        priority: 100,
      })
      setRulePattern('')
      toast('Classification rule saved & applied', { variant: 'success' })
      await loadAll()
    } catch (err) {
      toast('Could not save rule', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleRuleCategoryChange = async (rule: ActivityRule, nextCat: CategoryType) => {
    try {
      const updated = await activitiesApi.updateRule(rule.id, { category: nextCat })
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)))
      toast(`Updated '${rule.pattern}' → ${nextCat}`, { variant: 'success' })
      await loadAll()
    } catch (err) {
      toast('Failed to update rule', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleDeleteRule = async (id: string) => {
    try {
      await activitiesApi.deleteRule(id)
      setRules((prev) => prev.filter((r) => r.id !== id))
      toast('Rule deleted', { variant: 'info' })
    } catch (err) {
      toast('Failed to delete rule', { description: extractApiError(err), variant: 'error' })
    }
  }

  const apiBaseUrl =
    (import.meta.env.VITE_API_BASE_URL || '').trim() || 'http://localhost:8000/api/v1'

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = deviceName.trim()
    if (!trimmed) return
    if (trimmed.startsWith('mmt_')) {
      toast('Enter a computer name, not a token', {
        description:
          'Give your PC a friendly name like "My Windows PC", then paste the generated token into the Windows Tracker app or Chrome Extension.',
        variant: 'error',
      })
      return
    }
    try {
      const created = await authApi.createDevice({
        device_name: trimmed,
        device_type: deviceType,
        os_info: navigator.platform || 'Windows',
      })
      setDeviceName(deviceType === 'windows_agent' ? 'My Windows PC' : 'My Chrome Browser')
      setFreshToken(
        created.raw_token ? { token: created.raw_token, type: deviceType } : null
      )
      toast('Tracking device token created', {
        description:
          deviceType === 'windows_agent'
            ? 'Now launch the Windows Tracker using the 1-click launcher or command below.'
            : 'Now paste this token into the Momentum Chrome Extension popup.',
        variant: 'success',
      })
      await loadAll()
      await refreshAccount()
    } catch (err) {
      toast('Failed to create device token', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleRevokeDevice = async (id: string) => {
    try {
      await authApi.revokeDevice(id)
      setDevices((prev) => prev.filter((d) => d.id !== id))
      toast('Device token revoked', { variant: 'info' })
    } catch (err) {
      toast('Failed to revoke device', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleRevokeUnusedDevices = async () => {
    const unused = devices.filter((d) => !d.last_seen_at)
    if (unused.length === 0) return
    setCleaningUnused(true)
    try {
      await Promise.all(unused.map((d) => authApi.revokeDevice(d.id)))
      setDevices((prev) => prev.filter((d) => Boolean(d.last_seen_at)))
      toast(`Cleared ${unused.length} unused device token(s)`, { variant: 'success' })
      await refreshAccount()
    } catch (err) {
      toast('Could not clear unused tokens', { description: extractApiError(err), variant: 'error' })
    } finally {
      setCleaningUnused(false)
    }
  }

  const handleDownloadBatchLauncher = (token: string) => {
    const batContent = [
      '@echo off',
      'title Momentum Windows Activity Tracker',
      'echo ===================================================',
      'echo  Momentum - Starting Native Windows Activity Tracker',
      'echo  Tracks ALL active desktop apps and CLI windows.',
      'echo ===================================================',
      'cd /d "%~dp0"',
      'if exist "windows-tracker\\dist\\MomentumTracker.exe" (',
      `  start "" "windows-tracker\\dist\\MomentumTracker.exe" --api-url "${apiBaseUrl}" --token "${token}"`,
      '  exit /b',
      ')',
      'if exist "dist\\MomentumTracker.exe" (',
      `  start "" "dist\\MomentumTracker.exe" --api-url "${apiBaseUrl}" --token "${token}"`,
      '  exit /b',
      ')',
      'if exist "MomentumTracker.exe" (',
      `  start "" "MomentumTracker.exe" --api-url "${apiBaseUrl}" --token "${token}"`,
      '  exit /b',
      ')',
      'if exist "windows-tracker\\momentum_tracker\\main.py" (',
      '  set PYTHONPATH=windows-tracker',
      `  python -m momentum_tracker.main --headless --api-url "${apiBaseUrl}" --token "${token}"`,
      '  pause',
      '  exit /b',
      ')',
      'echo Place this .bat file inside your Momentum project folder (MiniProject-1) and double-click it.',
      'pause',
    ].join('\r\n')

    const blob = new Blob([batContent], { type: 'application/x-bat' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'start-momentum-tracker.bat'
    a.click()
    URL.revokeObjectURL(url)
    toast('Downloaded start-momentum-tracker.bat', {
      description: 'Move it into your MiniProject-1 folder and double-click it to start tracking!',
      variant: 'success',
    })
  }

  const handleManualLog = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualApp.trim()) return
    const end = new Date()
    const start = new Date(end.getTime() - Math.max(1, Number(manualMinutes)) * 60 * 1000)
    try {
      await activitiesApi.logManual({
        app_name: manualApp.trim(),
        domain: manualDomain.trim() || null,
        category: manualCategory,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        goal_id: manualGoalId || null,
      })
      setManualApp('')
      setManualDomain('')
      toast('Manual activity logged', { variant: 'success' })
      await loadAll()
    } catch (err) {
      toast('Could not log activity', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleLinkGoal = async (logId: string, goalId: string) => {
    try {
      const updated = await activitiesApi.update(logId, { goal_id: goalId || null })
      setLogs((prev) => prev.map((l) => (l.id === logId ? updated : l)))
      toast('Activity goal linkage updated', { variant: 'success' })
    } catch (err) {
      toast('Failed to link goal', { description: extractApiError(err), variant: 'error' })
    }
  }

  const statusNow = trackingSettings?.tracking_status || 'paused'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Activity Tracking</h1>
          <p className="text-sm text-slate-500">
            Control automatic Windows & Chrome tracking, manage device tokens, and customize classification rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            className={
              statusNow === 'active'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }
          >
            Status: {statusNow.toUpperCase()}
          </Badge>
          {statusNow !== 'active' ? (
            <Button size="sm" onClick={() => void handleControl('resume')}>
              <Play className="h-3.5 w-3.5" /> Start / Resume
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => void handleControl('pause')}>
              <Pause className="h-3.5 w-3.5" /> Pause
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void handleControl('stop')}>
            <Square className="h-3.5 w-3.5" /> Stop
          </Button>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['timeline', 'Activity Timeline', Activity],
            ['rules', `Classification Rules (${rules.length})`, Sliders],
            ['devices', `Windows & Chrome Trackers (${devices.length})`, KeyRound],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: TIMELINE */}
      {tab === 'timeline' && (
        <div className="space-y-5">
          {/* Manual Activity Quick Log */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Log Manual Activity Session</CardTitle>
              <CardDescription>
                Record offline work or verify goal linkage without waiting for automatic sync.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleManualLog} className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <Input
                    required
                    value={manualApp}
                    onChange={(e) => setManualApp(e.target.value)}
                    placeholder="App or Activity (e.g., VS Code)"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    value={manualDomain}
                    onChange={(e) => setManualDomain(e.target.value)}
                    placeholder="Domain (optional)"
                  />
                </div>
                <div className="sm:col-span-2">
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value as CategoryType)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    {Object.entries(CATEGORY_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <select
                    value={manualGoalId}
                    onChange={(e) => setManualGoalId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="">Optional Goal</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <Input
                    type="number"
                    min={1}
                    max={480}
                    value={manualMinutes}
                    onChange={(e) => setManualMinutes(Number(e.target.value))}
                    title="Duration in minutes"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" className="w-full">
                    <Plus className="h-4 w-4" /> Log
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-3">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
            >
              <option value="">All Sources</option>
              <option value="windows_app">Windows App Tracker</option>
              <option value="chrome_extension">Chrome Extension</option>
              <option value="manual">Manual Logs</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
            >
              <option value="">All Categories</option>
              {Object.entries(CATEGORY_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="space-y-3 p-5">
                  {[1, 2, 3, 4].map((n) => (
                    <Skeleton key={n} className="h-12" />
                  ))}
                </div>
              ) : logs.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  <p>No activity intervals recorded yet.</p>
                  {devices.every((d) => !d.last_seen_at) && (
                    <div className="mt-3">
                      <p className="text-xs text-slate-400">
                        Browsers cannot read your desktop apps or CLI windows automatically — connect the Windows Tracker or Chrome Extension once to start streaming records.
                      </p>
                      <Button size="sm" className="mt-3" onClick={() => setTab('devices')}>
                        Set Up Windows / Chrome Tracker →
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {logs.map((item) => {
                    const meta = CATEGORY_META[item.category] || CATEGORY_META.neutral
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {item.is_idle ? 'System Idle' : item.domain || item.app_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {new Date(item.start_time).toLocaleDateString()} ·{' '}
                            {formatTimeShort(item.start_time)} – {formatTimeShort(item.end_time)} ·{' '}
                            {item.source.replace('_', ' ')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!item.is_idle && (
                            <select
                              value={item.goal_id || ''}
                              onChange={(e) => void handleLinkGoal(item.id, e.target.value)}
                              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-600"
                              aria-label="Link activity to goal"
                            >
                              <option value="">Link Goal...</option>
                              {goals.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.title}
                                </option>
                              ))}
                            </select>
                          )}
                          <Badge className={`${meta.bg} ${meta.text} ${meta.border}`}>
                            {item.is_idle ? 'Idle' : meta.label}
                          </Badge>
                          <span className="w-16 text-right font-mono text-xs font-semibold text-slate-800">
                            {formatDuration(item.duration_seconds)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: CLASSIFICATION RULES */}
      {tab === 'rules' && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Add Custom Classification Rule</CardTitle>
              <CardDescription>
                Full control over how every desktop application or website domain is categorized (e.g., set youtube.com to Learning or Distracting).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddRule} className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-2">
                  <select
                    value={ruleType}
                    onChange={(e) => setRuleType(e.target.value as 'app' | 'domain')}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="domain">Website Domain</option>
                    <option value="app">Desktop App</option>
                  </select>
                </div>
                <div className="sm:col-span-5">
                  <Input
                    required
                    value={rulePattern}
                    onChange={(e) => setRulePattern(e.target.value)}
                    placeholder={ruleType === 'domain' ? 'e.g., youtube.com or github.com' : 'e.g., code.exe or figma.exe'}
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={ruleCategory}
                    onChange={(e) => setRuleCategory(e.target.value as CategoryType)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    {Object.entries(CATEGORY_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" className="w-full">
                    <Plus className="h-4 w-4" /> Save Rule
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="divide-y divide-slate-100 p-0">
              {rules.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Badge className="border-slate-200 bg-slate-100 text-slate-700">
                      {r.match_type === 'domain' ? 'Domain' : 'App'}
                    </Badge>
                    <span className="font-mono text-sm font-semibold text-slate-900">{r.pattern}</span>
                    {r.is_default && (
                      <span className="text-[11px] text-slate-400">(Starter — editable)</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={r.category}
                      onChange={(e) => void handleRuleCategoryChange(r, e.target.value as CategoryType)}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium"
                    >
                      {Object.entries(CATEGORY_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRule(r.id)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Delete rule"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: WINDOWS & CHROME TRACKERS */}
      {tab === 'devices' && (
        <div className="space-y-5">
          {/* Plain-English Explanation Banner */}
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs leading-relaxed text-indigo-950">
            <p className="flex items-center gap-2 text-sm font-bold text-indigo-950">
              <AlertCircle className="h-4 w-4 text-indigo-600" />
              Why do you need a token — and how many should you create?
            </p>
            <p className="mt-1.5 text-indigo-900/90">
              Web browsers cannot see your desktop apps or CLI/terminal windows for security reasons.
              Instead, our lightweight local trackers sync them to your account using a device token:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-indigo-900">
              <li>
                <strong>Create just ONE Windows Agent token</strong> for your PC — that single token automatically tracks{' '}
                <strong>all</strong> desktop apps &amp; CLIs (VS Code, PowerShell, Windows Terminal, CMD, Discord, etc.).{' '}
                <em>You do not need separate tokens for each app.</em>
              </li>
              <li>
                <strong>Create ONE Chrome Extension token</strong> if you also want per-website tracking (e.g.,{' '}
                <code className="font-mono">github.com</code>, <code className="font-mono">youtube.com</code>).
              </li>
            </ul>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="border-indigo-200/70">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Cpu className="h-4 w-4 text-indigo-600" />
                  1. Windows Desktop &amp; CLI Agent
                </CardTitle>
                <CardDescription>
                  Tracks ALL foreground Windows apps &amp; CLI terminals via Win32 APIs (GetForegroundWindow &amp; GetLastInputInfo).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-600">
                <p>1. Create <strong>one</strong> Windows Agent token below (e.g., name it <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">My Windows PC</code>).</p>
                <p>2. Click <strong>Download Launcher (.bat)</strong> or copy the 1-line command shown in the green box.</p>
                <p>3. Run it — your active apps &amp; CLI sessions will appear on the Timeline within ~15–60 seconds!</p>
              </CardContent>
            </Card>

            <Card className="border-sky-200/70">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Chrome className="h-4 w-4 text-sky-600" />
                  2. Chrome Extension (Manifest V3)
                </CardTitle>
                <CardDescription>
                  Tracks only the focused active tab domain — never background tabs or page text.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-600">
                <p>1. Open <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">chrome://extensions</code> and enable Developer Mode.</p>
                <p>2. Click <strong>Load unpacked</strong> and select the <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">chrome-extension</code> folder.</p>
                <p>3. Create a Chrome token below, paste it into the extension popup, and click <strong>Save &amp; Connect</strong>.</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Generate New Device Token</CardTitle>
              <CardDescription>
                Tokens authenticate your local Windows app or Chrome extension (stored as SHA-256 hashes).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleCreateDevice} className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <Input
                    required
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder="Friendly PC or Browser name (e.g., My Windows PC)"
                  />
                </div>
                <div className="sm:col-span-4">
                  <select
                    value={deviceType}
                    onChange={(e) => {
                      const next = e.target.value as 'windows_agent' | 'chrome_extension'
                      setDeviceType(next)
                      if (deviceName === 'My Windows PC' || deviceName === 'My Chrome Browser' || !deviceName) {
                        setDeviceName(next === 'windows_agent' ? 'My Windows PC' : 'My Chrome Browser')
                      }
                    }}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="windows_agent">Windows Desktop Agent</option>
                    <option value="chrome_extension">Chrome Browser Extension</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" className="w-full">
                    <KeyRound className="h-4 w-4" /> Create Token
                  </Button>
                </div>
              </form>

              {freshToken && (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Step 2 — Use this token in your {freshToken.type === 'windows_agent' ? 'Windows Tracker' : 'Chrome Extension'} now:
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 overflow-x-auto rounded bg-white px-3 py-2 font-mono text-xs text-slate-900">
                      {freshToken.token}
                    </code>
                    <Button
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(freshToken.token)
                        toast('Copied token to clipboard', { variant: 'success' })
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy Token
                    </Button>
                  </div>

                  {freshToken.type === 'windows_agent' ? (
                    <div className="space-y-2 rounded-lg border border-emerald-200/80 bg-white/90 p-3">
                      <p className="text-xs font-semibold text-slate-800">
                        Start tracking your PC &amp; CLI immediately using either option:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleDownloadBatchLauncher(freshToken.token)}
                        >
                          <Download className="h-3.5 w-3.5" /> Download 1-Click Launcher (.bat)
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const cmd = `.\\windows-tracker\\dist\\MomentumTracker.exe --api-url "${apiBaseUrl}" --token "${freshToken.token}"`
                            void navigator.clipboard.writeText(cmd)
                            toast('Copied .exe launch command!', {
                              description: 'Paste and run in PowerShell from the MiniProject-1 folder.',
                              variant: 'success',
                            })
                          }}
                        >
                          <Terminal className="h-3.5 w-3.5" /> Copy .exe PowerShell Command
                        </Button>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Command: <code className="font-mono text-slate-700">.\windows-tracker\dist\MomentumTracker.exe --api-url &quot;{apiBaseUrl}&quot; --token &quot;{freshToken.token}&quot;</code>
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-900">
                      Open the <strong>Momentum Chrome Extension</strong> popup → expand <strong>Connection &amp; Device Token</strong> → set API URL to <code className="rounded bg-white px-1.5 py-0.5 font-mono">{apiBaseUrl}</code> → paste the token → click <strong>Save &amp; Connect</strong>.
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <p className="text-xs font-semibold text-slate-700">
                  Registered Trackers ({devices.length})
                </p>
                {devices.some((d) => !d.last_seen_at) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={cleaningUnused}
                    onClick={() => void handleRevokeUnusedDevices()}
                    className="text-xs text-slate-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke Never-Connected ({devices.filter((d) => !d.last_seen_at).length})
                  </Button>
                )}
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {devices.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No active tracking devices yet. Create a token above to link your Windows tracker or Chrome extension.
                  </p>
                ) : (
                  devices.map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{d.device_name}</p>
                        <p className="text-xs text-slate-500">
                          {d.device_type === 'windows_agent' ? 'Windows Agent' : 'Chrome Extension'} · Prefix{' '}
                          <code className="font-mono">{d.token_prefix}…</code> · Last seen:{' '}
                          <span className={d.last_seen_at ? 'font-semibold text-emerald-600' : 'text-amber-600'}>
                            {d.last_seen_at ? new Date(d.last_seen_at).toLocaleString() : 'Never connected yet'}
                          </span>
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => void handleRevokeDevice(d.id)}
                      >
                        Revoke
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
