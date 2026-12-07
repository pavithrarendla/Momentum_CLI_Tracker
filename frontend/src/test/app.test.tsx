import React from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AppRoutes } from '@/App'
import { AuthProvider } from '@/context/AuthContext'
import { ToastProvider } from '@/context/ToastContext'
import { FocusTimerProvider } from '@/context/FocusTimerContext'
import { apiClient, resolveApiBaseUrl, setAuthToken } from '@/services/api'

function renderAt(initialRoute: string) {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ToastProvider>
        <AuthProvider>
          <FocusTimerProvider>
            <AppRoutes />
          </FocusTimerProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('Momentum Frontend Critical Flows', () => {
  beforeEach(() => {
    localStorage.clear()
    setAuthToken(null)
    vi.restoreAllMocks()
  })

  it('opens the public landing page by default without requiring login', async () => {
    renderAt('/')
    expect(
      await screen.findByText(/Take Control of Your Time\./i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /Momentum helps you understand your digital habits, track meaningful goals/i
      )
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Get Started/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Explore Features/i)).toBeInTheDocument()
    expect(screen.getByText(/Frequently Asked Questions/i)).toBeInTheDocument()
  })

  it('redirects unauthenticated users from protected dashboard routes to login', async () => {
    renderAt('/dashboard')
    expect(await screen.findByText(/Sign in to Momentum/i)).toBeInTheDocument()
  })

  it('allows login and displays real dashboard data from API', async () => {
    vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/auth/dev-session') {
        return {
          data: {
            access_token: 'mock-token',
            user_id: 'u-1',
            email: 'demo@momentum.dev',
            full_name: 'Demo User',
          },
        } as any
      }
      return { data: {} } as any
    })

    vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/auth/me') {
        return {
          data: {
            profile: {
              id: 'u-1',
              email: 'demo@momentum.dev',
              full_name: 'Demo User',
              timezone: 'UTC',
              daily_focus_target_minutes: 240,
              work_start_time: '09:00',
              work_end_time: '17:30',
              onboarding_completed: true,
              created_at: new Date().toISOString(),
            },
            tracking_settings: {
              consent_given: true,
              tracking_status: 'active',
              desktop_tracking_enabled: true,
              browser_tracking_enabled: true,
              idle_threshold_seconds: 300,
              poll_interval_seconds: 3,
              store_window_titles: false,
            },
            devices: [],
          },
        } as any
      }
      if (url === '/focus/active') {
        return { data: null } as any
      }
      if (url === '/analytics/dashboard') {
        return {
          data: {
            date: '2026-12-03',
            timezone: 'UTC',
            daily_focus_target_minutes: 240,
            tracking_status: 'active',
            consent_given: true,
            connected_devices_count: 1,
            total_active_seconds: 5400,
            productive_seconds: 4200,
            distracting_seconds: 600,
            idle_seconds: 300,
            productivity_score: 84.5,
            completed_goals_count: 1,
            active_goals_count: 2,
            recent_activities: [],
            weekly_trend: [],
            goals: [],
            focus_stats: {
              total_sessions: 2,
              completed_sessions: 2,
              total_focus_seconds: 3000,
              average_session_seconds: 1500,
              longest_session_seconds: 1500,
            },
            latest_ai_summary: 'Great focus consistency today.',
          },
        } as any
      }
      return { data: [] } as any
    })

    const user = userEvent.setup()
    renderAt('/login')
    await user.type(screen.getByLabelText(/Email address/i), 'demo@momentum.dev')
    await user.type(screen.getByLabelText(/Password/i), 'secret123')
    await user.click(screen.getByRole('button', { name: /Sign In/i }))

    await waitFor(() => {
      expect(screen.getByText(/1h 30m/i)).toBeInTheDocument()
      expect(screen.getByText(/Great focus consistency today\./i)).toBeInTheDocument()
    })
  })

  it('supports goal creation on the Goals page', async () => {
    setAuthToken('mock-token')
    const createdGoals: any[] = []

    vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/auth/me') {
        return {
          data: {
            profile: {
              id: 'u-1',
              email: 'demo@momentum.dev',
              full_name: 'Demo User',
              timezone: 'UTC',
              daily_focus_target_minutes: 240,
              work_start_time: '09:00',
              work_end_time: '17:30',
              onboarding_completed: true,
              created_at: new Date().toISOString(),
            },
            tracking_settings: {
              consent_given: true,
              tracking_status: 'active',
              desktop_tracking_enabled: true,
              browser_tracking_enabled: true,
              idle_threshold_seconds: 300,
              poll_interval_seconds: 3,
              store_window_titles: false,
            },
            devices: [],
          },
        } as any
      }
      if (url === '/focus/active') return { data: null } as any
      if (url === '/goals') return { data: createdGoals } as any
      return { data: [] } as any
    })

    vi.spyOn(apiClient, 'post').mockImplementation(async (url, body: any) => {
      if (url === '/goals') {
        const g = {
          id: 'g-1',
          user_id: 'u-1',
          title: body.title,
          description: body.description || '',
          category: body.category || 'development',
          target_hours: body.target_hours,
          completed_hours: 0,
          progress_percent: 0,
          deadline: null,
          status: 'active',
          color: '#6366F1',
          tasks_total: 0,
          tasks_completed: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        createdGoals.push(g)
        return { data: g } as any
      }
      return { data: {} } as any
    })

    const user = userEvent.setup()
    renderAt('/dashboard/goals')

    await user.click(await screen.findByRole('button', { name: /New Goal/i }))
    await user.type(screen.getByPlaceholderText(/Learn Backend Development/i), 'Master Distributed Systems')
    const submitBtn = screen.getAllByRole('button', { name: /Create Goal/i }).find((b) => b.getAttribute('type') === 'submit')!
    await user.click(submitBtn)

    expect(await screen.findByText('Master Distributed Systems')).toBeInTheDocument()
  })

  it('supports starting a Focus Timer session', async () => {
    setAuthToken('mock-token')
    const startedSession = {
      id: 'fs-1',
      goal_id: null,
      goal_title: null,
      task_id: null,
      task_title: null,
      mode: 'pomodoro',
      planned_duration_minutes: 25,
      break_duration_minutes: 5,
      status: 'running',
      started_at: new Date().toISOString(),
      paused_at: null,
      ended_at: null,
      total_paused_seconds: 0,
      elapsed_seconds: 0,
      remaining_seconds: 1500,
      notes: '',
    }

    vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/auth/me') {
        return {
          data: {
            profile: {
              id: 'u-1',
              email: 'demo@momentum.dev',
              full_name: 'Demo User',
              timezone: 'UTC',
              daily_focus_target_minutes: 240,
              work_start_time: '09:00',
              work_end_time: '17:30',
              onboarding_completed: true,
              created_at: new Date().toISOString(),
            },
            tracking_settings: {
              consent_given: true,
              tracking_status: 'active',
              desktop_tracking_enabled: true,
              browser_tracking_enabled: true,
              idle_threshold_seconds: 300,
              poll_interval_seconds: 3,
              store_window_titles: false,
            },
            devices: [],
          },
        } as any
      }
      if (url === '/focus/active') return { data: null } as any
      return { data: [] } as any
    })

    vi.spyOn(apiClient, 'post').mockImplementation(async (url) => {
      if (url === '/focus/start') return { data: startedSession } as any
      return { data: {} } as any
    })

    const user = userEvent.setup()
    renderAt('/dashboard/focus')
    await user.click(await screen.findByRole('button', { name: /Start Focus Session/i }))
    expect(await screen.findByRole('button', { name: /Complete & Credit/i })).toBeInTheDocument()
  })

  it('renders focus timer and analytics filters properly', async () => {
    setAuthToken('mock-token')
    vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/auth/me') {
        return {
          data: {
            profile: {
              id: 'u-1',
              email: 'demo@momentum.dev',
              full_name: 'Demo User',
              timezone: 'UTC',
              daily_focus_target_minutes: 240,
              work_start_time: '09:00',
              work_end_time: '17:30',
              onboarding_completed: true,
              created_at: new Date().toISOString(),
            },
            tracking_settings: {
              consent_given: true,
              tracking_status: 'active',
              desktop_tracking_enabled: true,
              browser_tracking_enabled: true,
              idle_threshold_seconds: 300,
              poll_interval_seconds: 3,
              store_window_titles: false,
            },
            devices: [],
          },
        } as any
      }
      if (url === '/focus/active') return { data: null } as any
      if (url === '/analytics/report') {
        return {
          data: {
            period: 'weekly',
            start_date: '2026-11-27',
            end_date: '2026-12-03',
            timezone: 'UTC',
            total_active_seconds: 3600,
            productive_seconds: 3000,
            distracting_seconds: 600,
            idle_seconds: 300,
            productivity_score: 82,
            category_breakdown: [],
            trends: [],
            top_apps: [],
            top_websites: [],
            hourly_distraction: [],
            focus_stats: {
              total_sessions: 1,
              completed_sessions: 1,
              total_focus_seconds: 1500,
              average_session_seconds: 1500,
              longest_session_seconds: 1500,
            },
            goal_progress: [],
          },
        } as any
      }
      return { data: [] } as any
    })

    renderAt('/dashboard/analytics')
    expect(await screen.findByText(/Analytics & Reports/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /monthly/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /daily/i })).toBeInTheDocument()
  })

  it('normalizes Render and custom API base URLs consistently', () => {
    expect(resolveApiBaseUrl('')).toBe('http://localhost:8000/api/v1')
    expect(resolveApiBaseUrl('https://momentum-api.onrender.com')).toBe(
      'https://momentum-api.onrender.com/api/v1'
    )
    expect(resolveApiBaseUrl('https://momentum-api.onrender.com/')).toBe(
      'https://momentum-api.onrender.com/api/v1'
    )
    expect(resolveApiBaseUrl('https://momentum-api.onrender.com/api/v1/')).toBe(
      'https://momentum-api.onrender.com/api/v1'
    )
    expect(resolveApiBaseUrl('momentum-api.onrender.com')).toBe(
      'https://momentum-api.onrender.com/api/v1'
    )
  })

  it('loads public Supabase config from /auth/config when VITE_SUPABASE_* vars are omitted', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/auth/config') {
        return {
          data: {
            supabase_configured: true,
            supabase_url: 'https://demo-runtime.supabase.co',
            supabase_anon_key: 'demo-runtime-anon-key',
            local_dev_auth_enabled: false,
            app_env: 'production',
          },
        } as any
      }
      return { data: [] } as any
    })

    renderAt('/login')
    expect(await screen.findByText(/Sign in to Momentum/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText(/Local Development Mode/i)).not.toBeInTheDocument()
    })
  })
})
