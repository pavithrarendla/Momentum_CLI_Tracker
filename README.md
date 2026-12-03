# Momentum — AI-Powered Goal-Driven Productivity & Automatic Activity Tracking Platform

Momentum is an end-to-end, privacy-first productivity platform combining a modern 3D-animated React SaaS web application, a modular FastAPI backend, Supabase PostgreSQL with Row Level Security, a native Windows Win32 activity tracker, a Manifest V3 Chrome extension, timezone-safe analytics, and three structured AI productivity engines.

---

## Key Capabilities

1. **Public SaaS Landing Page (`/`)**: 12-section product showcase featuring real-time Three.js 3D orbital productivity animations, an interactive 3D tilted dashboard preview, FAQ accordion, privacy overview, and responsive navigation — loads by default without requiring login.
2. **Supabase Authentication & Onboarding**: Registration, login, logout, forgot/reset password, protected dashboard routes, persistent sessions, and a 4-step onboarding wizard with explicit tracking consent. No user passwords are ever stored in the application database.
3. **Automatic Windows Activity Tracker (`windows-tracker/`)**: Native Python Win32 agent (`GetForegroundWindow`, `GetWindowThreadProcessId`, `GetLastInputInfo`, `psutil`) with session aggregation, idle detection, SQLite offline buffering, auto-reconnect sync, local Tkinter status/control window, and PyInstaller `.exe` packaging.
4. **Chrome Extension — Manifest V3 (`chrome-extension/`)**: Tracks only the active foreground tab domain (never background tabs, full URLs, passwords, or page contents), handles window focus loss and idle state, survives MV3 service-worker suspension via `chrome.storage.local` + `chrome.alarms`, and syncs securely with FastAPI.
5. **Customizable Activity Classification Engine**: Six categories (`productive`, `development`, `learning`, `communication`, `neutral`, `distracting`) with full user CRUD over app and domain rules and retroactive reclassification.
6. **Goals, Tasks & Persistent Focus Timer**: Target hours, deadlines, task priorities, Pomodoro & custom timers with a 3D kinetic focus sphere, server-backed reload persistence, overlap protection, break reminders, and automatic goal hour crediting.
7. **Non-Overlapping Analytics & Reports**: Daily, weekly, and monthly Recharts dashboards powered by a sweep-line interval resolver that merges overlapping Windows browser processes with granular Chrome extension tab intervals so no minute is ever counted twice.
8. **Three Grounded AI Productivity Engines**:
   - **Personal Productivity Coach** (daily summary, score assessment, goal pacing, next steps)
   - **Smart Distraction Analyzer** (recurring distractions, peak time windows, rapid switches, constructive fixes)
   - **Intelligent Goal Planner** (weekly milestones, tasks, daily budget with review-and-approve persistence)
   - Configurable LLM provider (`openai`, `gemini`, `openai_compatible`) with Pydantic schema validation, caching, daily quotas, and automatic deterministic rule-based fallback.

---

## Repository Architecture

```text
├── frontend/             # React 18 + Vite + TypeScript + Tailwind + shadcn/ui + Three.js + Recharts
├── backend/              # Python FastAPI + Pydantic v2 + SQLAlchemy + Supabase JWT & Device Token Auth
├── supabase/migrations/  # Complete 11-table PostgreSQL schema, triggers, indexes & strict RLS policies
├── windows-tracker/      # Native Windows Win32 background tracker + Tkinter GUI + PyInstaller spec
├── chrome-extension/     # Chrome Manifest V3 active-tab tracker + popup UI + automated Node tests
├── deployment/           # Render blueprint & complete Docker/Vercel/Render/Supabase deployment guide
├── docker-compose.yml    # One-command local deployment (React + FastAPI)
└── .env.example          # Environment configuration template
```

---

## Quick Start (Local Development)

### 1. Environment Configuration
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```
Fill in your Supabase credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`) and optional `AI_API_KEY`.
- If Supabase variables are left blank locally while `ALLOW_LOCAL_DEV_AUTH=true`, Momentum runs cleanly in Local Dev Mode backed by SQLite so you can test the entire stack immediately before connecting cloud Supabase.

### 2. Run Backend (FastAPI)
```powershell
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
- Swagger UI: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

### 3. Run Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
- Public Landing Page: `http://localhost:5173`

### 4. Run Native Windows Tracker
```powershell
cd windows-tracker
pip install -r requirements.txt
python -m momentum_tracker.main
```
Or build a standalone Windows executable:
```powershell
python build_exe.py
# Output: windows-tracker/dist/MomentumTracker.exe
```

### 5. Load Chrome Extension (Manifest V3)
1. Navigate to `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `chrome-extension/`.
3. Generate a **Chrome Extension** device token in **Dashboard → Activity Tracking → Windows & Chrome Trackers** and paste it into the extension popup.

---

## Running All Automated Tests

```powershell
# 1. FastAPI Backend Tests (auth, CRUD, isolation, dedup, overlap math, focus, AI fallback)
pytest backend/tests -v

# 2. Frontend TypeScript Build & Vitest Component Tests
npm --prefix frontend run build
npm --prefix frontend run test

# 3. Native Windows Tracker Tests (live Win32 detection, switching, idle, pause/resume, offline buffer)
pytest windows-tracker/tests -v

# 4. Chrome Extension Manifest V3 Tests (domains, active-tab only, focus loss, idle, SW recovery)
node --test chrome-extension/tests/tracker_core.test.mjs
```

---

## Privacy & Security Invariants

- **Zero Surveillance**: Never collects keystrokes, passwords, clipboard contents, private messages, or screenshots.
- **Minimal Metadata**: Strips browser URLs down to hostnames only and never persists window titles by default.
- **Explicit Consent & Full Control**: Automatic tracking requires user consent and supports instant Start / Pause / Resume / Stop, JSON data export, and one-click history/workspace deletion.
- **Strict Tenant Isolation**: Every query is scoped to the authenticated user on the backend and enforced by PostgreSQL Row Level Security (`auth.uid() = user_id`) in Supabase.
- **Hashed Device Tokens**: Tracker tokens (`mmt_...`) are stored only as SHA-256 hashes and are strictly scoped to `/api/v1/tracking/*`.

---

## Deployment

See [`deployment/README.md`](deployment/README.md) for complete instructions for:
- One-command local Docker (`docker compose up --build -d` / `docker compose down`)
- Supabase SQL migrations & Auth configuration
- Render (FastAPI backend) & Vercel (React frontend)
- PyInstaller Windows `.exe` builds & Chrome Extension distribution
