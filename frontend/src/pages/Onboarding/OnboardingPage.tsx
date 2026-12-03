import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Chrome,
  Clock,
  Copy,
  Cpu,
  Loader2,
  ShieldCheck,
  Target,
} from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Primitives'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { authApi, extractApiError } from '@/services/api'
import { getBrowserTimezone } from '@/utils/format'

export function OnboardingPage() {
  const { profile, refreshAccount } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [step, setStep] = useState(1)
  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [timezone, setTimezone] = useState(profile?.timezone || getBrowserTimezone())
  const [workStart, setWorkStart] = useState(profile?.work_start_time || '09:00')
  const [workEnd, setWorkEnd] = useState(profile?.work_end_time || '17:30')
  const [dailyFocusMinutes, setDailyFocusMinutes] = useState(profile?.daily_focus_target_minutes || 240)
  const [goalTitle, setGoalTitle] = useState('')
  const [goalHours, setGoalHours] = useState(25)

  const [desktopEnabled, setDesktopEnabled] = useState(true)
  const [browserEnabled, setBrowserEnabled] = useState(true)
  const [idleThresholdSec, setIdleThresholdSec] = useState(300)
  const [consentGiven, setConsentGiven] = useState(false)

  const [generatedToken, setGeneratedToken] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleGenerateStarterToken = async (deviceType: 'windows_agent' | 'chrome_extension') => {
    try {
      const dev = await authApi.createDevice({
        device_name: deviceType === 'windows_agent' ? 'My Windows PC' : 'My Chrome Browser',
        device_type: deviceType,
        os_info: navigator.platform || 'Windows',
      })
      if (dev.raw_token) {
        setGeneratedToken(dev.raw_token)
        toast('Device token generated', {
          description: 'Copy and save this token now — it is shown once.',
          variant: 'success',
        })
      }
    } catch (err) {
      toast('Could not generate token', { description: extractApiError(err), variant: 'error' })
    }
  }

  const handleComplete = async () => {
    setSaving(true)
    try {
      await authApi.completeOnboarding({
        full_name: fullName.trim() || undefined,
        timezone,
        work_start_time: workStart,
        work_end_time: workEnd,
        daily_focus_target_minutes: Number(dailyFocusMinutes),
        desktop_tracking_enabled: desktopEnabled,
        browser_tracking_enabled: browserEnabled,
        idle_threshold_seconds: Number(idleThresholdSec),
        consent_given: consentGiven,
        initial_goal_title: goalTitle.trim() || undefined,
        initial_goal_target_hours: Number(goalHours) || 20,
      })
      await refreshAccount()
      toast('Workspace ready!', {
        description: consentGiven
          ? 'Automatic tracking is active and can be paused anytime.'
          : 'Tracking starts paused until you grant consent in Settings.',
        variant: 'success',
      })
      navigate('/dashboard', { replace: true })
    } catch (err) {
      toast('Could not save onboarding', { description: extractApiError(err), variant: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const stepsMeta = [
    { num: 1, title: 'Schedule & Focus', icon: Clock },
    { num: 2, title: 'First Goal', icon: Target },
    { num: 3, title: 'Tracking & Consent', icon: ShieldCheck },
    { num: 4, title: 'Install Trackers', icon: Cpu },
  ]

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <BrandLogo />
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Step {step} of 4
          </span>
        </div>

        {/* Step Indicator */}
        <div className="mb-8 grid grid-cols-4 gap-2">
          {stepsMeta.map((s) => {
            const active = s.num === step
            const done = s.num < step
            return (
              <div
                key={s.num}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                    : done
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-400'
                }`}
              >
                <s.icon className="h-4 w-4 shrink-0" />
                <span className="hidden truncate sm:inline">{s.title}</span>
              </div>
            )
          })}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Configure your workday & focus target
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Momentum aligns analytics and AI coaching to your local schedule.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Your name</label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Rivera" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Timezone</label>
                  <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Preferred work start</label>
                  <Input type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Preferred work end</label>
                  <Input type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Daily focus target: <span className="text-indigo-600">{dailyFocusMinutes} minutes ({(dailyFocusMinutes / 60).toFixed(1)}h)</span>
                </label>
                <input
                  type="range"
                  min={30}
                  max={600}
                  step={15}
                  value={dailyFocusMinutes}
                  onChange={(e) => setDailyFocusMinutes(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Set your first productivity goal
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Optional — you can also add goals or generate AI goal plans later.
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Goal title</label>
                <Input
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g., Master FastAPI & Distributed Systems"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Target hours</label>
                <Input
                  type="number"
                  min={1}
                  max={1000}
                  value={goalHours}
                  onChange={(e) => setGoalHours(Number(e.target.value))}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Activity tracking preferences & explicit consent
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Momentum is privacy-first. We only record active app names, website domains (never
                  full URLs), idle status, and durations — never keystrokes, passwords, or screenshots.
                </p>
              </div>

              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Enable Windows desktop tracking</p>
                    <p className="text-xs text-slate-500">Tracks active foreground process names and system idle time.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={desktopEnabled}
                    onChange={(e) => setDesktopEnabled(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Enable Chrome browser tab tracking</p>
                    <p className="text-xs text-slate-500">Tracks active foreground tab domain only — never background tabs or page content.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={browserEnabled}
                    onChange={(e) => setBrowserEnabled(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Idle-time threshold: <span className="text-indigo-600">{Math.round(idleThresholdSec / 60)} minutes</span>
                </label>
                <select
                  value={idleThresholdSec}
                  onChange={(e) => setIdleThresholdSec(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value={120}>2 minutes</option>
                  <option value={180}>3 minutes</option>
                  <option value={300}>5 minutes (Recommended)</option>
                  <option value={600}>10 minutes</option>
                  <option value={900}>15 minutes</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-indigo-200 bg-indigo-50/60 p-4">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600"
                />
                <span className="text-xs leading-relaxed text-slate-800">
                  <strong>Explicit Consent:</strong> I consent to Momentum recording my active
                  application names, website domains, and idle intervals for my personal productivity
                  analytics. I understand I can pause, stop, export, or delete this data anytime.
                </span>
              </label>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Install the Windows Agent & Chrome Extension
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Connect local trackers now or anytime later from the Activity Tracking page.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <Cpu className="h-4 w-4 text-indigo-600" />
                    Windows Desktop Agent
                  </div>
                  <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs text-slate-600">
                    <li>Run <code className="font-mono">windows-tracker/dist/MomentumTracker.exe</code> (or Python CLI).</li>
                    <li>Paste your device token & API URL into the local tray window.</li>
                    <li>Use Start, Pause, Resume, or Stop anytime from the tray.</li>
                  </ol>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={() => void handleGenerateStarterToken('windows_agent')}
                  >
                    Generate Windows Token
                  </Button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <Chrome className="h-4 w-4 text-sky-600" />
                    Chrome MV3 Extension
                  </div>
                  <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs text-slate-600">
                    <li>Open <code className="font-mono">chrome://extensions</code> & enable Developer Mode.</li>
                    <li>Click <strong>Load unpacked</strong> and select the <code className="font-mono">chrome-extension/</code> folder.</li>
                    <li>Open the popup, paste your token, and click Connect.</li>
                  </ol>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={() => void handleGenerateStarterToken('chrome_extension')}
                  >
                    Generate Chrome Token
                  </Button>
                </div>
              </div>

              {generatedToken && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-xs font-semibold text-emerald-800">
                    New Device Token (copy now — stored only as a SHA-256 hash on the server):
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="flex-1 overflow-x-auto rounded bg-white px-3 py-1.5 font-mono text-xs text-slate-800">
                      {generatedToken}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(generatedToken)
                        toast('Token copied to clipboard', { variant: 'success' })
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
            {step > 1 ? (
              <Button variant="outline" onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <Button onClick={() => setStep((s) => s + 1)}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={() => void handleComplete()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Launch Dashboard
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
