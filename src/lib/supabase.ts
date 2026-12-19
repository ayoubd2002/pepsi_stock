import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

/** null until the project is configured in .env.local — the app then works fully offline (no login).
 *  With a project, everyone signs in (accounts are made by the admin); the session is kept on the
 *  device so the app still opens offline. */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'depot.auth' } }) : null

export const cloudConfigured = supabase !== null
