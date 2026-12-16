import type { Product } from '../db/schema'
import { daysToExpiry, expiryState, stockState } from './inventory'

export type AlertKind = 'out' | 'low' | 'expired' | 'expiring'

export interface Alert {
  /** Stable while the situation is the same; changes when it gets worse, so it notifies again. */
  id: string
  kind: AlertKind
  productId: string
  title: string
  body: string
}

const label = (p: Product) => [p.name, p.size].filter(Boolean).join(' ')

/** Stock and expiry alerts, most urgent first. */
export function computeAlerts(products: Product[], stock: Map<string, number>, today: Date = new Date()): Alert[] {
  const out: Alert[] = []
  for (const p of products) {
    if (p.deleted) continue
    const qty = stock.get(p.id) ?? 0
    const st = stockState(qty, p.min_stock)
    if (st === 'out') out.push({ id: `out:${p.id}`, kind: 'out', productId: p.id, title: `نفد: ${label(p)}`, body: 'المخزون 0 صندوق' })
    else if (st === 'low') out.push({ id: `low:${p.id}`, kind: 'low', productId: p.id, title: `مخزون منخفض: ${label(p)}`, body: `بقي ${qty} صندوق (حد التنبيه ${p.min_stock})` })

    // expiry only matters while there is stock left
    if (qty > 0 && p.expiry_date) {
      const ex = expiryState(p.expiry_date, today)
      const d = daysToExpiry(p.expiry_date, today)!
      if (ex === 'expired') out.push({ id: `expired:${p.id}:${p.expiry_date}`, kind: 'expired', productId: p.id, title: `منتهي الصلاحية: ${label(p)}`, body: `${qty} صندوق انتهت صلاحيتها` })
      else if (ex === 'soon') out.push({ id: `expiring:${p.id}:${p.expiry_date}`, kind: 'expiring', productId: p.id, title: `قريب الانتهاء: ${label(p)}`, body: d === 0 ? `ينتهي اليوم · ${qty} صندوق` : `بعد ${d} يوم · ${qty} صندوق` })
    }
  }
  const rank: Record<AlertKind, number> = { expired: 0, out: 1, expiring: 2, low: 3 }
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title))
}

/** Alerts not notified before on this device. */
export function newAlerts(alerts: Alert[], known: Set<string>): Alert[] {
  return alerts.filter((a) => !known.has(a.id))
}
