import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { db, SYNCED_TABLES } from '../db/schema'
import { pushPending, setSyncAllowed, syncSettled } from '../db/sync'

export type Role = 'admin' | 'seller'

export interface Profile {
  id: string
  username: string
  role: Role
  worker_id: string | null
  display_name: string
  active: boolean
}

export type AuthState =
  | { status: 'local' } // no cloud project: no login, full access (offline-only installs)
  | { status: 'loading' }
  | { status: 'signed_out'; message?: string }
  | { status: 'signed_in'; profile: Profile }

/** Accounts sign in with a username; Supabase Auth stores it as this address (no mail is sent). */
export const emailOf = (username: string) => `${username.trim().toLowerCase()}@users.depot.app`

const PROFILE_KEY = 'depot.profile'
const LAST_USER_KEY = 'depot.lastUser'

let state: AuthState = supabase ? { status: 'loading' } : { status: 'local' }
const subs = new Set<() => void>()
function set(next: AuthState) {
  state = next
  subs.forEach((f) => f())
}
export const getAuth = () => state
export function useAuth(): AuthState {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb) }, getAuth)
}

/** Role for the UI. Local installs (no cloud) act as admin. */
export function useRole(): Role | null {
  const a = useAuth()
  if (a.status === 'local') return 'admin'
  return a.status === 'signed_in' ? a.profile.role : null
}

export const isSignedIn = () => state.status === 'signed_in'

const cachedProfile = (): Profile | null => {
  try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') } catch { return null }
}

/** Local copy of the data belongs to one account: wipe it when another account signs in. */
async function clearLocalData() {
  await db.transaction('rw', [...SYNCED_TABLES.map((t) => db.table(t)), db.outbox, db.sync_state], async () => {
    for (const t of SYNCED_TABLES) await db.table(t).clear()
    await db.outbox.clear()
    await db.sync_state.clear()
  })
}

/** Read the account's profile. Offline: use the copy saved at the last sign-in. */
async function loadProfile(userId: string): Promise<Profile | 'disabled' | null> {
  const { data, error } = await supabase!.from('profiles').select('id, username, role, worker_id, display_name, active').eq('id', userId).maybeSingle()
  if (error) {
    const c = cachedProfile()
    return c && c.id === userId ? c : null
  }
  if (!data || !data.active) return 'disabled'
  localStorage.setItem(PROFILE_KEY, JSON.stringify(data))
  return data as Profile
}

async function enter(userId: string) {
  const p = await loadProfile(userId)
  if (p === 'disabled') {
    await supabase!.auth.signOut()
    localStorage.removeItem(PROFILE_KEY)
    return set({ status: 'signed_out', message: 'هذا الحساب غير مفعّل. اتصل بالمسؤول.' })
  }
  if (!p) return set({ status: 'signed_out', message: 'تعذّر الاتصال. تحقق من الإنترنت وأعد المحاولة.' })
  if (localStorage.getItem(LAST_USER_KEY) !== userId) {
    // another account used this device before (or first sign-in): start from a clean copy
    // (rows created before accounts existed, with no owner, stay only if it is the first sign-in by an admin)
    const first = localStorage.getItem(LAST_USER_KEY) === null
    if (!(first && p.role === 'admin')) {
      // first send what this device still has queued (what the account is allowed to write gets through)
      setSyncAllowed(true)
      await pushPending()
      setSyncAllowed(false)
      await syncSettled()
      await clearLocalData()
    }
    localStorage.setItem(LAST_USER_KEY, userId)
  }
  set({ status: 'signed_in', profile: p })
  setSyncAllowed(true)
}

let started = false
/** Restore the saved session (works offline) and follow sign-in / sign-out. */
export function startAuth() {
  if (!supabase || started) return
  started = true
  void supabase.auth.getSession().then(({ data }) => {
    if (data.session) void enter(data.session.user.id)
    else set({ status: 'signed_out' })
  })
  supabase.auth.onAuthStateChange((event, session) => {
    if ((event === 'SIGNED_OUT' || (event === 'TOKEN_REFRESHED' && !session)) && state.status !== 'signed_out') {
      setSyncAllowed(false)
      set({ status: 'signed_out' })
    }
  })
}

export async function signIn(username: string, password: string): Promise<string | null> {
  if (!supabase) return null
  const u = username.trim().toLowerCase()
  if (!u || !password) return 'أدخل اسم المستخدم وكلمة السر'
  const { data, error } = await supabase.auth.signInWithPassword({ email: emailOf(u), password })
  if (error || !data.user) {
    if (!navigator.onLine) return 'لا يوجد اتصال بالإنترنت. الدخول أول مرة يحتاج الإنترنت.'
    if (/banned/i.test(error?.message ?? '')) return 'هذا الحساب معطّل. اتصل بالمسؤول.'
    return 'اسم المستخدم أو كلمة السر غير صحيحة'
  }
  set({ status: 'loading' })
  await enter(data.user.id)
  return null
}

/** Sign out. Local data is removed (another account may use this device next). */
export async function signOut() {
  if (!supabase) return
  await pushPending()
  setSyncAllowed(false)
  await syncSettled()
  await supabase.auth.signOut({ scope: 'local' })
  localStorage.removeItem(PROFILE_KEY)
  localStorage.removeItem(LAST_USER_KEY)
  await clearLocalData()
  set({ status: 'signed_out' })
}

export async function pendingChanges(): Promise<number> {
  return db.outbox.count()
}

/** Call the account-management function (admin actions, own password). */
export async function manageUsers(body: Record<string, unknown>): Promise<{ ok: true; id?: string } | { error: string }> {
  if (!supabase) return { error: 'غير متصل بالسحابة' }
  if (!navigator.onLine) return { error: 'لا يوجد اتصال بالإنترنت' }
  const { data, error } = await supabase.functions.invoke('manage-users', { body })
  if (data?.error) return { error: data.error }
  if (error) {
    // non-2xx: the message is in the response body
    try {
      const ctx = (error as { context?: Response }).context
      const j = ctx ? await ctx.json() : null
      if (j?.error) return { error: j.error }
    } catch { /* ignore */ }
    return { error: 'تعذّر الاتصال بالخادم' }
  }
  return data
}
