import axios from 'axios'
import type {
  AIInsight,
  ActivityLog,
  ActivityRule,
  AnalyticsReport,
  CategoryType,
  DashboardSummary,
  DeviceType,
  FocusSession,
  Goal,
  Profile,
  Task,
  TrackingDevice,
  TrackingSettings,
} from '@/types'

export function resolveApiBaseUrl(rawUrl = import.meta.env.VITE_API_BASE_URL || ''): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return 'http://localhost:8000/api/v1'
  }
  let normalized = trimmed
  if (!normalized.startsWith('/') && !/^https?:\/\//i.test(normalized)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(normalized)
    normalized = `${isLocal ? 'http' : 'https'}://${normalized}`
  }
  if (!/\/api\/v1$/i.test(normalized)) {
    normalized = `${normalized}/api/v1`
  }
  return normalized
}

export const API_BASE_URL = resolveApiBaseUrl()

export const TOKEN_STORAGE_KEY = 'momentum_access_token'

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
})

let memoryToken: string | null = null

export function setAuthToken(token: string | null) {
  memoryToken = token
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  }
}

export function getAuthToken(): string | null {
  return memoryToken || localStorage.getItem(TOKEN_STORAGE_KEY)
}

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export function extractApiError(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg)
    if (err.message) return err.message
  }
  if (err instanceof Error) return err.message
  return fallback
}

// ---------------------------------------------------------------------------
// Auth & Account
// ---------------------------------------------------------------------------
export const authApi = {
  getConfig: () =>
    apiClient
      .get<{
        supabase_configured: boolean
        supabase_url?: string
        supabase_anon_key?: string
        local_dev_auth_enabled: boolean
        app_env: string
      }>('/auth/config')
      .then((r) => r.data),
  createDevSession: (email: string, full_name?: string) =>
    apiClient
      .post<{ access_token: string; user_id: string; email: string; full_name: string }>(
        '/auth/dev-session',
        { email, full_name: full_name || '' }
      )
      .then((r) => r.data),
  getMe: () =>
    apiClient
      .get<{ profile: Profile; tracking_settings: TrackingSettings; devices: TrackingDevice[] }>(
        '/auth/me'
      )
      .then((r) => r.data),
  updateProfile: (payload: Partial<Profile>) =>
    apiClient.patch<Profile>('/auth/profile', payload).then((r) => r.data),
  completeOnboarding: (payload: Record<string, unknown>) =>
    apiClient.post('/auth/onboarding', payload).then((r) => r.data),
  updateTrackingSettings: (payload: Partial<TrackingSettings>) =>
    apiClient.patch<TrackingSettings>('/auth/tracking-settings', payload).then((r) => r.data),
  listDevices: () => apiClient.get<TrackingDevice[]>('/auth/devices').then((r) => r.data),
  createDevice: (payload: { device_name: string; device_type: DeviceType; os_info?: string }) =>
    apiClient.post<TrackingDevice>('/auth/devices', payload).then((r) => r.data),
  revokeDevice: (id: string) => apiClient.delete(`/auth/devices/${id}`),
  exportData: () => apiClient.get<Record<string, unknown>>('/auth/export').then((r) => r.data),
  deleteData: (scope: 'activities' | 'all') =>
    apiClient.delete('/auth/data', { params: { scope } }).then((r) => r.data),
}

// ---------------------------------------------------------------------------
// Goals & Tasks
// ---------------------------------------------------------------------------
export const goalsApi = {
  list: (status?: string) =>
    apiClient.get<Goal[]>('/goals', { params: status ? { status } : undefined }).then((r) => r.data),
  create: (payload: {
    title: string
    description?: string
    category?: CategoryType
    target_hours: number
    deadline?: string | null
    color?: string
  }) => apiClient.post<Goal>('/goals', payload).then((r) => r.data),
  update: (id: string, payload: Partial<Goal>) =>
    apiClient.patch<Goal>(`/goals/${id}`, payload).then((r) => r.data),
  remove: (id: string) => apiClient.delete(`/goals/${id}`),
}

export const tasksApi = {
  list: (params?: { goal_id?: string; status?: string; priority?: string }) =>
    apiClient.get<Task[]>('/tasks', { params }).then((r) => r.data),
  create: (payload: {
    goal_id?: string | null
    title: string
    description?: string
    priority?: Task['priority']
    estimated_minutes?: number
    due_date?: string | null
  }) => apiClient.post<Task>('/tasks', payload).then((r) => r.data),
  update: (id: string, payload: Partial<Task>) =>
    apiClient.patch<Task>(`/tasks/${id}`, payload).then((r) => r.data),
  remove: (id: string) => apiClient.delete(`/tasks/${id}`),
}

