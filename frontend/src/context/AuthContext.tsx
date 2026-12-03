import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authApi, extractApiError, getAuthToken, setAuthToken } from '@/services/api'
import { isSupabaseConfigured, supabase } from '@/services/supabase'
import type { Profile, TrackingDevice, TrackingSettings } from '@/types'

interface AuthContextValue {
  isAuthenticated: boolean
  isLoading: boolean
  authMode: 'supabase' | 'local_dev'
  profile: Profile | null
  trackingSettings: TrackingSettings | null
  devices: TrackingDevice[]
  signIn: (email: string, password: string) => Promise<{ needsVerification?: boolean }>
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsVerification?: boolean }>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (newPassword: string) => Promise<void>
  refreshAccount: () => Promise<void>
  setTrackingSettingsState: (settings: TrackingSettings) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [trackingSettings, setTrackingSettings] = useState<TrackingSettings | null>(null)
  const [devices, setDevices] = useState<TrackingDevice[]>([])
  const authMode: 'supabase' | 'local_dev' = isSupabaseConfigured ? 'supabase' : 'local_dev'

  const refreshAccount = useCallback(async () => {
    const token = getAuthToken()
    if (!token) {
      setProfile(null)
      setTrackingSettings(null)
      setDevices([])
      return
    }
    try {
      const me = await authApi.getMe()
      setProfile(me.profile)
      setTrackingSettings(me.tracking_settings)
      setDevices(me.devices)
    } catch {
      setAuthToken(null)
      setProfile(null)
      setTrackingSettings(null)
      setDevices([])
    }
  }, [])

  useEffect(() => {
    let active = true

    async function bootstrap() {
      try {
        if (isSupabaseConfigured && supabase) {
          const { data } = await supabase.auth.getSession()
          const accessToken = data.session?.access_token || null
          setAuthToken(accessToken)
          if (accessToken) {
            await refreshAccount()
          }
        } else {
          const existing = getAuthToken()
          if (existing) {
            await refreshAccount()
          }
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    bootstrap()

    if (isSupabaseConfigured && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        const nextToken = session?.access_token || null
        setAuthToken(nextToken)
        if (nextToken) {
          void refreshAccount()
        } else {
          setProfile(null)
          setTrackingSettings(null)
          setDevices([])
        }
      })
      return () => {
        active = false
        sub.subscription.unsubscribe()
      }
    }

    return () => {
      active = false
    }
  }, [refreshAccount])

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.message)
        if (data.session?.access_token) {
          setAuthToken(data.session.access_token)
          await refreshAccount()
        }
        return {}
      }

      // Local development session when Supabase keys are not yet configured
      // Passwords are never persisted to any local application database.
      if (!password || password.length < 6) {
        throw new Error('Password must be at least 6 characters.')
      }
      try {
        const res = await authApi.createDevSession(email)
        setAuthToken(res.access_token)
        await refreshAccount()
        return {}
      } catch (err) {
        throw new Error(extractApiError(err, 'Unable to sign in'))
      }
    },
    [refreshAccount]
  )

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/dashboard`,
          },
        })
        if (error) throw new Error(error.message)
        if (data.session?.access_token) {
          setAuthToken(data.session.access_token)
          await refreshAccount()
          return { needsVerification: false }
        }
        return { needsVerification: true }
      }

      if (!password || password.length < 6) {
        throw new Error('Password must be at least 6 characters.')
      }
      try {
        const res = await authApi.createDevSession(email, fullName)
        setAuthToken(res.access_token)
        await refreshAccount()
        return { needsVerification: false }
      } catch (err) {
        throw new Error(extractApiError(err, 'Unable to register account'))
      }
    },
    [refreshAccount]
  )

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut()
    }
    setAuthToken(null)
    setProfile(null)
    setTrackingSettings(null)
    setDevices([])
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) throw new Error(error.message)
      return
    }
    // Clear explanation in local dev mode
    throw new Error(
      'Password reset emails require Supabase Auth configuration in frontend/.env (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).'
    )
  }, [])

  const updatePassword = useCallback(async (newPassword: string) => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw new Error(error.message)
      return
    }
    throw new Error('Configure Supabase Auth to update managed account passwords.')
  }, [])

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated: Boolean(profile),
        isLoading,
        authMode,
        profile,
        trackingSettings,
        devices,
        signIn,
        signUp,
        signOut,
        requestPasswordReset,
        updatePassword,
        refreshAccount,
        setTrackingSettingsState: setTrackingSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
