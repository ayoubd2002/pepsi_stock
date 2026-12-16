import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Bell, CalendarClock, CalendarX, CheckCheck, PackageX, Settings as SettingsIcon } from 'lucide-react'
import { db, type Product, type StockMovement } from '../db/schema'
import { stockByProduct } from '../logic/stock'
import { computeAlerts, newAlerts, type Alert, type AlertKind } from '../logic/alerts'
import { getNotify, playChime, setNotify, showSystem, useNotify } from '../lib/notify'
import { Button, Modal } from './ui'
import { cx } from '../lib/cx'

async function loadProducts() {
  return (await db.products.toArray()).filter((p) => !p.deleted) as Product[]
}
async function loadMovements() {
  return db.stock_movements.toArray() as Promise<StockMovement[]>
}

/** Current alerts; undefined while the data is still loading. Re-checked every hour (expiry dates move with the day). */
function useAlerts(): Alert[] | undefined {
  const products = useLiveQuery(loadProducts, [])
  const movements = useLiveQuery(loadMovements, [])
  const [hour, setHour] = useState(() => Math.floor(Date.now() / 3_600_000))
  useEffect(() => {
    const t = setInterval(() => setHour(Math.floor(Date.now() / 3_600_000)), 60_000)
    return () => clearInterval(t)
  }, [])
  return useMemo(() => {
    if (!products || !movements) return undefined
    void hour
    return computeAlerts(products, stockByProduct(movements), new Date())
  }, [products, movements, hour])
}

/**
 * Announces new alerts (sound + system notification).
 * Waits until the data has been stable for a moment: an import or a sync writes many rows,
 * and a product briefly looks "out of stock" before its quantity is saved.
 */
function useAlertAnnouncer(alerts: Alert[] | undefined) {
  useEffect(() => {
    if (!alerts) return
    const timer = setTimeout(() => announce(alerts), 2500)
    return () => clearTimeout(timer)
  }, [alerts])
}

function announce(alerts: Alert[]) {
  const st = getNotify()
  const ids = alerts.map((a) => a.id)
  const keep = new Set(ids)
  // forget alerts that are resolved, so they notify again if they come back
  const read = st.read.filter((id) => keep.has(id))
  if (!st.started) {
    // first run on this device: show the existing alerts in the list, but don't ring for all of them
    if (alerts.length > 0 || st.known.length > 0) setNotify({ started: true, known: ids, read })
    return
  }
  const fresh = newAlerts(alerts, new Set(st.known))
  if (fresh.length > 0) {
    if (st.sound) playChime()
    if (fresh.length === 1) void showSystem(fresh[0].title, fresh[0].body)
    else void showSystem(`${fresh.length} تنبيهات جديدة`, fresh.slice(0, 3).map((a) => a.title).join('\n') + (fresh.length > 3 ? '\n…' : ''))
  }
  if (fresh.length > 0 || st.known.length !== ids.length || read.length !== st.read.length) setNotify({ known: ids, read })
}

/** Rings and shows a system notification when a new alert appears. Mount once. */
export function AlertAnnouncer() {
  useAlertAnnouncer(useAlerts())
  return null
}

const KIND: Record<AlertKind, { icon: typeof Bell; cls: string }> = {
  expired: { icon: CalendarX, cls: 'bg-rose-100 text-rose-700' },
  out: { icon: PackageX, cls: 'bg-rose-100 text-rose-700' },
  expiring: { icon: CalendarClock, cls: 'bg-amber-100 text-amber-700' },
  low: { icon: AlertTriangle, cls: 'bg-amber-100 text-amber-700' },
}

/** Bell with the number of unread alerts; opens the list. */
export function NotificationBell({ className }: { className?: string }) {
  const alerts = useAlerts()
  const { read } = useNotify()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const readSet = new Set(read)
  const list = alerts ?? []
  const unread = list.filter((a) => !readSet.has(a.id)).length

  const markAll = () => setNotify({ read: list.map((a) => a.id) })
  const go = (to: string) => { setOpen(false); navigate(to) }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={unread ? `الإشعارات: ${unread} غير مقروء` : 'الإشعارات'} title="الإشعارات"
        className={cx('relative rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800', className)}>
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -left-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="الإشعارات" autoFocus={false}
        footer={<>
          <Button className="flex-1" variant="secondary" onClick={markAll} disabled={unread === 0}><CheckCheck size={17} />تحديد الكل كمقروء</Button>
          <Button variant="ghost" onClick={() => go('/settings')}><SettingsIcon size={17} />الإعدادات</Button>
        </>}>
        {list.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            <Bell size={34} className="mx-auto mb-2 text-slate-300" />
            لا توجد تنبيهات. المخزون والصلاحية في حالة جيدة ✓
          </div>
        ) : (
          <ul className="-mx-2 divide-y divide-slate-100">
            {list.map((a) => {
              const k = KIND[a.kind]
              const isUnread = !readSet.has(a.id)
              return (
                <li key={a.id}>
                  <button type="button" onClick={() => { setNotify({ read: [...read, a.id] }); go('/products') }}
                    className={cx('flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-right transition hover:bg-slate-50', isUnread && 'bg-brand-50/40')}>
                    <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', k.cls)}><k.icon size={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block truncate text-sm', isUnread ? 'font-bold text-slate-900' : 'font-medium text-slate-600')}>{a.title}</span>
                      <span className="block text-xs text-slate-500">{a.body}</span>
                    </span>
                    {isUnread && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-label="غير مقروء" />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Modal>
    </>
  )
}
