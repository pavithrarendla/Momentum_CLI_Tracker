# Momentum — Deployment & Distribution Guide

This guide covers local one-command Docker deployment and production cloud deployment across **Supabase**, **Render**, **Vercel**, **Windows (PyInstaller)**, and **Chrome**.

---

## 1. Hybrid Deployment Architecture

Momentum consists of **four distinct deployable units**:

| Component | Target Runtime | Why |
|---|---|---|
| **Web Frontend** (`frontend/`) | Vercel (or Nginx Docker container) | Static React + Vite SPA served over HTTPS CDN |
| **REST API & AI Engine** (`backend/`) | Render (or FastAPI Docker container) | Python FastAPI service holding backend-only AI & JWT verification keys |
| **Database & Auth** (`supabase/`) | Supabase (Managed PostgreSQL + Auth) | Managed Postgres with Row Level Security (RLS) and email/password auth |
| **Native Windows Tracker** (`windows-tracker/`) | Windows Host Executable (`.exe` via PyInstaller) | **Cannot run in a Linux Docker container** — requires direct access to host Win32 APIs (`GetForegroundWindow`, `GetWindowThreadProcessId`, `GetLastInputInfo`) |
| **Browser Tracker** (`chrome-extension/`) | Chrome Extension (Manifest V3) | Runs inside Chrome to inspect the focused active tab domain via `chrome.tabs`, `chrome.windows`, and `chrome.idle` |

Both local tracking components work identically against local development (`http://localhost:8000/api/v1`) AND against your deployed cloud backend (`https://your-api.onrender.com/api/v1`) simply by updating the API URL and Device Token.

---

## 2. Step 1 — Configure Supabase (Database + Auth)

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and execute the entire migration file:
   `supabase/migrations/001_initial_schema.sql`
   - Creates all 11 normalized tables with UUID PKs, foreign keys, indexes, check constraints, `updated_at` triggers, signup provisioning trigger (`handle_new_user`), and strict Row Level Security (`auth.uid() = user_id`).
3. Go to **Project Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL` & `VITE_SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY`
   - `JWT Secret` → `SUPABASE_JWT_SECRET` (**backend only!**)
4. Go to **Project Settings → Database → Connection String (URI)** and copy the PostgreSQL URI into `DATABASE_URL` (replace `postgresql://` with `postgresql+psycopg://` if using psycopg v3, though Momentum automatically normalizes `postgres://` and `postgresql://`).
5. Under **Authentication → URL Configuration**, add:
   - Site URL: `https://your-frontend.vercel.app` (or `http://localhost:5173` locally)
   - Redirect URLs:
     - `http://localhost:5173/dashboard`
     - `http://localhost:5173/reset-password`
     - `https://your-frontend.vercel.app/dashboard`
     - `https://your-frontend.vercel.app/reset-password`

> **Security Rule:** NEVER expose `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, or `AI_API_KEY` in `frontend/.env` or Vercel environment variables.

---

## 3. One-Command Local Deployment (Docker Compose)

1. Copy `.env.example` to `.env` in the repository root and fill in your Supabase & optional AI keys:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Start the full web stack (React + FastAPI) with one command:
   ```powershell
   docker compose up --build -d
   ```
3. Verify services:
   - Frontend Landing Page: `http://localhost:5173`
   - FastAPI Health Check: `http://localhost:8000/health`
   - FastAPI Swagger Docs: `http://localhost:8000/docs`
4. Shut down cleanly with one command:
   ```powershell
   docker compose down
   ```

---

## 4. Production Cloud Deployment

### A. One-Blueprint Deploy (Both Backend & Frontend on Render — Recommended)

1. Push this repository to GitHub (the root [`render.yaml`](../render.yaml) configures both `momentum-api` and `momentum-web`).
2. In [Render](https://render.com), click **New → Blueprint** and select this repository.
3. Render automatically wires `SECRET_KEY`, `$PORT`, SPA rewrites (`/* -> /index.html`), `CORS_ORIGIN_REGEX`, `VITE_API_BASE_URL`, and public Supabase frontend config (`/api/v1/auth/config`).
4. Enter only the **4 required backend secrets** when prompted:
   - `DATABASE_URL` (`postgresql+psycopg://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres`)
   - `SUPABASE_URL` (`https://PROJECT_REF.supabase.co`)
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_JWT_SECRET`
5. *(Optional)* In the `momentum-api` Render Dashboard:
   - Add `AI_API_KEY` (and set `AI_PROVIDER` / `AI_MODEL` if not using OpenAI `gpt-4o-mini`); without `AI_API_KEY`, Momentum automatically uses its built-in rule-based insights engine.
   - Add custom frontend domains to `CORS_ORIGINS` (comma-separated) if you attach a custom domain or rename `momentum-web`.
6. Update **Supabase → Authentication → URL Configuration** with your deployed `https://momentum-web*.onrender.com` URL and `/dashboard`, `/reset-password` redirect URLs.

### B. Manual Render Setup (Without Blueprint)

- **Backend (`Web Service` — Docker)**: Context `backend`, Dockerfile `backend/Dockerfile`, Health Check Path `/health`. Set `APP_ENV=production`, `ALLOW_LOCAL_DEV_AUTH=false`, `SECRET_KEY`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, and `CORS_ORIGINS=https://<your-frontend>.onrender.com`. (`$PORT` is detected automatically by `backend/Dockerfile`.)
- **Frontend (`Static Site`)**: Root Directory `frontend`, Build Command `npm ci --include=dev && npm run build`, Publish Directory `dist`, Rewrite `/*` → `/index.html`. Set `VITE_API_BASE_URL=https://<your-backend>.onrender.com` (the app appends `/api/v1` and fetches public Supabase URL/anon key automatically, or you can set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` explicitly at build time).

### C. Alternative: Deploy React Frontend to Vercel

1. In [Vercel](https://vercel.com), click **Add New → Project** and import your GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Vercel reads `frontend/vercel.json` automatically (`npm run build`, output `dist`, SPA rewrites, security headers).
4. Set Public Environment Variables in Vercel:
   - `VITE_API_BASE_URL=https://your-render-service.onrender.com/api/v1`
   - `VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<supabase-anon-public-key>`
5. Deploy! Confirm the public landing page loads at `/` without login.

---

## 5. Packaging & Distributing the Native Windows Tracker

Because desktop tracking requires Windows Win32 APIs, package it on Windows with PyInstaller:

```powershell
cd windows-tracker
python -m pip install -r requirements.txt
python build_exe.py
```

The standalone executable is generated at:
`windows-tracker/dist/MomentumTracker.exe`

You can attach `MomentumTracker.exe` to a GitHub Release so users can download and run it on Windows, then connect it using a revocable Device Token generated under **Momentum → Activity Tracking → Windows & Chrome Trackers**.

---

## 6. Distributing the Chrome Extension (Manifest V3)

### Developer / Private Distribution
1. Zip or share the `chrome-extension/` folder.
2. Open `chrome://extensions`, toggle **Developer mode**, click **Load unpacked**, and select `chrome-extension/`.
3. Update `manifest.json` `host_permissions` if you deploy the backend to a custom domain outside `*.onrender.com`.

### Chrome Web Store Distribution
1. Verify `manifest.json` `host_permissions` includes your production API domain.
2. Zip the contents of `chrome-extension/` (excluding `tests/` and `README.md`).
3. Submit the zip package through the Chrome Web Store Developer Dashboard with Momentum's privacy disclosure (domain-only tracking, explicit user consent, no page content collection).
