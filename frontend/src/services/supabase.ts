import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export function hasValidSupabaseConfig(url: string, anonKey: string): boolean {
  const cleanUrl = url.trim()
  const cleanKey = anonKey.trim()
  return Boolean(
    cleanUrl &&
      cleanKey &&
      !cleanUrl.includes('your-project-ref') &&
      !cleanKey.includes('your-supabase-anon')
  )
}

function buildClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
}

let cachedUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim()
let cachedKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()
let clientInstance: SupabaseClient | null = hasValidSupabaseConfig(cachedUrl, cachedKey)
  ? buildClient(cachedUrl, cachedKey)
  : null

export function getSupabaseClient(): SupabaseClient | null {
  return clientInstance
}

export function configureSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  const cleanUrl = url.trim()
  const cleanKey = anonKey.trim()
  if (!hasValidSupabaseConfig(cleanUrl, cleanKey)) {
    return clientInstance
  }
  if (clientInstance && cachedUrl === cleanUrl && cachedKey === cleanKey) {
    return clientInstance
  }
  cachedUrl = cleanUrl
  cachedKey = cleanKey
  clientInstance = buildClient(cleanUrl, cleanKey)
  return clientInstance
}
