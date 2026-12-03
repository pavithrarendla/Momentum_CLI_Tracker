export type CategoryType =
  | 'productive'
  | 'distracting'
  | 'neutral'
  | 'communication'
  | 'learning'
  | 'development'

export type PriorityType = 'low' | 'medium' | 'high' | 'urgent'
export type TaskStatusType = 'todo' | 'in_progress' | 'completed'
export type GoalStatusType = 'active' | 'completed' | 'paused' | 'archived'
export type TrackingStatusType = 'active' | 'paused' | 'stopped'
export type DeviceType = 'windows_agent' | 'chrome_extension'

export interface Profile {
  id: string
  email: string
  full_name: string
  avatar_url?: string | null
  timezone: string
  daily_focus_target_minutes: number
  work_start_time: string
  work_end_time: string
  onboarding_completed: boolean
  created_at: string
}

export interface TrackingSettings {
  consent_given: boolean
  consent_timestamp?: string | null
  tracking_status: TrackingStatusType
  desktop_tracking_enabled: boolean
  browser_tracking_enabled: boolean
  idle_threshold_seconds: number
  poll_interval_seconds: number
  store_window_titles: boolean
}

export interface TrackingDevice {
  id: string
  device_name: string
  device_type: DeviceType
  token_prefix: string
  status: string
  last_seen_at?: string | null
  os_info: string
  app_version: string
  created_at: string
  raw_token?: string
}

export interface Goal {
  id: string
  user_id: string
  title: string
  description: string
  category: CategoryType
  target_hours: number
  completed_hours: number
  progress_percent: number
  deadline?: string | null
  status: GoalStatusType
  color: string
  tasks_total: number
  tasks_completed: number
  created_at: string
  updated_at: string
}

export interface Task {
  id: string
  user_id: string
  goal_id?: string | null
  goal_title?: string | null
  title: string
  description: string
  priority: PriorityType
  status: TaskStatusType
  estimated_minutes: number
  actual_minutes: number
  due_date?: string | null
  completed_at?: string | null
  created_at: string
  updated_at: string
}

export interface ActivityRule {
  id: string
  match_type: 'app' | 'domain'
  pattern: string
  category: CategoryType
  priority: number
  is_default: boolean
  created_at: string
}

export interface ActivityLog {
  id: string
  source: 'windows_app' | 'chrome_extension' | 'manual'
  app_name: string
  domain?: string | null
  category: CategoryType
  is_idle: boolean
  goal_id?: string | null
  task_id?: string | null
  start_time: string
  end_time: string
  duration_seconds: number
}

export interface FocusSession {
  id: string
  goal_id?: string | null
  goal_title?: string | null
  task_id?: string | null
  task_title?: string | null
  mode: 'pomodoro' | 'custom'
  planned_duration_minutes: number
  break_duration_minutes: number
  status: 'running' | 'paused' | 'completed' | 'cancelled'
  started_at: string
  paused_at?: string | null
  ended_at?: string | null
  total_paused_seconds: number
  elapsed_seconds: number
  remaining_seconds: number
  notes: string
}

export interface TrendPoint {
  date: string
  productive_seconds: number
  distracting_seconds: number
  neutral_seconds: number
  communication_seconds: number
  idle_seconds: number
  total_active_seconds: number
  focus_seconds: number
  productivity_score: number
}

export interface FocusStatsSummary {
  total_sessions: number
  completed_sessions: number
  total_focus_seconds: number
  average_session_seconds: number
  longest_session_seconds: number
}

export interface DashboardSummary {
  date: string
  timezone: string
  daily_focus_target_minutes: number
  tracking_status: TrackingStatusType
  consent_given: boolean
  connected_devices_count: number
  total_active_seconds: number
  productive_seconds: number
  distracting_seconds: number
  idle_seconds: number
  productivity_score: number
  completed_goals_count: number
  active_goals_count: number
  recent_activities: ActivityLog[]
  weekly_trend: TrendPoint[]
  goals: Goal[]
  focus_stats: FocusStatsSummary
  latest_ai_summary?: string | null
}

export interface CategoryBreakdownItem {
  category: CategoryType
  seconds: number
  percentage: number
}

export interface UsageRankItem {
  name: string
  category: CategoryType
  seconds: number
  sessions: number
}

export interface AnalyticsReport {
  period: 'daily' | 'weekly' | 'monthly'
  start_date: string
  end_date: string
  timezone: string
  total_active_seconds: number
  productive_seconds: number
  distracting_seconds: number
  idle_seconds: number
  productivity_score: number
  category_breakdown: CategoryBreakdownItem[]
  trends: TrendPoint[]
  top_apps: UsageRankItem[]
  top_websites: UsageRankItem[]
  hourly_distraction: {
    hour: number
    label: string
    distracting_minutes: number
    active_minutes: number
  }[]
  focus_stats: FocusStatsSummary
  goal_progress: Goal[]
}

export interface AIInsight {
  id: string
  insight_type: 'productivity_coach' | 'distraction_analyzer' | 'goal_planner'
  provider: string
  model: string
  used_fallback: boolean
  cached: boolean
  summary: string
  payload: Record<string, any>
  created_at: string
  remaining_daily_requests: number
}
