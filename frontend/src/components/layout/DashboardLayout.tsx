import React, { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Brain,
  CheckSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Pause,
  Play,
  Settings,
  Target,
  Timer,
  X,
} from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { useAuth } from '@/context/AuthContext'
import { useFocusTimer } from '@/context/FocusTimerContext'
import { useToast } from '@/context/ToastContext'
import { activitiesApi, extractApiError } from '@/services/api'
import { formatClock } from '@/utils/format'

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/goals', label: 'My Goals', icon: Target },
  { to: '/dashboard/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/dashboard/focus', label: 'Focus Timer', icon: Timer },
  { to: '/dashboard/activity', label: 'Activity Tracking', icon: Activity },
  { to: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/dashboard/ai', label: 'AI Coach', icon: Brain },
  { to: '/dashboard/settings', label: 'Settings', icon: Settings },
]

export function DashboardLayout() {
  const { profile, trackingSettings, setTrackingSettingsState, signOut } = useAuth()
  const { activeSession, remainingSeconds } = useFocusTimer()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [togglingTrack, setTogglingTrack] = useState(false)

  const trackingActive = trackingSettings?.tracking_status === 'active'

  const handleToggleTracking = async () => {
    if (!trackingSettings?.consent_given) {
      toast('Consent required first', {
        description: 'Enable explicit activity tracking consent in Settings or Activity Tracking.',
        variant: 'info',
      })
      navigate('/dashboard/settings')
      return
    }
    setTogglingTrack(true)
    try {
      const action = trackingActive ? 'pause' : 'resume'
      const res = await activitiesApi.controlTracking(action)
      if (trackingSettings) {
        setTrackingSettingsState({ ...trackingSettings, tracking_status: res.tracking_status })
      }
      toast(res.tracking_status === 'active' ? 'Tracking resumed' : 'Tracking paused', {
        variant: 'success',
      })
    } catch (err) {
      toast('Tracking control failed', { description: extractApiError(err), variant: 'error' })
    } finally {
      setTogglingTrack(false)
    }
  }

  const handleLogout = async () => {
    await signOut()
    navigate('/', { replace: true })
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-navy-950 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
        <NavLink to="/dashboard" onClick={() => setSidebarOpen(false)}>
          <BrandLogo dark />
        </NavLink>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Live Tracking Status Widget */}
      <div className="mx-3 mt-4 rounded-xl border border-slate-800 bg-navy-900/90 p-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-xs font-semibold">
            <span
              className={`h-2 w-2 rounded-full ${
                trackingActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            {trackingActive ? 'Tracking Active' : trackingSettings?.tracking_status === 'stopped' ? 'Tracking Stopped' : 'Tracking Paused'}
          </span>
          <button
            type="button"
            disabled={togglingTrack}
            onClick={() => void handleToggleTracking()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-navy-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-indigo-400 hover:text-white disabled:opacity-50"
          >
            {trackingActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {trackingActive ? 'Pause' : 'Resume'}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">
          {trackingSettings?.consent_given
            ? 'Privacy-safe app & domain capture'
            : 'Consent pending — review in Settings'}
        </p>
      </div>

      {/* Navigation Links */}
      <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-600/20 text-white shadow-inner ring-1 ring-indigo-500/40'
                  : 'text-slate-400 hover:bg-navy-800/80 hover:text-slate-100'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <item.icon className="h-4 w-4" />
              {item.label}
            </span>
            {item.to === '/dashboard/focus' && activeSession && (
              <span className="rounded-md bg-indigo-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                {formatClock(remainingSeconds)}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User Footer */}
      <div className="border-t border-slate-800/80 p-3">
        <div className="flex items-center justify-between rounded-lg bg-navy-900/80 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {profile?.full_name || 'Momentum User'}
            </p>
            <p className="truncate text-[11px] text-slate-400">{profile?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="ml-2 rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-rose-400"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0 shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLogo />
          <div className="w-9" />
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
