import React, { useState } from 'react'
import { Download, Loader2, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Primitives'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { authApi, extractApiError } from '@/services/api'

export function SettingsPage() {
  const { profile, trackingSettings, refreshAccount, setTrackingSettingsState } = useAuth()
  const { toast } = useToast()

  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [timezone, setTimezone] = useState(profile?.timezone || 'UTC')
  const [dailyFocusMin, setDailyFocusMin] = useState(profile?.daily_focus_target_minutes || 240)
  const [workStart, setWorkStart] = useState(profile?.work_start_time || '09:00')
  const [workEnd, setWorkEnd] = useState(profile?.work_end_time || '17:30')

  const [consentGiven, setConsentGiven] = useState(trackingSettings?.consent_given ?? false)
  const [desktopEnabled, setDesktopEnabled] = useState(trackingSettings?.desktop_tracking_enabled ?? true)
  const [browserEnabled, setBrowserEnabled] = useState(trackingSettings?.browser_tracking_enabled ?? true)
  const [idleSec, setIdleSec] = useState(trackingSettings?.idle_threshold_seconds ?? 300)
  const [pollSec, setPollSec] = useState(trackingSettings?.poll_interval_seconds ?? 3)

  const [savingProfile, setSavingProfile] = useState(false)
  const [savingTracking, setSavingTracking] = useState(false)
  const [exporting, setExporting] = useState(false)

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    try {
      await authApi.updateProfile({
        full_name: fullName.trim(),
        timezone: timezone.trim() || 'UTC',
        daily_focus_target_minutes: Number(dailyFocusMin),
        work_start_time: workStart,
        work_end_time: workEnd,
      })
      await refreshAccount()
      toast('Profile settings saved', { variant: 'success' })
    } catch (err) {
      toast('Could not save profile', { description: extractApiError(err), variant: 'error' })
    } finally {
      setSavingProfile(false)
    }
  }

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingTracking(true)
    try {
      const updated = await authApi.updateTrackingSettings({
        consent_given: consentGiven,
        tracking_status: consentGiven ? 'active' : 'stopped',
        desktop_tracking_enabled: desktopEnabled,
        browser_tracking_enabled: browserEnabled,
        idle_threshold_seconds: Number(idleSec),
        poll_interval_seconds: Number(pollSec),
      })
      setTrackingSettingsState(updated)
      toast('Tracking & privacy preferences updated', { variant: 'success' })
    } catch (err) {
      toast('Could not update tracking settings', { description: extractApiError(err), variant: 'error' })
    } finally {
      setSavingTracking(false)
    }
  }

  const handleExport = async () => {
    setExporting(true)
    try {
      const payload = await authApi.exportData()
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `momentum-export-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      toast('Workspace data exported as JSON', { variant: 'success' })
    } catch (err) {
      toast('Export failed', { description: extractApiError(err), variant: 'error' })
    } finally {
      setExporting(false)
    }
  }

  const handleDeleteData = async (scope: 'activities' | 'all') => {
    const confirmed = window.confirm(
      scope === 'activities'
        ? 'Delete all recorded activity logs, daily summaries, and AI insight history?'
        : 'Delete ALL workspace productivity data including goals, tasks, focus sessions, and activities?'
    )
    if (!confirmed) return
    try {
      await authApi.deleteData(scope)
      toast(scope === 'activities' ? 'Activity logs cleared' : 'All workspace data deleted', {
        variant: 'info',
      })
    } catch (err) {
      toast('Deletion failed', { description: extractApiError(err), variant: 'error' })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Settings & Privacy</h1>
        <p className="text-sm text-slate-500">
          Manage your profile, work schedule, explicit tracking consent, and full data portability.
        </p>
      </div>

      {/* Profile & Schedule */}
      <Card>
        <CardHeader>
          <CardTitle>Profile & Workday Preferences</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Timezone</label>
              <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Work Start</label>
              <Input type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Work End</label>
              <Input type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Daily Focus Target (minutes)
              </label>
              <Input
                type="number"
                min={15}
                max={960}
                value={dailyFocusMin}
                onChange={(e) => setDailyFocusMin(Number(e.target.value))}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Profile
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Tracking Consent & Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Activity Tracking Consent & Controls
          </CardTitle>
          <CardDescription>
            Window titles are never stored by default. Keystrokes, passwords, clipboard contents, and screenshots are never collected.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveTracking} className="space-y-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-indigo-600"
              />
              <span className="text-xs leading-relaxed text-slate-800">
                <strong>Explicit Activity Tracking Consent:</strong> Allow Momentum desktop and
                browser trackers to sync active app names, sanitized website domains, and idle
                timestamps to my private account.
              </span>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs font-medium">
                <span>Windows Desktop Tracking</span>
                <input
                  type="checkbox"
                  checked={desktopEnabled}
                  onChange={(e) => setDesktopEnabled(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs font-medium">
                <span>Chrome Tab Domain Tracking</span>
                <input
                  type="checkbox"
                  checked={browserEnabled}
                  onChange={(e) => setBrowserEnabled(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Idle Threshold (seconds)
                </label>
                <Input
                  type="number"
                  min={30}
                  max={3600}
                  value={idleSec}
                  onChange={(e) => setIdleSec(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Desktop Poll Interval (seconds)
                </label>
                <Input
                  type="number"
                  min={2}
                  max={30}
                  value={pollSec}
                  onChange={(e) => setPollSec(Number(e.target.value))}
                />
              </div>
            </div>

            <Button type="submit" disabled={savingTracking}>
              {savingTracking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Tracking Preferences
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Data Export & Deletion */}
      <Card className="border-rose-200/70">
        <CardHeader>
          <CardTitle>Data Portability & Deletion</CardTitle>
          <CardDescription>Export a full JSON archive or erase stored productivity history.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => void handleExport()} disabled={exporting}>
            <Download className="h-4 w-4" /> Export My Data (JSON)
          </Button>
          <Button variant="outline" className="text-rose-600 hover:bg-rose-50" onClick={() => void handleDeleteData('activities')}>
            <Trash2 className="h-4 w-4" /> Clear Activity History
          </Button>
          <Button variant="destructive" onClick={() => void handleDeleteData('all')}>
            <Trash2 className="h-4 w-4" /> Delete All Workspace Data
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
