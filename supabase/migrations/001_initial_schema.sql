-- ============================================================================
-- MOMENTUM — Goal-Driven Productivity & Automatic Activity Tracking Platform
-- Supabase PostgreSQL Initial Migration (001_initial_schema.sql)
-- ============================================================================
-- Run this migration in your Supabase SQL Editor or via Supabase CLI:
--   supabase db push
--
-- Features:
--   • 11 normalized tables with UUID primary keys and foreign keys
--   • Check constraints & idempotency unique indexes
--   • Automatic updated_at triggers
--   • Automatic profile + tracking settings + editable starter rules on signup
--   • Strict Row Level Security (RLS) isolating every user's data
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Helper trigger: automatically bump updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  daily_focus_target_minutes INTEGER NOT NULL DEFAULT 240 CHECK (daily_focus_target_minutes BETWEEN 15 AND 960),
  work_start_time TEXT NOT NULL DEFAULT '09:00',
  work_end_time TEXT NOT NULL DEFAULT '17:30',
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. goals
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 1),
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'development',
  target_hours NUMERIC(8,2) NOT NULL DEFAULT 10.0 CHECK (target_hours > 0),
  completed_hours NUMERIC(8,2) NOT NULL DEFAULT 0.0 CHECK (completed_hours >= 0),
  deadline DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'archived')),
  color TEXT NOT NULL DEFAULT '#6366F1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_goals_user_status ON public.goals(user_id, status);
CREATE INDEX IF NOT EXISTS idx_goals_user_deadline ON public.goals(user_id, deadline);

CREATE TRIGGER trg_goals_updated_at
  BEFORE UPDATE ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. tasks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  goal_id UUID REFERENCES public.goals(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 1),
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'completed')),
  estimated_minutes INTEGER NOT NULL DEFAULT 30 CHECK (estimated_minutes >= 0),
  actual_minutes INTEGER NOT NULL DEFAULT 0 CHECK (actual_minutes >= 0),
  due_date DATE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_user_goal ON public.tasks(user_id, goal_id);
CREATE INDEX IF NOT EXISTS idx_tasks_user_status ON public.tasks(user_id, status);

CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. tracking_devices
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tracking_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL CHECK (device_type IN ('windows_agent', 'chrome_extension')),
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'revoked')),
  last_seen_at TIMESTAMPTZ,
  os_info TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracking_devices_user ON public.tracking_devices(user_id, device_type);

CREATE TRIGGER trg_tracking_devices_updated_at
  BEFORE UPDATE ON public.tracking_devices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. user_tracking_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_tracking_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  consent_given BOOLEAN NOT NULL DEFAULT FALSE,
  consent_timestamp TIMESTAMPTZ,
  tracking_status TEXT NOT NULL DEFAULT 'paused' CHECK (tracking_status IN ('active', 'paused', 'stopped')),
  desktop_tracking_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  browser_tracking_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  idle_threshold_seconds INTEGER NOT NULL DEFAULT 300 CHECK (idle_threshold_seconds BETWEEN 30 AND 3600),
  poll_interval_seconds INTEGER NOT NULL DEFAULT 3 CHECK (poll_interval_seconds BETWEEN 2 AND 30),
  store_window_titles BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_user_tracking_settings_updated_at
  BEFORE UPDATE ON public.user_tracking_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. activity_rules
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  match_type TEXT NOT NULL CHECK (match_type IN ('app', 'domain')),
  pattern TEXT NOT NULL CHECK (char_length(trim(pattern)) >= 1),
  category TEXT NOT NULL CHECK (
    category IN ('productive', 'distracting', 'neutral', 'communication', 'learning', 'development')
  ),
  priority INTEGER NOT NULL DEFAULT 100,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, match_type, pattern)
);

CREATE INDEX IF NOT EXISTS idx_activity_rules_user ON public.activity_rules(user_id, match_type);

CREATE TRIGGER trg_activity_rules_updated_at
  BEFORE UPDATE ON public.activity_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. activity_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id UUID REFERENCES public.tracking_devices(id) ON DELETE SET NULL,
  client_event_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('windows_app', 'chrome_extension', 'manual')),
  app_name TEXT NOT NULL DEFAULT '',
  domain TEXT,
  category TEXT NOT NULL DEFAULT 'neutral' CHECK (
    category IN ('productive', 'distracting', 'neutral', 'communication', 'learning', 'development')
  ),
  is_idle BOOLEAN NOT NULL DEFAULT FALSE,
  goal_id UUID REFERENCES public.goals(id) ON DELETE SET NULL,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time >= start_time)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_activity_logs_user_client_event
  ON public.activity_logs(user_id, client_event_id)
  WHERE client_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_time ON public.activity_logs(user_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_source_time ON public.activity_logs(user_id, source, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_category ON public.activity_logs(user_id, category);

CREATE TRIGGER trg_activity_logs_updated_at
  BEFORE UPDATE ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. focus_sessions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.focus_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  goal_id UUID REFERENCES public.goals(id) ON DELETE SET NULL,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (mode IN ('pomodoro', 'custom')),
  planned_duration_minutes INTEGER NOT NULL DEFAULT 25 CHECK (planned_duration_minutes BETWEEN 1 AND 480),
  break_duration_minutes INTEGER NOT NULL DEFAULT 5 CHECK (break_duration_minutes BETWEEN 0 AND 120),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'paused', 'completed', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paused_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  total_paused_seconds INTEGER NOT NULL DEFAULT 0 CHECK (total_paused_seconds >= 0),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_status ON public.focus_sessions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_started ON public.focus_sessions(user_id, started_at DESC);

CREATE TRIGGER trg_focus_sessions_updated_at
  BEFORE UPDATE ON public.focus_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. time_entries
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.time_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  goal_id UUID REFERENCES public.goals(id) ON DELETE SET NULL,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'focus_session', 'activity_link')),
  description TEXT NOT NULL DEFAULT '',
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time >= start_time)
);

