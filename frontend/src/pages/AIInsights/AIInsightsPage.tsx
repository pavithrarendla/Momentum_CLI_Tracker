import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, Input } from '@/components/ui/Primitives'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { aiApi, extractApiError } from '@/services/api'
import type { AIInsight, CategoryType } from '@/types'
import { CATEGORY_META, getBrowserTimezone } from '@/utils/format'

export function AIInsightsPage() {
  const { profile } = useAuth()
  const { toast } = useToast()
  const tz = profile?.timezone || getBrowserTimezone()

  const [activeTab, setActiveTab] = useState<'coach' | 'distractions' | 'planner'>('coach')
  const [aiStatus, setAiStatus] = useState<{
    provider: string
    model: string
    llm_configured: boolean
    daily_limit: number
    remaining_daily_requests: number
  } | null>(null)

  const [coachData, setCoachData] = useState<AIInsight | null>(null)
  const [distractionData, setDistractionData] = useState<AIInsight | null>(null)
  const [plannerData, setPlannerData] = useState<AIInsight | null>(null)
  const [loadingTab, setLoadingTab] = useState<string | null>(null)

  // Goal Planner form
  const [goalPrompt, setGoalPrompt] = useState('I want to learn Spring Boot within 30 days')
  const [timeframeDays, setTimeframeDays] = useState(30)
  const [dailyMinutes, setDailyMinutes] = useState(60)
  const [goalCategory, setGoalCategory] = useState<CategoryType>('learning')
  const [approving, setApproving] = useState(false)
  const [approvedGoalTitle, setApprovedGoalTitle] = useState<string | null>(null)

  const refreshStatus = useCallback(async () => {
    try {
      const s = await aiApi.status()
      setAiStatus(s)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  const runCoach = async (force = false) => {
    setLoadingTab('coach')
    try {
      const res = await aiApi.coach(tz, force)
      setCoachData(res)
      await refreshStatus()
    } catch (err) {
      toast('Productivity Coach failed', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoadingTab(null)
    }
  }

  const runDistractions = async (force = false) => {
    setLoadingTab('distractions')
    try {
      const res = await aiApi.distractions(tz, force)
      setDistractionData(res)
      await refreshStatus()
    } catch (err) {
      toast('Distraction Analyzer failed', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoadingTab(null)
    }
  }

  const runGoalPlanner = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoadingTab('planner')
    setApprovedGoalTitle(null)
    try {
      const res = await aiApi.planGoal({
        prompt: goalPrompt.trim(),
        timeframe_days: Number(timeframeDays),
        daily_available_minutes: Number(dailyMinutes),
        category: goalCategory,
      })
      setPlannerData(res)
      await refreshStatus()
    } catch (err) {
      toast('Goal Planner failed', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoadingTab(null)
    }
  }

  const handleApprovePlan = async () => {
    if (!plannerData) return
    const p = plannerData.payload
    const milestones: { week: number; title: string; focus_hours: number; tasks: string[] }[] =
      p.weekly_milestones || []
    const tasks = milestones.flatMap((m) =>
      (m.tasks || []).map((t) => ({
        title: `[Week ${m.week}] ${t}`,
        priority: 'medium',
        estimated_minutes: Math.max(20, Math.round((p.daily_minutes_allocation || 45) * 0.75)),
      }))
    )

    setApproving(true)
    try {
      const deadline = new Date(Date.now() + (p.timeframe_days || 30) * 86400 * 1000)
        .toISOString()
        .slice(0, 10)
      const saved = await aiApi.approveGoalPlan({
        goal_title: p.goal_title,
        goal_description: p.goal_description,
        category: p.category || goalCategory,
        target_hours: p.recommended_target_hours || 20,
        deadline,
        tasks,
      })
      setApprovedGoalTitle(saved.title)
      toast('Plan saved to Goals & Tasks!', {
        description: `Created "${saved.title}" with ${saved.tasks_total} tasks.`,
        variant: 'success',
      })
    } catch (err) {
      toast('Could not save plan', { description: extractApiError(err), variant: 'error' })
    } finally {
      setApproving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">AI Productivity Intelligence</h1>
          <p className="text-sm text-slate-500">
            Three structured AI engines grounded in your actual activity history, goals, and focus data.
          </p>
        </div>

        {aiStatus && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-indigo-200 bg-indigo-50 text-indigo-700">
              Engine: {aiStatus.llm_configured ? `${aiStatus.provider} (${aiStatus.model})` : 'Rule-Based Fallback'}
            </Badge>
            <Badge className="border-slate-200 bg-white text-slate-600">
              Quota: {aiStatus.remaining_daily_requests}/{aiStatus.daily_limit} left today
            </Badge>
          </div>
        )}
      </div>

      {/* Feature Selector Tabs */}
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ['coach', 'Personal Productivity Coach', 'Daily coaching & goal pacing', Brain],
            ['distractions', 'Smart Distraction Analyzer', 'Peak distraction windows & fixes', ShieldAlert],
            ['planner', 'Intelligent Goal Planner', 'Milestones & approval workflow', Target],
          ] as const
        ).map(([id, title, sub, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
              activeTab === id
                ? 'border-indigo-500 bg-indigo-50/70 shadow-sm'
                : 'border-slate-200 bg-white hover:border-indigo-200'
            }`}
          >
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                activeTab === id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">{title}</p>
              <p className="text-xs text-slate-500">{sub}</p>
            </div>
          </button>
        ))}
      </div>

      {/* =====================================================================
          FEATURE 1: PERSONAL PRODUCTIVITY COACH
      ===================================================================== */}
      {activeTab === 'coach' && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Personal Productivity Coach</CardTitle>
              <CardDescription>
                Analyzes your activity history, goal progress, focus sessions, and daily balance.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void runCoach(false)} disabled={loadingTab === 'coach'}>
                {loadingTab === 'coach' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Generate Coaching
              </Button>
              {coachData && (
                <Button variant="outline" onClick={() => void runCoach(true)} disabled={loadingTab === 'coach'}>
                  <RefreshCw className="h-4 w-4" /> Refresh
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {!coachData ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center">
                <Brain className="mx-auto h-9 w-9 text-indigo-400" />
                <p className="mt-3 text-sm font-semibold text-slate-900">Ready to analyze your week</p>
                <p className="mt-1 text-xs text-slate-500">
                  Only aggregated categories, durations, and goal targets are analyzed — never private page text.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                      Daily Productivity Summary
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {coachData.used_fallback ? 'Rule-Based Engine' : `${coachData.provider} · ${coachData.model}`}
                      {coachData.cached ? ' · Cached' : ''}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-800">{coachData.payload.summary}</p>
                  <p className="mt-2 text-xs font-semibold text-indigo-800">
                    {coachData.payload.productivity_score_assessment}
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    { title: 'Personalized Recommendations', items: coachData.payload.recommendations || [] },
                    { title: 'Goal-Related Suggestions', items: coachData.payload.goal_suggestions || [] },
                    { title: 'Areas Requiring Improvement', items: coachData.payload.areas_for_improvement || [] },
                    { title: 'Practical Next Steps', items: coachData.payload.next_steps || [] },
                  ].map((section) => (
                    <div key={section.title} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        {section.title}
                      </h4>
                      <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                        {section.items.map((txt: string, i: number) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                            <span>{txt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* =====================================================================
          FEATURE 2: SMART DISTRACTION ANALYZER
      ===================================================================== */}
      {activeTab === 'distractions' && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Smart Distraction Analyzer</CardTitle>
              <CardDescription>
                Identifies recurring distractions, high-distraction windows, context switches, and focus interruptions.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void runDistractions(false)} disabled={loadingTab === 'distractions'}>
                {loadingTab === 'distractions' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                Analyze Patterns
              </Button>
              {distractionData && (
                <Button
                  variant="outline"
                  onClick={() => void runDistractions(true)}
                  disabled={loadingTab === 'distractions'}
                >
                  <RefreshCw className="h-4 w-4" /> Refresh
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {!distractionData ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center">
                <AlertCircle className="mx-auto h-9 w-9 text-rose-400" />
                <p className="mt-3 text-sm font-semibold text-slate-900">Detect distraction triggers constructively</p>
                <p className="mt-1 text-xs text-slate-500">
                  Run the analyzer to uncover peak distraction time blocks and practical mitigation steps.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                  <p className="text-sm leading-relaxed text-slate-800">{distractionData.payload.summary}</p>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-lg bg-white p-3 shadow-sm">
                      <p className="font-display text-xl font-bold text-slate-900">
                        {distractionData.payload.context_switches_count}
                      </p>
                      <p className="text-[11px] text-slate-500">Rapid Switches</p>
                    </div>
                    <div className="rounded-lg bg-white p-3 shadow-sm">
                      <p className="font-display text-xl font-bold text-slate-900">
                        {distractionData.payload.long_idle_periods_count}
                      </p>
                      <p className="text-[11px] text-slate-500">Long Idle (&gt;15m)</p>
                    </div>
                    <div className="rounded-lg bg-white p-3 shadow-sm">
                      <p className="font-display text-xl font-bold text-slate-900">
                        {distractionData.payload.focus_interruptions_count}
                      </p>
                      <p className="text-[11px] text-slate-500">Focus Interruptions</p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      High-Distraction Time Windows
                    </h4>
                    {(distractionData.payload.high_distraction_periods || []).length === 0 ? (
                      <p className="mt-3 text-xs text-slate-500">No high-distraction periods detected.</p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {(distractionData.payload.high_distraction_periods || []).map((w: any, i: number) => (
                          <div key={i} className="flex items-center justify-between rounded-lg bg-rose-50/70 px-3 py-2 text-xs">
                            <span className="font-semibold text-rose-900">{w.time_window}</span>
                            <span className="font-mono text-rose-700">{w.distracting_minutes}m</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Practical Recommendations
                    </h4>
                    <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                      {(distractionData.payload.practical_recommendations || []).map((rec: string, i: number) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* =====================================================================
          FEATURE 3: INTELLIGENT GOAL PLANNER (Review & Approve Workflow)
      ===================================================================== */}
      {activeTab === 'planner' && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Intelligent Goal Planner</CardTitle>
              <CardDescription>
                Describe what you want to achieve. Review the generated milestones and tasks before approving them into your workspace.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={runGoalPlanner} className="grid gap-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Your Goal</label>
                  <Input
                    required
                    value={goalPrompt}
                    onChange={(e) => setGoalPrompt(e.target.value)}
                    placeholder="e.g., I want to learn Spring Boot within 30 days"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Days</label>
                  <Input
                    type="number"
                    min={7}
                    max={365}
                    value={timeframeDays}
                    onChange={(e) => setTimeframeDays(Number(e.target.value))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Daily Min</label>
                  <Input
                    type="number"
                    min={15}
                    max={360}
                    value={dailyMinutes}
                    onChange={(e) => setDailyMinutes(Number(e.target.value))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={goalCategory}
                    onChange={(e) => setGoalCategory(e.target.value as CategoryType)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    {Object.entries(CATEGORY_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-12">
                  <Button type="submit" disabled={loadingTab === 'planner'}>
                    {loadingTab === 'planner' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Generate Structured Plan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {plannerData && (
            <Card className="border-indigo-200 shadow-md">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>{plannerData.payload.goal_title}</CardTitle>
                  <CardDescription>
                    Target: {plannerData.payload.recommended_target_hours}h ·{' '}
                    {plannerData.payload.daily_minutes_allocation} min/day ·{' '}
                    {plannerData.payload.timeframe_days} days
                  </CardDescription>
                </div>
                {approvedGoalTitle ? (
                  <Badge className="border-emerald-200 bg-emerald-50 px-3 py-1 text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Saved to My Goals & Tasks
                  </Badge>
                ) : (
                  <Button onClick={() => void handleApprovePlan()} disabled={approving}>
                    {approving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Approve & Save Goal + Tasks
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="rounded-lg bg-indigo-50/70 p-3.5 text-xs leading-relaxed text-indigo-950">
                  {plannerData.payload.schedule_advice}
                </p>

                <div className="grid gap-4 md:grid-cols-2">
                  {(plannerData.payload.weekly_milestones || []).map((m: any) => (
                    <div key={m.week} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-slate-900">{m.title}</h4>
                        <span className="font-mono text-xs font-semibold text-indigo-600">
                          {m.focus_hours}h
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600">
                        {(m.tasks || []).map((t: string, idx: number) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
