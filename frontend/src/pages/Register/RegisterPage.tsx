import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Lock, Mail, User } from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Primitives'
import { MomentumOrbit3D } from '@/components/three/MomentumOrbit3D'
import { useAuth } from '@/context/AuthContext'

export function RegisterPage() {
  const { signUp, authMode, isLoading } = useAuth()
  const navigate = useNavigate()

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verificationSent, setVerificationSent] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const res = await signUp(email.trim(), password, fullName.trim())
      if (res.needsVerification) {
        setVerificationSent(true)
      } else {
        navigate('/onboarding', { replace: true })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account')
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
          <p className="text-xs font-semibold uppercase tracking-widest text-sky-400">
            Start Your Momentum
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight">
            Build calm, measurable focus habits backed by real activity intelligence.
          </h1>
          <ul className="mt-5 space-y-2.5 text-sm text-slate-300">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Guided 2-minute onboarding & explicit consent controls
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Native Windows tracker + Chrome MV3 browser extension
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Personal Productivity Coach, Distraction Analyzer & Goal Planner
            </li>
          </ul>
        </div>
        <p className="relative z-10 text-xs text-slate-500">
          Secured by Supabase Authentication & Row Level Security
        </p>
      </div>

      {/* Right Form */}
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
            {verificationSent ? (
              <div className="py-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
                  Verify your email address
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  We sent a confirmation link to <strong>{email}</strong>. Open the link to verify
                  your account and begin onboarding.
                </p>
                <Link to="/login" className="mt-6 inline-block">
                  <Button>Continue to Login</Button>
                </Link>
              </div>
            ) : (
              <>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Create your account
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  Get started with Momentum — you will configure goals and tracking preferences next.
                </p>

                {!isLoading && authMode === 'local_dev' && (
                  <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800">
                    <strong>Local Dev Mode Active:</strong> Creates a local workspace backed by the
                    FastAPI database. Configure Supabase env vars to enable live cloud auth.
                  </div>
                )}

                {error && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700" role="alert">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                  <div>
                    <label htmlFor="reg-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Full name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        id="reg-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Work or personal email
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        id="reg-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="alex@example.com"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        id="reg-password"
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-confirm" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <Input
                        id="reg-confirm"
                        type="password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <Button type="submit" disabled={submitting} className="w-full" size="lg">
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Account
                  </Button>
                </form>

                <p className="mt-5 text-center text-xs text-slate-500">
                  Already have an account?{' '}
                  <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
                    Sign in
                  </Link>
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
