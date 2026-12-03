import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  BarChart3,
  Brain,
  CheckCircle2,
  ChevronDown,
  Chrome,
  Clock,
  Cpu,
  EyeOff,
  Layers,
  Lock,
  Menu,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  X,
} from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { Button } from '@/components/ui/Button'
import { MomentumOrbit3D } from '@/components/three/MomentumOrbit3D'
import { DashboardPreview3D } from '@/components/three/DashboardPreview3D'
import { TiltCard3D } from '@/components/three/TiltCard3D'
import { useAuth } from '@/context/AuthContext'

const FAQS = [
  {
    q: 'What exact data does the Windows tracker and Chrome extension collect?',
    a: 'Only the active foreground application/process name, the active website domain (hostname only — never full URLs or query parameters), idle timestamps, and start/end durations. Momentum never collects keystrokes, passwords, clipboard contents, private messages, or screenshots.',
  },
  {
    q: 'Does Momentum double-count time when both the Windows tracker and Chrome extension run together?',
    a: 'No. Momentum uses a server-side sweep-line interval engine that resolves overlapping windows cleanly. Active Chrome tab domains automatically take priority over coarse browser process windows so every minute is counted once.',
  },
  {
    q: 'Can I pause, resume, stop, or delete my tracked activity at any time?',
    a: 'Yes. Explicit consent is required before tracking activates. You can pause, resume, or stop tracking from the web dashboard, the Windows tray utility, or the Chrome extension popup, and you can export or permanently delete your data from Settings.',
  },
  {
    q: 'Can I customize whether a website like YouTube counts as Learning or Distracting?',
    a: 'Absolutely. Momentum ships with sensible starter rules, and every rule is editable or deletable. You can create domain-level and application-level rules tailored to your workflow.',
  },
  {
    q: 'What happens if an AI provider API key is unavailable?',
    a: 'Momentum includes a built-in deterministic rule-based analytics engine that automatically activates as a fallback, ensuring your Personal Productivity Coach, Distraction Analyzer, and Goal Planner always produce grounded recommendations from your real data.',
  },
]

