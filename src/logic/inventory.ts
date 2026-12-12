import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { Product } from '../db/schema'

export type StockState = 'ok' | 'low' | 'out'
export type ExpiryState = 'none' | 'ok' | 'soon' | 'expired'

/** Days before expiry that count as "expiring soon". */
export const EXPIRY_SOON_DAYS = 30

export function stockState(qty: number, minStock: number): StockState {
  if (qty <= 0) return 'out'
  if (qty <= minStock) return 'low'
  return 'ok'
}

export function daysToExpiry(expiry: string | null | undefined, today: Date = new Date()): number | null {
  if (!expiry) return null
  return differenceInCalendarDays(parseISO(expiry), today)
}

export function expiryState(expiry: string | null | undefined, today: Date = new Date()): ExpiryState {
  const d = daysToExpiry(expiry, today)
  if (d === null) return 'none'
  if (d < 0) return 'expired'
  if (d <= EXPIRY_SOON_DAYS) return 'soon'
  return 'ok'
}

/** Stock value at purchase price; negative stock counts as zero. */
export function stockValue(products: Product[], stock: Map<string, number>) {
  return products.reduce((s, p) => s + Math.max(0, stock.get(p.id) ?? 0) * p.purchase_price, 0)
}

/** Fill level for the bar: full at 3× the alert level (or 100 cases when no alert is set). */
export function fillRatio(qty: number, minStock: number) {
  const full = minStock > 0 ? minStock * 3 : 100
  return Math.max(0, Math.min(1, qty / full))
}
