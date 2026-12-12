import { useSyncExternalStore } from 'react'
import { db, SYNCED_TABLES, type TableName } from './schema'
import { supabase } from '../lib/supabase'

export type SyncPhase = 'disabled' | 'signed_out' | 'idle' | 'syncing' | 'error'
export interface SyncStatus {
  phase: SyncPhase
  lastSync: string | null
  error: string | null
  email: string | null
}

let status: SyncStatus = {
  phase: supabase ? 'signed_out' : 'disabled',
  lastSync: localStorage.getItem('depot.lastSync'),
  error: null,
  email: null,
}
const subs = new Set<() => void>()
function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch }
  subs.forEach((f) => f())
}
export function useSyncStatus() {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb) }, () => status)
}

const PAGE = 1000
/** Re-read a small window before the last pull so rows committed slightly late are not missed. */
const OVERLAP_MS = 60_000

/** Push: send queued changes (latest version per row), then remove only what was sent. */
async function push() {
  const rows = await db.outbox.orderBy('seq').toArray()
  if (rows.length === 0) return
  const byTable = new Map<string, Map<string, unknown>>()
  for (const r of rows) {
    if (!byTable.has(r.table_name)) byTable.set(r.table_name, new Map())
    byTable.get(r.table_name)!.set(r.row_id, r.payload) // later entries win
  }
  for (const [table, map] of byTable) {
    const payload = [...map.values()].map((p) => {
      const { owner_id: _o, ...rest } = p as Record<string, unknown>
      void _o
      return rest
    })
    for (let i = 0; i < payload.length; i += 500) {
      const { error } = await supabase!.from(table).upsert(payload.slice(i, i + 500), { onConflict: 'id' })
      if (error) throw new Error(`${table}: ${error.message}`)
    }
  }
  const sent = rows.map((r) => r.seq!)
  await db.outbox.bulkDelete(sent)
}

/** Pull: fetch rows changed on the server since last time; skip rows with local pending edits. */
async function pull() {
  for (const table of SYNCED_TABLES) {
    const state = await db.sync_state.get(table)
    let since = state?.last_pulled_at ?? '1970-01-01T00:00:00Z'
    if (state) since = new Date(new Date(since).getTime() - OVERLAP_MS).toISOString()
    let maxSeen = state?.last_pulled_at ?? null
    for (let page = 0; ; page++) {
      const { data, error } = await supabase!
        .from(table)
        .select('*')
        .gt('updated_at', since)
        .order('updated_at', { ascending: true })
        .order('id', { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1)
      if (error) throw new Error(`${table}: ${error.message}`)
      if (!data || data.length === 0) break
      await saveRemote(table, data)
      maxSeen = data[data.length - 1].updated_at as string
      if (data.length < PAGE) break
    }
    if (maxSeen) await db.sync_state.put({ key: table, last_pulled_at: maxSeen })
  }
}

async function saveRemote(table: TableName, data: Record<string, unknown>[]) {
  const t = db.table(table)
  await db.transaction('rw', t, db.outbox, async () => {
    const pending = new Set(
      (await db.outbox.where('table_name').equals(table).toArray()).map((r) => r.row_id),
    )
    const rows = data
      .filter((r) => !pending.has(r.id as string))
      .map((r) => {
        const { owner_id: _o, ...rest } = r
        void _o
        // Postgres returns null for empty optional columns; keep Dexie rows clean
        for (const k of Object.keys(rest)) if (rest[k] === null) delete rest[k]
        return rest
      })
    if (rows.length) await t.bulkPut(rows)
  })
}

let running: Promise<void> | null = null
let again = false

/** Push then pull. Safe to call often: concurrent calls are merged. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    try {
      do {
        again = false
        if (!supabase) return
        const { data } = await supabase.auth.getSession()
        if (!data.session) { setStatus({ phase: 'signed_out', email: null }); return }
        if (!navigator.onLine) { setStatus({ phase: 'idle' }); return }
        setStatus({ phase: 'syncing', email: data.session.user.email ?? null })
        await push()
        await pull()
        const now = new Date().toISOString()
        localStorage.setItem('depot.lastSync', now)
        setStatus({ phase: 'idle', lastSync: now, error: null })
      } while (again)
    } catch (e) {
      setStatus({ phase: 'error', error: e instanceof Error ? e.message : String(e) })
    } finally {
      running = null
    }
  })()
  return running
}

let debounce: ReturnType<typeof setTimeout> | undefined
function scheduleSoon() {
  clearTimeout(debounce)
  debounce = setTimeout(() => void syncNow(), 2000)
}

let started = false
/** Start background sync: on open, every 30 s, when back online, and shortly after each local change. */
export function startSync() {
  if (started || !supabase) return
  started = true
  supabase.auth.onAuthStateChange((_event, session) => {
    setStatus({ email: session?.user.email ?? null, phase: session ? status.phase === 'signed_out' ? 'idle' : status.phase : 'signed_out' })
    if (session) scheduleSoon()
  })
  window.addEventListener('online', () => void syncNow())
  setInterval(() => void syncNow(), 30_000)
  db.outbox.hook('creating', () => { scheduleSoon() })
  void syncNow()
}

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('not configured')
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  void syncNow()
}

export async function signOut() {
  await supabase?.auth.signOut()
  setStatus({ phase: 'signed_out', email: null })
}
