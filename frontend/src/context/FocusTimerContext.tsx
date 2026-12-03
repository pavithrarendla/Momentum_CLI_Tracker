import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { focusApi, extractApiError } from '@/services/api'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import type { FocusSession } from '@/types'

interface FocusTimerContextValue {
  activeSession: FocusSession | null
  elapsedSeconds: number
  remainingSeconds: number
  breakReminderActive: boolean
  dismissBreakReminder: () => void
  loading: boolean
  refreshActive: () => Promise<void>
  startSession: (payload: {
    mode: 'pomodoro' | 'custom'
    planned_duration_minutes: number
    break_duration_minutes?: number
    goal_id?: string | null
    task_id?: string | null
    notes?: string
  }) => Promise<FocusSession>
  pauseSession: () => Promise<void>
  resumeSession: () => Promise<void>
  stopSession: (status?: 'completed' | 'cancelled', notes?: string) => Promise<void>
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null)

export function FocusTimerProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth()
  const { toast } = useToast()
  const [activeSession, setActiveSession] = useState<FocusSession | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [breakReminderActive, setBreakReminderActive] = useState(false)
  const [loading, setLoading] = useState(false)

  const syncClocksFromSession = useCallback((session: FocusSession | null) => {
    if (!session) {
      setElapsedSeconds(0)
      setRemainingSeconds(0)
      return
    }
    const planned = session.planned_duration_minutes * 60
    const startedMs = new Date(session.started_at).getTime()
    const pausedSec = session.total_paused_seconds || 0

    let elapsed = session.elapsed_seconds
    if (session.status === 'running') {
      elapsed = Math.max(0, Math.floor((Date.now() - startedMs) / 1000) - pausedSec)
    } else if (session.status === 'paused' && session.paused_at) {
      elapsed = Math.max(
        0,
        Math.floor((new Date(session.paused_at).getTime() - startedMs) / 1000) - pausedSec
      )
    }
    setElapsedSeconds(elapsed)
    setRemainingSeconds(Math.max(0, planned - elapsed))
  }, [])

  const refreshActive = useCallback(async () => {
    if (!isAuthenticated) {
      setActiveSession(null)
      syncClocksFromSession(null)
      return
    }
    try {
      const active = await focusApi.getActive()
      setActiveSession(active)
      syncClocksFromSession(active)
    } catch {
      // Keep UI resilient
    }
  }, [isAuthenticated, syncClocksFromSession])

  useEffect(() => {
    void refreshActive()
  }, [refreshActive])

  // Tick every second accurately using wall-clock timestamp so tab throttling/reload stays exact
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'running') return
    const timer = window.setInterval(() => {
      const planned = activeSession.planned_duration_minutes * 60
      const startedMs = new Date(activeSession.started_at).getTime()
      const elapsed = Math.max(
        0,
        Math.floor((Date.now() - startedMs) / 1000) - (activeSession.total_paused_seconds || 0)
      )
      const remaining = Math.max(0, planned - elapsed)
      setElapsedSeconds(elapsed)
      setRemainingSeconds(remaining)
      if (remaining === 0 && planned > 0 && !breakReminderActive) {
        setBreakReminderActive(true)
        toast('Focus target reached!', {
          description: `Great work! Take a ${activeSession.break_duration_minutes}-minute break or finish your session.`,
          variant: 'success',
        })
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [activeSession, breakReminderActive, toast])

  const startSession = useCallback(
    async (payload: {
      mode: 'pomodoro' | 'custom'
      planned_duration_minutes: number
      break_duration_minutes?: number
      goal_id?: string | null
      task_id?: string | null
      notes?: string
    }) => {
      setLoading(true)
      try {
        setBreakReminderActive(false)
        const session = await focusApi.start(payload)
        setActiveSession(session)
        syncClocksFromSession(session)
        toast('Focus session started', {
          description: `${session.planned_duration_minutes}m ${session.mode} timer running.`,
          variant: 'success',
        })
        return session
      } catch (err) {
        toast('Could not start session', {
          description: extractApiError(err),
          variant: 'error',
        })
        throw err
      } finally {
        setLoading(false)
      }
    },
    [syncClocksFromSession, toast]
  )

  const pauseSession = useCallback(async () => {
    if (!activeSession) return
    setLoading(true)
    try {
      const updated = await focusApi.pause(activeSession.id)
      setActiveSession(updated)
      syncClocksFromSession(updated)
    } finally {
      setLoading(false)
    }
  }, [activeSession, syncClocksFromSession])

  const resumeSession = useCallback(async () => {
    if (!activeSession) return
    setLoading(true)
    try {
      const updated = await focusApi.resume(activeSession.id)
      setActiveSession(updated)
      syncClocksFromSession(updated)
    } finally {
      setLoading(false)
    }
  }, [activeSession, syncClocksFromSession])

  const stopSession = useCallback(
    async (status: 'completed' | 'cancelled' = 'completed', notes?: string) => {
      if (!activeSession) return
      setLoading(true)
      try {
        await focusApi.stop(activeSession.id, status, notes)
        setActiveSession(null)
        syncClocksFromSession(null)
        setBreakReminderActive(false)
        toast(status === 'completed' ? 'Focus session saved' : 'Focus session cancelled', {
          variant: status === 'completed' ? 'success' : 'info',
        })
      } finally {
        setLoading(false)
      }
    },
    [activeSession, syncClocksFromSession, toast]
  )

  return (
    <FocusTimerContext.Provider
      value={{
        activeSession,
        elapsedSeconds,
        remainingSeconds,
        breakReminderActive,
        dismissBreakReminder: () => setBreakReminderActive(false),
        loading,
        refreshActive,
        startSession,
        pauseSession,
        resumeSession,
        stopSession,
      }}
    >
      {children}
    </FocusTimerContext.Provider>
  )
}

export function useFocusTimer() {
  const ctx = useContext(FocusTimerContext)
  if (!ctx) throw new Error('useFocusTimer must be used inside FocusTimerProvider')
  return ctx
}
