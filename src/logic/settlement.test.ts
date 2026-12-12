import { describe, expect, it } from 'vitest'
import { computeSettlement } from './settlement'
import { stockByProduct } from './stock'
import { netSalary } from './salary'

const line = (loaded: number, returned: number, price: number, cost = 0) => ({
  qty_loaded: loaded, qty_returned: returned, unit_price: price, unit_cost: cost,
})

describe('computeSettlement', () => {
  it('no debts, full delivery', () => {
    const r = computeSettlement([line(10, 2, 1000, 800)], 0, 0, 8000)
    expect(r.total_sales).toBe(8000)
    expect(r.expected_amount).toBe(8000)
    expect(r.shortage).toBe(0)
    expect(r.profit).toBe(1600)
  })
  it('with new and collected debts', () => {
    const r = computeSettlement([line(10, 0, 1000)], 3000, 500, 7500)
    expect(r.expected_amount).toBe(7500)
    expect(r.shortage).toBe(0)
  })
  it('with shortage', () => {
    const r = computeSettlement([line(5, 0, 1000)], 0, 0, 4200)
    expect(r.shortage).toBe(800)
  })
  it('overpayment is not negative shortage', () => {
    expect(computeSettlement([line(1, 0, 1000)], 0, 0, 1500).shortage).toBe(0)
  })
  it('with overridden price', () => {
    const r = computeSettlement([line(4, 0, 900), line(2, 1, 1200)], 0, 0, 0)
    expect(r.total_sales).toBe(4800)
  })
})

describe('stock & salary', () => {
  it('sums movements and skips archived', () => {
    const m = stockByProduct([
      { product_id: 'a', qty: 50, deleted: 0 },
      { product_id: 'a', qty: -20, deleted: 0 },
      { product_id: 'a', qty: 5, deleted: 1 },
    ])
    expect(m.get('a')).toBe(30)
  })
  it('net salary', () => {
    expect(netSalary(40000, [{ amount: 5000 }, { amount: 1000 }])).toEqual({ total: 6000, net: 34000 })
  })
})