// ---------------------------------------------------------------------------
// Activities & Rules
// ---------------------------------------------------------------------------
export const activitiesApi = {
  list: (params?: {
    start_date?: string
    end_date?: string
    source?: string
    category?: string
    include_idle?: boolean
    tz?: string
    limit?: number
    offset?: number
  }) =>
    apiClient
      .get<{ items: ActivityLog[]; total: number; limit: number; offset: number }>('/activities', {
        params,
      })
      .then((r) => r.data),
  logManual: (payload: {
    app_name: string
    domain?: string | null
    category?: CategoryType
    start_time: string
    end_time: string
    goal_id?: string | null
    task_id?: string | null
  }) =>
    apiClient
      .post<ActivityLog>('/activities/manual', { ...payload, source: 'manual' })
      .then((r) => r.data),
  update: (id: string, payload: { category?: CategoryType; goal_id?: string | null; task_id?: string | null }) =>
    apiClient.patch<ActivityLog>(`/activities/${id}`, payload).then((r) => r.data),
  remove: (id: string) => apiClient.delete(`/activities/${id}`),
  listRules: () => apiClient.get<ActivityRule[]>('/activities/rules').then((r) => r.data),
  createRule: (payload: { match_type: 'app' | 'domain'; pattern: string; category: CategoryType; priority?: number }) =>
    apiClient.post<ActivityRule>('/activities/rules', payload).then((r) => r.data),
  updateRule: (id: string, payload: { pattern?: string; category?: CategoryType; priority?: number }) =>
    apiClient.patch<ActivityRule>(`/activities/rules/${id}`, payload).then((r) => r.data),
  deleteRule: (id: string) => apiClient.delete(`/activities/rules/${id}`),
  controlTracking: (action: 'start' | 'pause' | 'resume' | 'stop') =>
    apiClient
      .post<{ tracking_status: TrackingSettings['tracking_status']; consent_given: boolean }>(
        '/tracking/control',
        { action }
      )
      .then((r) => r.data),
}

// ---------------------------------------------------------------------------
// Focus Sessions
// ---------------------------------------------------------------------------
export const focusApi = {
  getActive: () => apiClient.get<FocusSession | null>('/focus/active').then((r) => r.data),
  start: (payload: {
    mode: 'pomodoro' | 'custom'
    planned_duration_minutes: number
    break_duration_minutes?: number
    goal_id?: string | null
    task_id?: string | null
    notes?: string
  }) => apiClient.post<FocusSession>('/focus/start', payload).then((r) => r.data),
  pause: (id: string) => apiClient.post<FocusSession>(`/focus/${id}/pause`).then((r) => r.data),
  resume: (id: string) => apiClient.post<FocusSession>(`/focus/${id}/resume`).then((r) => r.data),
  stop: (id: string, status: 'completed' | 'cancelled' = 'completed', notes?: string) =>
    apiClient.post<FocusSession>(`/focus/${id}/stop`, { status, notes }).then((r) => r.data),
  history: (limit = 30) =>
    apiClient.get<FocusSession[]>('/focus/history', { params: { limit } }).then((r) => r.data),
}

// ---------------------------------------------------------------------------
// Analytics & AI
// ---------------------------------------------------------------------------
export const analyticsApi = {
  dashboard: (tz: string) =>
    apiClient.get<DashboardSummary>('/analytics/dashboard', { params: { tz } }).then((r) => r.data),
  report: (params: {
    period: 'daily' | 'weekly' | 'monthly'
    start_date?: string
    end_date?: string
    tz: string
  }) => apiClient.get<AnalyticsReport>('/analytics/report', { params }).then((r) => r.data),
}

export const aiApi = {
  status: () =>
    apiClient
      .get<{
        provider: string
        model: string
        llm_configured: boolean
        daily_limit: number
        remaining_daily_requests: number
      }>('/ai/status')
      .then((r) => r.data),
  coach: (tz: string, force_refresh = false) =>
    apiClient.post<AIInsight>('/ai/coach', null, { params: { tz, force_refresh } }).then((r) => r.data),
  distractions: (tz: string, force_refresh = false) =>
    apiClient
      .post<AIInsight>('/ai/distractions', null, { params: { tz, force_refresh } })
      .then((r) => r.data),
  planGoal: (payload: {
    prompt: string
    timeframe_days: number
    daily_available_minutes: number
    category: CategoryType
  }) => apiClient.post<AIInsight>('/ai/goal-planner', payload).then((r) => r.data),
  approveGoalPlan: (payload: {
    goal_title: string
    goal_description: string
    category: CategoryType
    target_hours: number
    deadline?: string | null
    tasks: { title: string; priority?: string; estimated_minutes?: number }[]
  }) => apiClient.post<Goal>('/ai/goal-planner/approve', payload).then((r) => r.data),
  history: (insight_type?: string) =>
    apiClient
      .get<AIInsight[]>('/ai/history', { params: insight_type ? { insight_type } : undefined })
      .then((r) => r.data),
}
