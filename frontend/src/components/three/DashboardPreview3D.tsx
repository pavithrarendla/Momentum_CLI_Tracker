import React, { useState } from 'react'
import { Activity, Chrome, Cpu, Sparkles, Target, Timer } from 'lucide-react'
import { TiltCard3D } from '@/components/three/TiltCard3D'

/**
 * Interactive 3D layered SaaS product preview for the public Landing Page.
 * Purely an illustrative product showcase on the public landing page (never used for authenticated data).
 */
export function DashboardPreview3D() {
  const [activeTab, setActiveTab] = useState<'overview' | 'timeline' | 'coach'>('overview')

  return (
    <div className="perspective-1800 relative mx-auto w-full max-w-4xl">
      {/* Floating 3D Callout: Windows Native Tracker */}
      <div className="animate-float-slow pointer-events-none absolute -left-4 -top-6 z-20 hidden rounded-xl border border-indigo-400/30 bg-navy-900/90 px-3.5 py-2.5 text-left text-white shadow-2xl backdrop-blur-xl md:flex md:items-center md:gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
          <Cpu className="h-4 w-4" />
        </div>
        <div>
          <p className="text-[11px] font-medium text-indigo-300">Windows Agent Active</p>
          <p className="text-xs font-semibold text-white">VS Code · 1h 42m</p>
        </div>
      </div>

      {/* Floating 3D Callout: Chrome Extension */}
      <div className="animate-float-delay pointer-events-none absolute -right-4 top-10 z-20 hidden rounded-xl border border-sky-400/30 bg-navy-900/90 px-3.5 py-2.5 text-left text-white shadow-2xl backdrop-blur-xl md:flex md:items-center md:gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300">
          <Chrome className="h-4 w-4" />
        </div>
        <div>
          <p className="text-[11px] font-medium text-sky-300">Active Browser Tab</p>
          <p className="text-xs font-semibold text-white">github.com · Development</p>
        </div>
      </div>

      {/* Main 3D Tilted Product Frame */}
      <TiltCard3D
        maxTilt={6}
        className="spatial-shadow overflow-hidden rounded-2xl border border-slate-700/70 bg-navy-900/95 text-slate-100"
      >
        {/* Window Chrome Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-navy-950/90 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
            <span className="ml-3 rounded-md bg-slate-800/80 px-2.5 py-0.5 font-mono text-[11px] text-slate-400">
              app.momentum.io/dashboard
            </span>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-900/90 p-1 text-xs">
            {(
              [
                ['overview', 'Overview'],
                ['timeline', 'Live Timeline'],
                ['coach', 'AI Coach'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  activeTab === key
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Preview Content */}
        <div className="p-6">
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Active Today', value: '5h 24m', accent: 'text-white' },
                  { label: 'Productive', value: '4h 18m', accent: 'text-emerald-400' },
                  { label: 'Distracting', value: '24m', accent: 'text-rose-400' },
                  { label: 'Focus Score', value: '88 / 100', accent: 'text-indigo-300' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-slate-800 bg-navy-800/70 p-3.5 text-left"
                  >
                    <p className="text-[11px] font-medium text-slate-400">{stat.label}</p>
                    <p className={`mt-1 font-display text-xl font-bold ${stat.accent}`}>{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-800 bg-navy-800/60 p-4 text-left md:col-span-2">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      Weekly Productive vs. Distracting Trend
                    </span>
                    <span className="text-[11px] text-emerald-400">Non-overlapping intervals</span>
                  </div>
                  <div className="flex h-32 items-end justify-between gap-2 pt-4">
                    {[
                      { day: 'Mon', p: 76, d: 18 },
                      { day: 'Tue', p: 84, d: 14 },
                      { day: 'Wed', p: 68, d: 24 },
                      { day: 'Thu', p: 92, d: 10 },
                      { day: 'Fri', p: 88, d: 12 },
                      { day: 'Sat', p: 54, d: 20 },
                      { day: 'Sun', p: 72, d: 11 },
                    ].map((bar) => (
                      <div key={bar.day} className="flex flex-1 flex-col items-center gap-1.5">
                        <div className="flex h-24 w-full items-end justify-center gap-1">
                          <div
                            className="w-3 rounded-t bg-gradient-to-t from-indigo-600 to-sky-400 transition-all duration-500"
                            style={{ height: `${bar.p}%` }}
                          />
                          <div
                            className="w-2 rounded-t bg-rose-500/70"
                            style={{ height: `${bar.d}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-slate-400">{bar.day}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-navy-800/60 p-4 text-left">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Target className="h-3.5 w-3.5 text-indigo-400" />
                    Active Goals
                  </div>
                  <div className="mt-3 space-y-3">
                    {[
                      { name: 'Backend Architecture', pct: 72, hrs: '28.8 / 40h', color: '#6366F1' },
                      { name: 'System Design Prep', pct: 48, hrs: '14.5 / 30h', color: '#38BDF8' },
                      { name: 'Ship Momentum v1', pct: 86, hrs: '21.5 / 25h', color: '#10B981' },
                    ].map((g) => (
                      <div key={g.name}>
                        <div className="flex justify-between text-[11px]">
                          <span className="font-medium text-slate-200">{g.name}</span>
                          <span className="text-slate-400">{g.hrs}</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${g.pct}%`, backgroundColor: g.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'timeline' && (
            <div className="space-y-2.5 text-left">
              {[
                { time: '09:15 – 10:05', target: 'VS Code (code.exe)', src: 'Windows Agent', cat: 'Development', dur: '50m', color: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30' },
                { time: '10:05 – 10:25', target: 'github.com', src: 'Chrome Extension', cat: 'Development', dur: '20m', color: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30' },
                { time: '10:25 – 10:40', target: 'mail.google.com', src: 'Chrome Extension', cat: 'Communication', dur: '15m', color: 'text-violet-300 bg-violet-500/15 border-violet-500/30' },
                { time: '10:40 – 10:50', target: 'instagram.com', src: 'Chrome Extension', cat: 'Distracting', dur: '10m', color: 'text-rose-300 bg-rose-500/15 border-rose-500/30' },
                { time: '10:50 – 11:00', target: 'System Idle (Away)', src: 'Idle Detector', cat: 'Idle', dur: '10m', color: 'text-slate-300 bg-slate-500/15 border-slate-500/30' },
              ].map((row) => (
                <div
                  key={row.time}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-navy-800/60 px-4 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <Activity className="h-4 w-4 text-slate-400" />
                    <div>
                      <p className="text-xs font-semibold text-white">{row.target}</p>
                      <p className="text-[11px] text-slate-400">
                        {row.time} · {row.src}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${row.color}`}>
                      {row.cat}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-200">{row.dur}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'coach' && (
            <div className="grid gap-4 text-left md:grid-cols-2">
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/40 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                  <Sparkles className="h-4 w-4" />
                  Personal Productivity Coach
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">
                  “You logged 2h 15m on development activities today, and your Backend Architecture goal
                  needs 45m more to stay on track for Friday. Schedule a focused Pomodoro block before 4 PM.”
                </p>
              </div>
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                  <Timer className="h-4 w-4" />
                  Smart Distraction Pattern
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">
                  “Social media switches peak between 8 PM and 10 PM. Protecting one 40-minute deep-work
                  session right before this window reduces context switching by 42%.”
                </p>
              </div>
            </div>
          )}
        </div>
      </TiltCard3D>
    </div>
  )
}