CREATE INDEX IF NOT EXISTS idx_time_entries_user_time ON public.time_entries(user_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_time_entries_user_goal ON public.time_entries(user_id, goal_id);

CREATE TRIGGER trg_time_entries_updated_at
  BEFORE UPDATE ON public.time_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. daily_summaries
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  summary_date DATE NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  total_active_seconds INTEGER NOT NULL DEFAULT 0 CHECK (total_active_seconds >= 0),
  productive_seconds INTEGER NOT NULL DEFAULT 0 CHECK (productive_seconds >= 0),
  distracting_seconds INTEGER NOT NULL DEFAULT 0 CHECK (distracting_seconds >= 0),
  neutral_seconds INTEGER NOT NULL DEFAULT 0 CHECK (neutral_seconds >= 0),
  communication_seconds INTEGER NOT NULL DEFAULT 0 CHECK (communication_seconds >= 0),
  learning_seconds INTEGER NOT NULL DEFAULT 0 CHECK (learning_seconds >= 0),
  development_seconds INTEGER NOT NULL DEFAULT 0 CHECK (development_seconds >= 0),
  idle_seconds INTEGER NOT NULL DEFAULT 0 CHECK (idle_seconds >= 0),
  focus_sessions_count INTEGER NOT NULL DEFAULT 0 CHECK (focus_sessions_count >= 0),
  focus_seconds INTEGER NOT NULL DEFAULT 0 CHECK (focus_seconds >= 0),
  productivity_score NUMERIC(5,2) NOT NULL DEFAULT 0.0 CHECK (productivity_score BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, summary_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_summaries_user_date ON public.daily_summaries(user_id, summary_date DESC);

CREATE TRIGGER trg_daily_summaries_updated_at
  BEFORE UPDATE ON public.daily_summaries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. ai_insights
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  insight_type TEXT NOT NULL CHECK (insight_type IN ('productivity_coach', 'distraction_analyzer', 'goal_planner')),
  provider TEXT NOT NULL DEFAULT 'rule_based',
  model TEXT NOT NULL DEFAULT 'deterministic-v1',
  prompt_hash TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  used_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_insights_user_type_created
  ON public.ai_insights(user_id, insight_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_insights_user_hash
  ON public.ai_insights(user_id, prompt_hash);

-- ============================================================================
-- Automatic Signup Provisioning Trigger (Supabase Auth -> public.profiles)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_tracking_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Editable starter classification rules (user can modify or delete any rule)
  INSERT INTO public.activity_rules (user_id, match_type, pattern, category, priority, is_default)
  VALUES
    (NEW.id, 'app', 'code.exe', 'development', 50, TRUE),
    (NEW.id, 'app', 'windowsterminal.exe', 'development', 50, TRUE),
    (NEW.id, 'app', 'pycharm64.exe', 'development', 50, TRUE),
    (NEW.id, 'app', 'idea64.exe', 'development', 50, TRUE),
    (NEW.id, 'app', 'notion.exe', 'productive', 50, TRUE),
    (NEW.id, 'app', 'figma.exe', 'productive', 50, TRUE),
    (NEW.id, 'app', 'slack.exe', 'communication', 50, TRUE),
    (NEW.id, 'app', 'teams.exe', 'communication', 50, TRUE),
    (NEW.id, 'app', 'discord.exe', 'communication', 50, TRUE),
    (NEW.id, 'domain', 'github.com', 'development', 50, TRUE),
    (NEW.id, 'domain', 'stackoverflow.com', 'development', 50, TRUE),
    (NEW.id, 'domain', 'docs.python.org', 'learning', 50, TRUE),
    (NEW.id, 'domain', 'developer.mozilla.org', 'learning', 50, TRUE),
    (NEW.id, 'domain', 'coursera.org', 'learning', 50, TRUE),
    (NEW.id, 'domain', 'mail.google.com', 'communication', 50, TRUE),
    (NEW.id, 'domain', 'youtube.com', 'neutral', 50, TRUE),
    (NEW.id, 'domain', 'instagram.com', 'distracting', 50, TRUE),
    (NEW.id, 'domain', 'tiktok.com', 'distracting', 50, TRUE),
    (NEW.id, 'domain', 'reddit.com', 'distracting', 50, TRUE),
    (NEW.id, 'domain', 'x.com', 'distracting', 50, TRUE)
  ON CONFLICT (user_id, match_type, pattern) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — Strictly isolate all user records
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracking_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_tracking_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_delete_own" ON public.profiles FOR DELETE USING (auth.uid() = id);

-- Generic owner policies for every user_id-scoped table
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'goals',
    'tasks',
    'tracking_devices',
    'user_tracking_settings',
    'activity_rules',
    'activity_logs',
    'focus_sessions',
    'time_entries',
    'daily_summaries',
    'ai_insights'
  ]
  LOOP
    EXECUTE format('CREATE POLICY "%s_select_own" ON public.%I FOR SELECT USING (auth.uid() = user_id);', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_insert_own" ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id);', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_update_own" ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_delete_own" ON public.%I FOR DELETE USING (auth.uid() = user_id);', tbl, tbl);
  END LOOP;
END $$;
