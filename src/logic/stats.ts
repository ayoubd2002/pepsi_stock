import type { CashMovement, DebtMovement, Trip, TripItem } from '../db/schema'

export interface Stats {
  sales: number
  sold_cases: number
  delivered: number
  new_debts: number
  collected_debts: number
  expenses: number
  cash_net: number
  profit: number
  shortage: number
}

/** prefix = 'yyyy-MM-dd' for a day, 'yyyy-MM' for a month. */
export function computeStats(
  prefix: string,
  trips: Trip[],
  items: TripItem[],
  debts: DebtMovement[],
  cash: CashMovement[],
): Stats {
  return computeStatsIn((d) => d.startsWith(prefix), trips, items, debts, cash)
}

/** Inclusive date range 'yyyy-MM-dd'..'yyyy-MM-dd'. */
export const between = (from: string, to: string) => (d: string) => d >= from && d <= to

export function computeStatsIn(
  inDates: (date: string) => boolean,
  trips: Trip[],
  items: TripItem[],
  debts: DebtMovement[],
  cash: CashMovement[],
): Stats {
  const settled = trips.filter((t) => t.status === 'settled' && inDates(t.date))
  const ids = new Set(settled.map((t) => t.id))
  let sold_cases = 0
  let gross = 0
  for (const i of items) {
    if (!ids.has(i.trip_id)) continue
    const sold = Math.max(0, i.qty_loaded - i.qty_returned)
    sold_cases += sold
    gross += sold * (i.unit_price - i.unit_cost)
  }
  const inPeriod = <T extends { date: string }>(r: T) => inDates(r.date)
  const periodDebts = debts.filter(inPeriod)
  const periodCash = cash.filter(inPeriod)
  const expenses = -periodCash.filter((c) => c.category === 'expense').reduce((s, c) => s + c.amount, 0)
  return {
    sales: settled.reduce((s, t) => s + t.total_sales, 0),
    sold_cases,
    delivered: settled.reduce((s, t) => s + t.delivered_amount, 0),
    new_debts: periodDebts.filter((d) => d.amount > 0).reduce((s, d) => s + d.amount, 0),
    collected_debts: -periodDebts.filter((d) => d.amount < 0).reduce((s, d) => s + d.amount, 0),
    expenses,
    cash_net: periodCash.reduce((s, c) => s + c.amount, 0),
    profit: gross - expenses,
    shortage: settled.reduce((s, t) => s + t.shortage, 0),
  }
}
