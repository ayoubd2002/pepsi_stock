import { describe, expect, it } from 'vitest'
import type { Product } from '../db/schema'
import { buildPlan, cleanName, parseExpiry, parseQty, parseSheet, productKey } from './excelImport'

const sheet = [
  ['INVENTAIRE STOCK DLC ZONE EST1'],
  [],
  ['Code', 'Description article', 'Nom de groupe', 'Qté (Frdx)', 'DLC(jj/mm/aaaa)', 'Qté 2 (Frdx)'],
  [1, 'PEPSI CAN 24', 'CAN 24 CL', 1498, new Date(Date.UTC(2026, 8, 21)), 5],
  [2, 'MIRINDA FRAISE PET 0,33L', 'PET 0.33 L', '1 154', '11/03/2027', ''],
  [3, '7UP Citronné CAN 24', 'CAN 24 CL', 0, new Date(Date.UTC(1900, 0, 0))],
  [4, 'PEPSI PROMO WORLD CUP MC PET 6 X 1L', 'PET 1L', 0, null],
  [9, 'Palette en bois PET', 'Emballage', null, null],
  [null, '', '', null, null],
]

describe('excel import', () => {
  it('reads the depot inventory sheet', () => {
    const { rows, skipped, error } = parseSheet(sheet)
    expect(error).toBeUndefined()
    expect(skipped).toBe(1) // the pallet line
    expect(rows.map((r) => [r.name, r.size, r.qty, r.expiry])).toEqual([
      ['PEPSI', 'CAN 24 CL', 1498, '2026-09-21'],
      ['MIRINDA FRAISE', 'PET 0.33 L', 1154, '2027-03-11'],
      ['7UP Citronné', 'CAN 24 CL', 0, null],
      ['PEPSI PROMO WORLD CUP MC 6 X 1L', 'PET 1L', 0, null],
    ])
  })

  it('reports a sheet without headers', () => {
    expect(parseSheet([['a', 'b'], [1, 2]]).error).toBeTruthy()
  })

  it('parses values', () => {
    expect(parseQty('2 280')).toBe(2280)
    expect(parseQty('')).toBe(0)
    expect(parseQty('abc')).toBeNaN()
    expect(parseExpiry('00/01/1900')).toBeNull()
    expect(parseExpiry(46000)).toBe('2025-12-09')
    expect(cleanName('PEPSI Extra Fizz CAN 33')).toBe('PEPSI Extra Fizz')
    expect(productKey('MIRINDA FRAMBOISE PROMO', 'PET 2L')).toBe(productKey('MIRINDA FRAMBOISEPROMO', 'PET 2L'))
    expect(productKey('7UP', 'PET 0.33L')).toBe(productKey('7up', 'PET 0,33 L'))
  })

  it('plans new products, stock corrections and unchanged ones', () => {
    const base = { created_at: '', updated_at: '', deleted: 0 as const, flavor: '', units_per_case: 0, sale_price: 0, purchase_price: 0, min_stock: 0 }
    const products: Product[] = [
      { ...base, id: 'a', name: 'PEPSI', size: 'CAN 24 CL', expiry_date: '2026-09-21' },
      { ...base, id: 'b', name: 'MIRINDA FRAISE', size: 'PET 0.33L', expiry_date: '2027-01-01' },
      { ...base, id: 'c', name: '7UP Citronné', size: 'CAN 24 CL', expiry_date: null },
    ]
    const stock = new Map([['a', 1498], ['b', 1000]])
    const plan = buildPlan(parseSheet(sheet).rows, products, stock)
    expect(plan.map((p) => [p.kind, p.product?.id, p.delta, p.expiryChanged])).toEqual([
      ['same', 'a', 0, false],
      ['update', 'b', 154, true],
      ['same', 'c', 0, false],
      ['new', undefined, 0, false],
    ])
  })
})
