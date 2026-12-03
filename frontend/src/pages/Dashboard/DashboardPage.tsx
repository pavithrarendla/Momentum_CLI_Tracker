import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Coffee,
  Flame,
  RefreshCw,
  Sparkles,
  Target,
  Timer,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, Progress, Skeleton } from '@/components/ui/Primitives'
import { useAuth } from '@/context/AuthContext'
import { analyticsApi, extractApiError } from '@/services/api'
import type { DashboardSummary } from '@/types'
import { CATEGORY_META, formatDuration, formatTimeShort, getBrowserTimezone } from '@/utils/format'

export function DashboardPage() {
  const { profile } = useAuth()
  const [data, setData] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const tz = profile?.timezone || getBrowserTimezone()

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const summary = await analyticsApi.dashboard(tz)
      setData(summary)
    } catch (err) {
      setError(extractApiError(err, 'Unable to load dashboard metrics'))
    } finally {
      setLoading(false)
    }
  }, [tz])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  const greeting = (() => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 18) return 'Good afternoon'
    return 'Good evening'
  })()

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-28" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-80 lg:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <Card className="p-8 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Unable to load dashboard</h2>
        <p className="mt-1 text-sm text-slate-500">{error}</p>
        <Button className="mt-4" onClick={() => void loadDashboard()}>
          <RefreshCw className="h-4 w-4" /> Retry
        </Button>
      </Card>
    )
  }

  if (!data) return null

  const chartData = data.weekly_trend.map((p) => ({
    date: p.date.slice(5),
    Productive: Math.round(p.productive_seconds / 60),
    Distracting: Math.round(p.distracting_seconds / 60),
  }))

  const hasAnyActivity =
    data.total_active_seconds > 0 ||
    data.recent_activities.length > 0 ||
    data.focus_stats.total_sessions > 0

  return (
    <div className="space-y-6">
      {/* A. Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-950 via-navy-900 to-indigo-950 p-6 text-white shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-indigo-500/20 blur-2xl" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-indigo-300">{todayFormatted}</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {greeting}, {profile?.full_name || 'there'}
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Daily focus target: <strong className="text-white">{data.daily_focus_target_minutes} min</strong> ·
              Connected trackers: <strong className="text-white">{data.connected_devices_count}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                data.tracking_status === 'active'
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  data.tracking_status === 'active' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              Tracking: {data.tracking_status.toUpperCase()}
            </span>
            <Link to="/dashboard/focus">
              <Button size="sm" className="bg-indigo-600 text-white hover:bg-indigo-500">
                <Timer className="h-4 w-4" /> Start Focus
              </Button>
            </Link>
            <Button
              size="icon"
              variant="outlineDark"
              onClick={() => void loadDashboard()}
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </div>

      {/* Empty-Account Onboarding Callout (Real data only — zero hardcoded dummy numbers) */}
      {!hasAnyActivity && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-indigo-950">
                Your workspace is ready — start recording real productivity data
              </p>
              <p className="mt-1 text-xs leading-relaxed text-indigo-900/80">
                Momentum displays only real tracked activity and focus sessions. Connect the Windows
                Activity Agent or Chrome Extension on the Activity Tracking page, or start a Focus
                Timer sprint now.
              </p>
            </div>
            <div className="flex gap-2">
              <Link to="/dashboard/activity">
                <Button size="sm" variant="outline">
                  Connect Trackers
                </Button>
              </Link>
              <Link to="/dashboard/focus">
                <Button size="sm">Launch Focus Timer</Button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* B. Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: 'Total Active Time',
            value: formatDuration(data.total_active_seconds),
            sub: `Score: ${data.productivity_score}/100`,
            icon: Clock,
            color: 'text-indigo-600 bg-indigo-50',
          },
          {
            label: 'Productive Time',
            value: formatDuration(data.productive_seconds),
            sub: 'Dev, Productive & Learning',
            icon: Flame,
            color: 'text-emerald-600 bg-emerald-50',
          },
          {
            label: 'Distracting Time',
            value: formatDuration(data.distracting_seconds),
            sub: 'Customizable in Rules',
            icon: AlertTriangle,
            color: 'text-rose-600 bg-rose-50',
          },
          {
            label: 'Idle Time',
            value: formatDuration(data.idle_seconds),
            sub: 'Excluded from active total',
            icon: Coffee,
            color: 'text-slate-600 bg-slate-100',
          },
          {
            label: 'Completed Goals',
            value: String(data.completed_goals_count),
            sub: `${data.active_goals_count} active in progress`,
            icon: CheckCircle2,
            color: 'text-sky-600 bg-sky-50',
          },
        ].map((card) => (
          <Card key={card.label}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">{card.label}</p>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.color}`}>
                  <card.icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 font-display text-2xl font-bold text-slate-900">{card.value}</p>
              <p className="mt-1 text-[11px] text-slate-500">{card.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* D. Productivity Chart & G. AI Insights Preview */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>7-Day Productivity Trend</CardTitle>
              <CardDescription>
                Productive vs. distracting minutes (non-overlapping intervals)
              </CardDescription>
            </div>
            <Link to="/dashboard/analytics" className="text-xs font-semibold text-indigo-600 hover:underline">
              Full Analytics →
            </Link>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="prodGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="distGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#F43F5E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit="m" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="Productive"
                  stroke="#6366F1"
                  strokeWidth={2}
                  fill="url(#prodGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="Distracting"
                  stroke="#F43F5E"
                  strokeWidth={2}
                  fill="url(#distGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* AI Insights Preview + Focus Stats */}
        <div className="flex flex-col gap-6">
          <Card className="border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/40">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-indigo-600" />
                  AI Coach Preview
                </CardTitle>
                <Sparkles className="h-4 w-4 text-indigo-400" />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-600">
                {data.latest_ai_summary ||
                  'Run your Personal Productivity Coach or Smart Distraction Analyzer to generate actionable insights grounded in your tracked sessions.'}
              </p>
              <Link to="/dashboard/ai" className="block">
                <Button size="sm" className="w-full">
                  Open AI Coach <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* F. Focus Sessions Stats */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-indigo-600" />
                Focus Sessions
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-display text-lg font-bold text-slate-900">
                  {data.focus_stats.completed_sessions}
                </p>
                <p className="text-[11px] text-slate-500">Completed</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-display text-lg font-bold text-slate-900">
                  {formatDuration(data.focus_stats.average_session_seconds)}
                </p>
                <p className="text-[11px] text-slate-500">Average</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-display text-lg font-bold text-slate-900">
                  {formatDuration(data.focus_stats.longest_session_seconds)}
                </p>
                <p className="text-[11px] text-slate-500">Longest</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* C. Activity Timeline & E. Goal Progress */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-600" />
                Recent Activity Timeline
              </CardTitle>
              <CardDescription>Desktop apps, active browser domains, and manual logs</CardDescription>
            </div>
            <Link to="/dashboard/activity" className="text-xs font-semibold text-indigo-600 hover:underline">
              Manage →
            </Link>
          </CardHeader>
          <CardContent>
            {data.recent_activities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No activity logs recorded yet. Connect the Windows tracker or Chrome extension, or log a manual session.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recent_activities.slice(0, 8).map((item) => {
                  const meta = CATEGORY_META[item.category] || CATEGORY_META.neutral
                  return (
                    <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {item.is_idle ? 'System Idle' : item.domain || item.app_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatTimeShort(item.start_time)} – {formatTimeShort(item.end_time)} ·{' '}
                          {item.source.replace('_', ' ')}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge className={`${meta.bg} ${meta.text} ${meta.border}`}>
                          {item.is_idle ? 'Idle' : meta.label}
                        </Badge>
                        <span className="w-14 text-right font-mono text-xs font-semibold text-slate-700">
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

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-4 w-4 text-indigo-600" />
                Goal Progress
              </CardTitle>
              <CardDescription>Hours logged across your active targets</CardDescription>
            </div>
            <Link to="/dashboard/goals" className="text-xs font-semibold text-indigo-600 hover:underline">
              View All →
            </Link>
          </CardHeader>
          <CardContent>
            {data.goals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center">
                <p className="text-xs text-slate-500">You haven&apos;t created any goals yet.</p>
                <Link to="/dashboard/goals" className="mt-3 inline-block">
                  <Button size="sm">Create Your First Goal</Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {data.goals.slice(0, 5).map((g) => (
                  <div key={g.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{g.title}</p>
                      <span className="font-mono text-xs font-semibold text-indigo-600">
                        {g.progress_percent}%
                      </span>
                    </div>
                    <div className="mt-2">
                      <Progress value={g.progress_percent} barColor={g.color} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {g.completed_hours}h / {g.target_hours}h completed
                      </span>
                      <span>
                        {g.tasks_completed}/{g.tasks_total} tasks done
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
