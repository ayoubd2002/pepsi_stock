import { useLiveQuery } from 'dexie-react-hooks'
import { uuid } from '../lib/crypto'
import { db, SYNCED_TABLES, type Base, type TableName } from './schema'

type Input<T extends Base> = Omit<T, keyof Base> & Partial<Base>

/**
 * The single write path: fills shared fields and queues the row in the outbox
 * inside the same transaction, so no change is ever lost.
 */
export async function save<T extends Base>(table: TableName, data: Input<T> | (Partial<T> & { id: string })): Promise<string> {
  const t = db.table(table)
  return db.transaction('rw', t, db.outbox, async () => {
    const now = new Date().toISOString()
    const existing = data.id ? await t.get(data.id) : undefined
    const row = {
      ...existing,
      ...data,
      id: data.id ?? uuid(),
      created_at: existing?.created_at ?? now,
      updated_at: now,
      deleted: data.deleted ?? existing?.deleted ?? 0,
    }
    await t.put(row)
    await db.outbox.add({ table_name: table, row_id: row.id, payload: row, created_at: now })
    return row.id
  })
}

/** Archive instead of delete. */
export function archive(table: TableName, id: string) {
  return save(table, { id, deleted: 1 })
}

/** Run several writes atomically: all saved or nothing. */
export function writeAll<R>(fn: () => Promise<R>): Promise<R> {
  return db.transaction('rw', [...SYNCED_TABLES.map((n) => db.table(n)), db.outbox], fn)
}

const EMPTY: never[] = []

/** Live list of non-archived rows of a table. */
export function useRows<T extends Base>(table: TableName): T[] {
  return useLiveQuery(
    () => db.table(table).filter((r: T) => !r.deleted).toArray() as Promise<T[]>,
    [table],
    EMPTY as T[],
  )
}

/** Live list including archived rows: to show names on old records (trips of an archived worker…). */
export function useAllRows<T extends Base>(table: TableName): T[] {
  return useLiveQuery(() => db.table(table).toArray() as Promise<T[]>, [table], EMPTY as T[])
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.count(), [], 0)
}
