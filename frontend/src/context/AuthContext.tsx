import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authApi, extractApiError, getAuthToken, setAuthToken } from '@/services/api'
import { configureSupabaseClient, getSupabaseClient } from '@/services/supabase'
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
  const [authMode, setAuthMode] = useState<'supabase' | 'local_dev'>(() =>
    getSupabaseClient() ? 'supabase' : 'local_dev'
  )
  const configPromiseRef = useRef<Promise<SupabaseClient | null> | null>(null)

  const resolveSupabaseClient = useCallback(async (): Promise<SupabaseClient | null> => {
    const existing = getSupabaseClient()
    if (existing) {
      setAuthMode('supabase')
      return existing
    }

    if (!configPromiseRef.current) {
      configPromiseRef.current = authApi
        .getConfig()
        .then((cfg) => {
          if (cfg?.supabase_configured && cfg.supabase_url && cfg.supabase_anon_key) {
            const configured = configureSupabaseClient(cfg.supabase_url, cfg.supabase_anon_key)
            if (configured) {
              setAuthMode('supabase')
            }
            return configured
          }
          return null
        })
        .catch(() => {
          configPromiseRef.current = null
          return null
        })
    }

    return configPromiseRef.current
  }, [])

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
    let unsubscribe: (() => void) | undefined

    async function bootstrap() {
      try {
        const client = await resolveSupabaseClient()
        if (!active) return

        if (client) {
          const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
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
          unsubscribe = () => sub.subscription.unsubscribe()

          const { data } = await client.auth.getSession()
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

    void bootstrap()

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [refreshAccount, resolveSupabaseClient])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const client = await resolveSupabaseClient()
      if (client) {
        const { data, error } = await client.auth.signInWithPassword({ email, password })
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
    [refreshAccount, resolveSupabaseClient]
  )

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      const client = await resolveSupabaseClient()
      if (client) {
        const { data, error } = await client.auth.signUp({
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
    [refreshAccount, resolveSupabaseClient]
  )

  const signOut = useCallback(async () => {
    const client = getSupabaseClient()
    if (client) {
      await client.auth.signOut()
    }
    setAuthToken(null)
    setProfile(null)
    setTrackingSettings(null)
    setDevices([])
  }, [])

  const requestPasswordReset = useCallback(
    async (email: string) => {
      const client = await resolveSupabaseClient()
      if (client) {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        })
        if (error) throw new Error(error.message)
        return
      }
      // Clear explanation in local dev mode
      throw new Error(
        'Password reset emails require Supabase Auth configuration on the backend (SUPABASE_URL and SUPABASE_ANON_KEY) or frontend/.env.'
      )
    },
    [resolveSupabaseClient]
  )

  const updatePassword = useCallback(
    async (newPassword: string) => {
      const client = await resolveSupabaseClient()
      if (client) {
        const { error } = await client.auth.updateUser({ password: newPassword })
        if (error) throw new Error(error.message)
        return
      }
      throw new Error('Configure Supabase Auth to update managed account passwords.')
    },
    [resolveSupabaseClient]
  )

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
