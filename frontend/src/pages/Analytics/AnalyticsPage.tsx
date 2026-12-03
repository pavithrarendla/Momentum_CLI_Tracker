import React, { useCallback, useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BarChart3, Calendar, Chrome, Cpu, RefreshCw } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input, Progress, Skeleton } from '@/components/ui/Primitives'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { analyticsApi, extractApiError } from '@/services/api'
import type { AnalyticsReport } from '@/types'
import { CATEGORY_META, formatDuration, getBrowserTimezone } from '@/utils/format'

export function AnalyticsPage() {
  const { profile } = useAuth()
  const { toast } = useToast()

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [report, setReport] = useState<AnalyticsReport | null>(null)
  const [loading, setLoading] = useState(true)

  const tz = profile?.timezone || getBrowserTimezone()

  const loadReport = useCallback(async () => {
    setLoading(true)
    try {
      const data = await analyticsApi.report({
        period,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        tz,
      })
      setReport(data)
    } catch (err) {
      toast('Failed to load analytics report', { description: extractApiError(err), variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [endDate, period, startDate, toast, tz])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  const trendData = (report?.trends || []).map((t) => ({
    date: t.date.slice(5),
    Productive: Math.round(t.productive_seconds / 60),
    Distracting: Math.round(t.distracting_seconds / 60),
    Neutral: Math.round((t.neutral_seconds + t.communication_seconds) / 60),
    Idle: Math.round(t.idle_seconds / 60),
  }))

  const pieData = (report?.category_breakdown || []).map((c) => ({
    name: CATEGORY_META[c.category]?.label || c.category,
    value: Math.max(1, Math.round(c.seconds / 60)),
    color: CATEGORY_META[c.category]?.color || '#64748B',
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Analytics & Reports</h1>
          <p className="text-sm text-slate-500">
            Timezone-consistent ({tz}), non-overlapping productivity metrics across apps, websites, idle time, and goals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-1">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPeriod(p)
                  setStartDate('')
                  setEndDate('')
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                  period === p ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={() => void loadReport()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Date Range Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Calendar className="h-4 w-4 text-indigo-600" />
            Custom Date Filter:
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">Start Date</label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 w-40 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">End Date</label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 w-40 text-xs"
            />
          </div>
          {(startDate || endDate) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setStartDate('')
                setEndDate('')
              }}
            >
              Reset Dates
            </Button>
          )}
          {report && (
            <span className="ml-auto font-mono text-xs text-slate-500">
              Showing {report.start_date} → {report.end_date}
            </span>
          )}
        </CardContent>
      </Card>

      {loading && !report ? (
        <div className="grid gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-28" />
          ))}
        </div>
      ) : report ? (
        <>
          {/* KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total Active Time', value: formatDuration(report.total_active_seconds), sub: `Score: ${report.productivity_score}/100` },
              { label: 'Productive Time', value: formatDuration(report.productive_seconds), sub: 'Dev + Productive + Learning' },
              { label: 'Distracting Time', value: formatDuration(report.distracting_seconds), sub: 'Tracked across apps & tabs' },
              { label: 'Idle Time', value: formatDuration(report.idle_seconds), sub: `${report.focus_stats.completed_sessions} focus sessions` },
            ].map((kpi) => (
              <Card key={kpi.label}>
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  <p className="mt-2 font-display text-2xl font-bold text-slate-900">{kpi.value}</p>
                  <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Charts Row 1 */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Productive vs. Distracting & Idle Breakdown</CardTitle>
                <CardDescription>Minutes per day across selected period</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit="m" />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Productive" stackId="a" fill="#6366F1" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Neutral" stackId="a" fill="#94A3B8" />
                    <Bar dataKey="Distracting" stackId="a" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Category Share</CardTitle>
                <CardDescription>Distribution across all 6 categories</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {pieData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No active time logged in this range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        {pieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => `${val} min`} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Hourly Distraction & Activity Analysis */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-indigo-600" />
                Hourly Active vs. Distracting Pattern ({tz})
              </CardTitle>
              <CardDescription>Spot high-focus hours and recurring distraction periods</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.hourly_distraction}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} interval={1} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit="m" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="active_minutes" name="Active Min" fill="#38BDF8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="distracting_minutes" name="Distracting Min" fill="#F43F5E" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Top Apps & Top Websites */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-indigo-600" />
                  Most-Used Desktop Applications
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {report.top_apps.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">No desktop application logs in this range.</p>
                ) : (
                  report.top_apps.map((app) => {
                    const pct = Math.round((app.seconds / Math.max(1, report.top_apps[0].seconds)) * 100)
                    return (
                      <div key={app.name}>
                        <div className="flex justify-between text-xs font-medium">
                          <span className="text-slate-800">{app.name}</span>
                          <span className="font-mono text-slate-600">{formatDuration(app.seconds)}</span>
                        </div>
                        <Progress
                          value={pct}
                          barColor={CATEGORY_META[app.category]?.color || '#6366F1'}
                          className="mt-1.5"
                        />
                      </div>
                    )
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Chrome className="h-4 w-4 text-sky-600" />
                  Most-Visited Websites (Active Tabs Only)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {report.top_websites.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">No browser tab logs in this range.</p>
                ) : (
                  report.top_websites.map((site) => {
                    const pct = Math.round((site.seconds / Math.max(1, report.top_websites[0].seconds)) * 100)
                    return (
                      <div key={site.name}>
                        <div className="flex justify-between text-xs font-medium">
                          <span className="font-mono text-slate-800">{site.name}</span>
                          <span className="font-mono text-slate-600">{formatDuration(site.seconds)}</span>
                        </div>
                        <Progress
                          value={pct}
                          barColor={CATEGORY_META[site.category]?.color || '#0EA5E9'}
                          className="mt-1.5"
                        />
                      </div>
                    )
                  })
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  )
}