export function LandingPage() {
  const { isAuthenticated } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const navLinks = [
    { label: 'Home', href: '#home' },
    { label: 'Features', href: '#features' },
    { label: 'How It Works', href: '#how-it-works' },
    { label: 'AI Insights', href: '#ai-insights' },
    { label: 'About', href: '#privacy' },
  ]

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* =====================================================================
          NAVBAR
      ===================================================================== */}
      <header className="sticky top-0 z-40 border-b border-slate-800/70 bg-navy-950/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#home" aria-label="Momentum Home">
            <BrandLogo dark />
          </a>

          <nav className="hidden items-center gap-7 md:flex">
            {navLinks.map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="text-sm font-medium text-slate-300 transition-colors hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {isAuthenticated ? (
              <Link to="/dashboard">
                <Button size="sm" className="bg-indigo-600 text-white hover:bg-indigo-500">
                  Go to Dashboard <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:text-white"
                >
                  Login
                </Link>
                <Link to="/register">
                  <Button size="sm" className="bg-indigo-600 text-white hover:bg-indigo-500">
                    Get Started
                  </Button>
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg p-2 text-slate-300 hover:bg-navy-800 md:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-800 bg-navy-950 px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              {navLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-navy-800"
                >
                  {item.label}
                </a>
              ))}
              <div className="mt-2 flex gap-2 border-t border-slate-800 pt-3">
                <Link to="/login" className="flex-1">
                  <Button variant="outlineDark" className="w-full">
                    Login
                  </Button>
                </Link>
                <Link to="/register" className="flex-1">
                  <Button className="w-full">Get Started</Button>
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* =====================================================================
          1. HERO SECTION (with real-time 3D WebGL orbital animation)
      ===================================================================== */}
      <section
        id="home"
        className="relative overflow-hidden bg-navy-950 pb-24 pt-20 text-white sm:pt-28"
      >
        <div className="hero-grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.28),_transparent_68%)]" />

        {/* Live Interactive 3D WebGL Productivity Engine */}
        <MomentumOrbit3D
          intensity="hero"
          className="absolute inset-0 h-full w-full opacity-80"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-4 py-1.5 text-xs font-semibold text-indigo-200 backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Automatic Desktop & Browser Intelligence · Privacy-First
            </div>

            <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]">
              Take Control of Your Time.{' '}
              <span className="bg-gradient-to-r from-indigo-400 via-sky-300 to-indigo-300 bg-clip-text text-transparent">
                Make Every Moment Count.
              </span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Momentum helps you understand your digital habits, track meaningful goals, eliminate
              distractions, and turn your time into measurable progress.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link to={isAuthenticated ? '/dashboard' : '/register'}>
                <Button
                  size="lg"
                  className="bg-indigo-600 px-7 text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-500"
                >
                  Get Started <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <a href="#features">
                <Button variant="outlineDark" size="lg" className="px-7">
                  Explore Features
                </Button>
              </a>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Native Windows Tracker + Chrome MV3 Extension
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Zero Keystroke or Screen Capture
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Row-Level Isolated PostgreSQL Storage
              </span>
            </div>
          </div>

          {/* =================================================================
              2. PRODUCT DASHBOARD PREVIEW (3D Interactive Tilted Frame)
          ================================================================= */}
          <div className="mt-16 sm:mt-20">
            <DashboardPreview3D />
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. AUTOMATIC ACTIVITY TRACKING (Windows + Chrome Dual Architecture)
      ===================================================================== */}
      <section id="features" className="border-b border-slate-100 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              Automatic Activity Tracking
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Seamless Visibility Across Desktop Apps & Active Browser Tabs
            </h2>
            <p className="mt-4 text-base text-slate-600">
              Desktop tracking captures your native Windows workflows while our Manifest V3 extension
              identifies exact active domains — merged without double-counting.
            </p>
          </div>

          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Cpu,
                badge: 'Windows Native Agent',
                title: 'Foreground App & Idle Detection',
                desc: 'Uses Win32 APIs (GetForegroundWindow, GetLastInputInfo) to aggregate active application sessions, detect idle time, and buffer offline when disconnected.',
                points: ['Smart 2–5s interval aggregation', 'Offline SQLite queue & auto-sync', 'Instant local tray Pause/Resume'],
              },
              {
                icon: Chrome,
                badge: 'Chrome MV3 Extension',
                title: 'Active Tab Domain Intelligence',
                desc: 'Measures only the foreground focused tab — never background open tabs — storing sanitized website domains with service-worker state recovery.',
                points: ['Tracks active domain only (no URLs)', 'Focus-loss & browser idle aware', 'Resilient across SW restarts'],
              },
              {
                icon: Layers,
                badge: 'Classification Engine',
                title: 'User-Controlled Rules',
                desc: 'Classify apps and domains across Productive, Development, Learning, Communication, Neutral, and Distracting — with full rule editing anytime.',
                points: ['Custom domain & process rules', 'Retroactive timeline reclassification', 'Zero locked permanent categories'],
              },
            ].map((item) => (
              <TiltCard3D
                key={item.title}
                maxTilt={5}
                className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-7 transition-shadow hover:border-indigo-200 hover:bg-white hover:shadow-xl hover:shadow-indigo-950/5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-indigo-300 shadow-sm">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
                    {item.badge}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-lg font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                <ul className="mt-5 space-y-2 border-t border-slate-200/70 pt-4 text-xs text-slate-600">
                  {item.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      {pt}
                    </li>
                  ))}
                </ul>
              </TiltCard3D>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          4. SMART GOAL MANAGEMENT & 5. FOCUS SESSIONS
      ===================================================================== */}
      <section className="bg-slate-50 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-stretch gap-8 lg:grid-cols-2">
            {/* Section 4: Smart Goal Management */}
            <TiltCard3D
              maxTilt={4}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
            >
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                  <Target className="h-3.5 w-3.5" />
                  Smart Goal Management
                </div>
                <h3 className="mt-4 font-display text-2xl font-bold text-slate-900">
                  Turn Long-Term Ambitions Into Trackable Hours
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Set target hours, deadlines, and structured sub-tasks with priorities. Link focus
                  sessions and tracked intervals deliberately — Momentum never assumes unrelated
                  computer time counts toward a goal.
                </p>
              </div>

              <div className="mt-7 space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-4">
                {[
                  { title: 'Learn Backend Development', meta: '15 / 40 hours · 37.5%', pct: 37.5, color: '#6366F1' },
                  { title: 'Ship Production Analytics', meta: '18.5 / 24 hours · 77%', pct: 77, color: '#10B981' },
                ].map((goal) => (
                  <div key={goal.title} className="rounded-lg bg-white p-3.5 shadow-sm">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-900">{goal.title}</span>
                      <span className="font-mono text-slate-500">{goal.meta}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${goal.pct}%`, backgroundColor: goal.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </TiltCard3D>

            {/* Section 5: Focus Sessions */}
            <TiltCard3D
              maxTilt={4}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-navy-900 p-8 text-white shadow-xl"
            >
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300">
                  <Timer className="h-3.5 w-3.5" />
                  Focus Sessions
                </div>
                <h3 className="mt-4 font-display text-2xl font-bold text-white">
                  Deep-Work Timers That Persist Across Every Reload
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Run Pomodoro sprints or custom deep-work blocks tied directly to a goal or task.
                  Server-backed timestamps keep elapsed and remaining time accurate even if you close
                  or refresh your browser.
                </p>
              </div>

              <div className="mt-7 flex items-center justify-between rounded-xl border border-slate-700/70 bg-navy-950/80 p-5">
                <div>
                  <p className="text-xs font-medium text-indigo-300">Active Pomodoro · Deep Work</p>
                  <p className="mt-1 font-mono text-4xl font-bold tracking-tight text-white">24:18</p>
                  <p className="mt-1 text-xs text-slate-400">Break reminder after 25m · Linked to Goal</p>
                </div>
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-400/40 bg-indigo-600/20 text-indigo-300">
                  <Play className="h-7 w-7 fill-indigo-400 text-indigo-400" />
                </div>
              </div>
            </TiltCard3D>
          </div>
        </div>
      </section>

      {/* =====================================================================
          6. AI PRODUCTIVITY COACH (3 Dedicated AI Engines)
      ===================================================================== */}
      <section id="ai-insights" className="relative overflow-hidden bg-navy-950 py-24 text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,_rgba(56,189,248,0.16),_transparent_55%)]" />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-semibold text-indigo-300">
              <Brain className="h-3.5 w-3.5" />
              AI Productivity Intelligence
            </div>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Three Purpose-Built AI Engines Grounded in Your Real Data
            </h2>
            <p className="mt-4 text-base text-slate-300">
              Not a generic chatbot. Every insight is validated against structured schemas, respects
              privacy boundaries, and includes a reliable deterministic fallback.
            </p>
          </div>

          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {[
              {
                tag: 'AI Engine 01',
                title: 'Personal Productivity Coach',
                desc: 'Analyzes your activity history, goal deficits, focus lengths, and daily balance to recommend exact next steps.',
                quote:
                  '“You spent 2h on development today, and your goal requires 3h. Schedule a 45-minute coding block tomorrow morning.”',
              },
              {
                tag: 'AI Engine 02',
                title: 'Smart Distraction Analyzer',
                desc: 'Pinpoints recurring distracting apps, peak distraction hours, rapid context switches, and focus interruptions without judgment.',
                quote:
                  '“Social media usage peaks between 8 PM and 10 PM. Consider scheduling a protected focus session before this window.”',
              },
              {
                tag: 'AI Engine 03',
                title: 'Intelligent Goal Planner',
                desc: 'Enter an ambition like “Learn Spring Boot in 30 days” to generate weekly milestones, tasks, and daily budgets you approve before saving.',
                quote:
                  '“4 weekly milestones · 12 concrete tasks · 60 min/day realistic cadence ready for one-click approval.”',
              },
            ].map((ai) => (
              <TiltCard3D
                key={ai.title}
                maxTilt={5}
                className="glass-navy flex flex-col justify-between rounded-2xl p-7"
              >
                <div>
                  <span className="font-mono text-xs font-semibold text-sky-400">{ai.tag}</span>
                  <h3 className="mt-3 font-display text-xl font-bold text-white">{ai.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-300">{ai.desc}</p>
                </div>
                <div className="mt-6 rounded-xl border border-indigo-400/20 bg-indigo-950/50 p-4 text-xs italic leading-relaxed text-indigo-200">
                  {ai.quote}
                </div>
              </TiltCard3D>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          7. DETAILED ANALYTICS
      ===================================================================== */}
      <section className="border-b border-slate-100 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
                Detailed Analytics & Reports
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Decision-Grade Time Telemetry Across Days, Weeks, and Months
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Inspect productive vs. distracting ratios, idle-time splits, top applications, most
                visited domains, hourly distraction peaks, and goal completion trends — all aligned
                strictly to your local timezone.
              </p>
              <div className="mt-8 grid grid-cols-2 gap-4">
                {[
                  { icon: BarChart3, label: 'Daily, Weekly & Monthly Views' },
                  { icon: Clock, label: 'Timezone-Exact Boundaries' },
                  { icon: Activity, label: 'Zero Interval Double-Counting' },
                  { icon: Target, label: 'Goal & Focus Session Trends' },
                ].map((feat) => (
                  <div
                    key={feat.label}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <feat.icon className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span className="text-xs font-semibold text-slate-800">{feat.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <TiltCard3D
              maxTilt={5}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-md"
            >
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">Category Time Distribution</span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  79% Productive Ratio
                </span>
              </div>
              <div className="space-y-3.5">
                {[
                  { label: 'Development (VS Code, GitHub)', pct: 46, color: '#6366F1' },
                  { label: 'Productive (Notion, Figma)', pct: 21, color: '#10B981' },
                  { label: 'Learning (Docs, Courses)', pct: 12, color: '#0EA5E9' },
                  { label: 'Communication (Gmail, Slack)', pct: 13, color: '#8B5CF6' },
                  { label: 'Distracting (Social Media)', pct: 8, color: '#F43F5E' },
                ].map((row) => (
                  <div key={row.label}>
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>{row.label}</span>
                      <span className="font-mono">{row.pct}%</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </TiltCard3D>
          </div>
        </div>
      </section>

      {/* =====================================================================
          8. HOW MOMENTUM WORKS
      ===================================================================== */}
      <section id="how-it-works" className="bg-slate-50 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              How Momentum Works
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              From Setup to Measurable Clarity in Four Steps
            </h2>
          </div>

          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '01',
                title: 'Create Account & Consent',
                desc: 'Register securely via Supabase Auth, set work hours and daily focus target, and choose explicit tracking preferences.',
              },
              {
                step: '02',
                title: 'Connect Local Trackers',
                desc: 'Link the lightweight Windows executable and Manifest V3 Chrome extension using revocable device tokens.',
              },
              {
                step: '03',
                title: 'Focus & Track Goals',
                desc: 'Run persistent Pomodoro sessions, organize tasks under measurable goals, and tailor custom classification rules.',
              },
              {
                step: '04',
                title: 'Act on AI Insights',
                desc: 'Review daily reports, uncover peak distraction windows, and approve structured AI plans for new goals.',
              },
            ].map((s) => (
              <TiltCard3D
                key={s.step}
                maxTilt={5}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 font-mono text-sm font-bold text-white shadow-sm">
                  {s.step}
                </span>
                <h3 className="mt-5 font-display text-base font-bold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </TiltCard3D>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          9. PRIVACY AND SECURITY
      ===================================================================== */}
      <section id="privacy" className="border-y border-slate-100 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-8 text-white shadow-2xl sm:p-12">
            <div className="grid items-center gap-10 lg:grid-cols-2">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Privacy & Security First
                </div>
                <h2 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
                  Transparent Tracking. Zero Surveillance.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                  Momentum is built for self-improvement — never hidden monitoring. You control when
                  tracking runs, what categories apply, and when data is exported or erased.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  {
                    icon: EyeOff,
                    title: 'Minimum Data Only',
                    desc: 'No keystrokes, passwords, clipboard contents, private messages, or screenshots — ever.',
                  },
                  {
                    icon: Lock,
                    title: 'Row Level Security',
                    desc: 'Supabase PostgreSQL RLS & JWT verification isolate every single record to its owner.',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Domain-Only Storage',
                    desc: 'Browser paths, query params, and window titles are stripped before persistence.',
                  },
                  {
                    icon: Activity,
                    title: 'Full User Control',
                    desc: 'Explicit consent, instant Pause/Resume/Stop controls, JSON export, and one-click deletion.',
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="rounded-xl border border-slate-700/70 bg-navy-950/60 p-4"
                  >
                    <card.icon className="h-5 w-5 text-indigo-400" />
                    <h3 className="mt-3 text-sm font-semibold text-white">{card.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{card.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          10. FREQUENTLY ASKED QUESTIONS
      ===================================================================== */}
      <section className="bg-slate-50 py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">FAQ</p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="mt-10 space-y-3">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx
              return (
                <div
                  key={faq.q}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow hover:shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900"
                    aria-expanded={isOpen}
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-indigo-600' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-slate-100 px-5 py-4 text-sm leading-relaxed text-slate-600">
                      {faq.a}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          11. CALL-TO-ACTION SECTION
      ===================================================================== */}
      <section className="relative overflow-hidden bg-navy-950 py-20 text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(99,102,241,0.28),_transparent_70%)]" />
        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Ready to Turn Your Daily Habits Into Measurable Momentum?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-slate-300">
            Create your private Momentum workspace, set your first goal, and start understanding
            where your focus truly goes.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link to={isAuthenticated ? '/dashboard' : '/register'}>
              <Button size="lg" className="bg-indigo-600 px-8 text-white hover:bg-indigo-500">
                Get Started Free <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/login">
              <Button variant="outlineDark" size="lg" className="px-8">
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* =====================================================================
          12. PROFESSIONAL FOOTER
      ===================================================================== */}
      <footer className="border-t border-slate-800 bg-navy-950 py-12 text-slate-400">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-4">
            <div className="md:col-span-2">
              <BrandLogo dark />
              <p className="mt-3 max-w-sm text-xs leading-relaxed text-slate-400">
                AI-powered goal-driven productivity and automatic activity tracking platform built
                with strict privacy boundaries and full user control.
              </p>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Platform
              </h4>
              <ul className="mt-3 space-y-2 text-xs">
                <li><a href="#features" className="hover:text-white">Activity Tracking</a></li>
                <li><a href="#how-it-works" className="hover:text-white">How It Works</a></li>
                <li><a href="#ai-insights" className="hover:text-white">AI Productivity Coach</a></li>
                <li><a href="#privacy" className="hover:text-white">Privacy & Security</a></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Account
              </h4>
              <ul className="mt-3 space-y-2 text-xs">
                <li><Link to="/login" className="hover:text-white">Login</Link></li>
                <li><Link to="/register" className="hover:text-white">Create Account</Link></li>
                <li><Link to="/dashboard" className="hover:text-white">Dashboard</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-800/80 pt-6 text-xs sm:flex-row">
            <p>© {new Date().getFullYear()} Momentum Productivity Platform. All rights reserved.</p>
            <p className="text-slate-500">Privacy-First · Zero Keystrokes · User-Owned Telemetry</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
