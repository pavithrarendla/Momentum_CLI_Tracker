import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Coffee, History, Pause, Play, Square, Timer } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge, Input } from '@/components/ui/Primitives'
import { FocusSphere3D } from '@/components/three/FocusSphere3D'
import { useFocusTimer } from '@/context/FocusTimerContext'
import { focusApi, goalsApi, tasksApi } from '@/services/api'
import type { FocusSession, Goal, Task } from '@/types'
import { formatClock, formatDuration } from '@/utils/format'

export function FocusPage() {
  const {
    activeSession,
    elapsedSeconds,
    remainingSeconds,
    breakReminderActive,
    dismissBreakReminder,
    loading,
    startSession,
    pauseSession,
    resumeSession,
    stopSession,
  } = useFocusTimer()

  const [mode, setMode] = useState<'pomodoro' | 'custom'>('pomodoro')
  const [plannedMinutes, setPlannedMinutes] = useState(25)
  const [breakMinutes, setBreakMinutes] = useState(5)
  const [goalId, setGoalId] = useState('')
  const [taskId, setTaskId] = useState('')
  const [notes, setNotes] = useState('')

  const [goals, setGoals] = useState<Goal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [history, setHistory] = useState<FocusSession[]>([])

  const loadMeta = useCallback(async () => {
    try {
      const [g, t, h] = await Promise.all([
        goalsApi.list('active'),
        tasksApi.list(),
        focusApi.history(20),
      ])
      setGoals(g)
      setTasks(t.filter((x) => x.status !== 'completed'))
      setHistory(h)
    } catch {
      // ignore transient errors
    }
  }, [])

  useEffect(() => {
    void loadMeta()
  }, [loadMeta, activeSession?.id])

  const filteredTasks = goalId ? tasks.filter((t) => t.goal_id === goalId) : tasks

  const handleStart = async () => {
    await startSession({
      mode,
      planned_duration_minutes: mode === 'pomodoro' ? plannedMinutes : Number(plannedMinutes) || 30,
      break_duration_minutes: Number(breakMinutes) || 5,
      goal_id: goalId || null,
      task_id: taskId || null,
      notes,
    })
  }

  const handleFinish = async (status: 'completed' | 'cancelled') => {
    await stopSession(status, notes)
    setNotes('')
    await loadMeta()
  }

  const totalPlannedSec = (activeSession?.planned_duration_minutes || plannedMinutes) * 60
  const progressRatio = activeSession
    ? Math.min(1, elapsedSeconds / Math.max(1, totalPlannedSec))
    : 0

  const orbState = breakReminderActive
    ? 'break'
    : activeSession?.status === 'running'
      ? 'running'
      : activeSession?.status === 'paused'
        ? 'paused'
        : 'idle'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Focus Timer</h1>
        <p className="text-sm text-slate-500">
          Server-persisted Pomodoro & custom deep-work sessions linked directly to your goals and tasks.
        </p>
      </div>

      {breakReminderActive && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900">
          <div className="flex items-center gap-3">
            <Coffee className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="text-sm font-bold">Focus sprint complete — time for a break!</p>
              <p className="text-xs text-emerald-800">
                Take a {activeSession?.break_duration_minutes || 5}-minute recharge, then save this session.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={dismissBreakReminder}>
              Keep Going
            </Button>
            <Button size="sm" onClick={() => void handleFinish('completed')}>
              Complete & Save
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main 3D Kinetic Timer Card */}
        <Card className="overflow-hidden border-slate-800 bg-navy-950 text-white lg:col-span-7">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200">
              <Timer className="h-3.5 w-3.5" />
              {activeSession
                ? `${activeSession.mode === 'pomodoro' ? 'Pomodoro' : 'Custom'} · ${activeSession.status.toUpperCase()}`
                : 'Ready to Focus'}
            </div>

            {/* Live Three.js 3D Focus Orb */}
            <FocusSphere3D status={orbState} progressRatio={progressRatio} />

            {/* Clock Readouts */}
            <div className="mt-2">
              <p className="font-mono text-5xl font-bold tracking-tight text-white">
                {activeSession ? formatClock(remainingSeconds) : formatClock(plannedMinutes * 60)}
              </p>
              <p className="mt-2 text-xs text-slate-400">
                {activeSession ? (
                  <>
                    Elapsed: <strong className="text-slate-200">{formatClock(elapsedSeconds)}</strong> ·
                    Planned: <strong className="text-slate-200">{activeSession.planned_duration_minutes}m</strong>
                    {activeSession.goal_title ? ` · Goal: ${activeSession.goal_title}` : ''}
                  </>
                ) : (
                  'Persists automatically across page reloads & navigation'
                )}
              </p>
            </div>

            {/* Progress Bar */}
            <div className="mt-5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all duration-500"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>

            {/* Controls */}
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {!activeSession ? (
                <Button size="lg" onClick={() => void handleStart()} disabled={loading} className="px-8">
                  <Play className="h-4 w-4" /> Start Focus Session
                </Button>
              ) : (
                <>
                  {activeSession.status === 'running' ? (
                    <Button
                      size="lg"
                      variant="outlineDark"
                      onClick={() => void pauseSession()}
                      disabled={loading}
                    >
                      <Pause className="h-4 w-4" /> Pause
                    </Button>
                  ) : (
                    <Button size="lg" onClick={() => void resumeSession()} disabled={loading}>
                      <Play className="h-4 w-4" /> Resume
                    </Button>
                  )}
                  <Button
                    size="lg"
                    className="bg-emerald-600 text-white hover:bg-emerald-500"
                    onClick={() => void handleFinish('completed')}
                    disabled={loading}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Complete & Credit
                  </Button>
                  <Button
                    size="lg"
                    variant="destructive"
                    onClick={() => void handleFinish('cancelled')}
                    disabled={loading}
                  >
                    <Square className="h-4 w-4" /> Cancel
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Session Configuration */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Session Setup</CardTitle>
            <CardDescription>Configure duration, breaks, and goal/task linkage</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
              {(
                [
                  ['pomodoro', 'Pomodoro'],
                  ['custom', 'Custom Duration'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  disabled={Boolean(activeSession)}
                  onClick={() => {
                    setMode(m)
                    if (m === 'pomodoro') {
                      setPlannedMinutes(25)
                      setBreakMinutes(5)
                    }
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                    mode === m ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === 'pomodoro' ? (
              <div className="grid grid-cols-3 gap-2">
                {[
                  { p: 25, b: 5, label: '25 / 5m' },
                  { p: 50, b: 10, label: '50 / 10m' },
                  { p: 90, b: 15, label: '90 / 15m' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={Boolean(activeSession)}
                    onClick={() => {
                      setPlannedMinutes(preset.p)
                      setBreakMinutes(preset.b)
                    }}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      plannedMinutes === preset.p
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Minutes</label>
                  <Input
                    type="number"
                    min={1}
                    max={480}
                    disabled={Boolean(activeSession)}
                    value={plannedMinutes}
                    onChange={(e) => setPlannedMinutes(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Break (min)</label>
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    disabled={Boolean(activeSession)}
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(Number(e.target.value))}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Associate with Goal</label>
              <select
                value={goalId}
                disabled={Boolean(activeSession)}
                onChange={(e) => {
                  setGoalId(e.target.value)
                  setTaskId('')
                }}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">No specific goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Associate with Task</label>
              <select
                value={taskId}
                disabled={Boolean(activeSession)}
                onChange={(e) => setTaskId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">No specific task</option>
                {filteredTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Session Notes</label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What will you accomplish in this block?"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Session History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-600" />
            Session History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Completed and past focus sessions will appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {s.goal_title || `${s.mode === 'pomodoro' ? 'Pomodoro' : 'Custom'} Focus Session`}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(s.started_at).toLocaleString()}
                      {s.task_title ? ` · Task: ${s.task_title}` : ''}
                      {s.notes ? ` · “${s.notes}”` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Badge
                      className={
                        s.status === 'completed'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : s.status === 'cancelled'
                            ? 'border-slate-200 bg-slate-100 text-slate-600'
                            : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                      }
                    >
                      {s.status}
                    </Badge>
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {formatDuration(s.elapsed_seconds)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
