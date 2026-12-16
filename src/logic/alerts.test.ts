import { describe, expect, it } from 'vitest'
import type { Product } from '../db/schema'
import { computeAlerts, newAlerts } from './alerts'

const base = { created_at: '', updated_at: '', deleted: 0 as const, flavor: '', units_per_case: 0, sale_price: 0, purchase_price: 0, image: null }
const p = (id: string, min_stock: number, expiry_date: string | null = null): Product => ({ ...base, id, name: id.toUpperCase(), size: 'PET 1L', min_stock, expiry_date })
const today = new Date(2026, 11, 16)

describe('alerts', () => {
  it('finds out of stock, low stock, expired and expiring products', () => {
    const products = [p('a', 0), p('b', 10), p('c', 0, '2026-12-01'), p('d', 0, '2027-01-05'), p('e', 0, '2027-06-01'), p('f', 0, '2026-01-01')]
    const stock = new Map([['b', 4], ['c', 20], ['d', 8], ['e', 50]]) // f has no stock: no expiry alert
    const alerts = computeAlerts(products, stock, today)
    expect(alerts.map((x) => x.id)).toEqual(['expired:c:2026-12-01', 'out:a', 'out:f', 'expiring:d:2027-01-05', 'low:b'])
    expect(alerts.find((x) => x.kind === 'expiring')!.body).toBe('بعد 20 يوم · 8 صندوق')
  })

  it('reports only alerts not seen before', () => {
    const alerts = computeAlerts([p('a', 0), p('b', 0)], new Map(), today)
    expect(newAlerts(alerts, new Set(['out:a'])).map((x) => x.id)).toEqual(['out:b'])
  })
})
