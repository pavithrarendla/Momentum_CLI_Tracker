import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Lock, Mail } from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Primitives'
import { MomentumOrbit3D } from '@/components/three/MomentumOrbit3D'
import { useAuth } from '@/context/AuthContext'

export function LoginPage() {
  const { signIn, requestPasswordReset, authMode, isLoading } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login' | 'forgot'>('login')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setSubmitting(true)
    try {
      if (mode === 'forgot') {
        await requestPasswordReset(email.trim())
        setInfo('Password reset link sent. Please check your inbox.')
      } else {
        await signIn(email.trim(), password)
        navigate('/dashboard', { replace: true })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left 3D Visual Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-950 p-10 text-white lg:flex">
        <MomentumOrbit3D intensity="subtle" className="absolute inset-0 h-full w-full opacity-90" />
        <div className="relative z-10">
          <Link to="/">
            <BrandLogo dark />
          </Link>
        </div>
        <div className="relative z-10 max-w-md">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            Welcome Back
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight">
            Return to your goals, live timelines, and AI focus coaching.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Every workspace is protected by Row Level Security and explicit user-controlled
            tracking preferences.
          </p>
        </div>
        <p className="relative z-10 text-xs text-slate-500">
          Momentum · Privacy-First Productivity Intelligence
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="flex flex-col justify-center bg-slate-50 px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between">
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
            </Link>
            <div className="lg:hidden">
              <BrandLogo />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to Momentum' : 'Reset your password'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'login'
                ? 'Enter your credentials to access your productivity dashboard.'
                : 'Enter your account email to receive a secure Supabase recovery link.'}
            </p>

            {!isLoading && authMode === 'local_dev' && (
              <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800">
                <strong>Local Development Mode:</strong> Supabase credentials are not configured in{' '}
                <code className="font-mono">frontend/.env</code> yet. Sign in with any valid email &
                6+ char password to test locally (no passwords are stored in the database).
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{info}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="pl-9"
                  />
                </div>
              </div>

              {mode === 'login' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot')
                        setError(null)
                        setInfo(null)
                      }}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="login-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-9"
                    />
                  </div>
                </div>
              )}

              <Button type="submit" disabled={submitting} className="w-full" size="lg">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Sign In' : 'Send Reset Link'}
              </Button>
            </form>

            {mode === 'forgot' ? (
              <p className="mt-5 text-center text-xs text-slate-500">
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login')
                    setError(null)
                    setInfo(null)
                  }}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Back to Login
                </button>
              </p>
            ) : (
              <p className="mt-5 text-center text-xs text-slate-500">
                New to Momentum?{' '}
                <Link to="/register" className="font-semibold text-indigo-600 hover:underline">
                  Create an account
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
