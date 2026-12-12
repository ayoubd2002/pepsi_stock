import { describe, expect, it } from 'vitest'
import { expiryState, fillRatio, stockState } from './inventory'

describe('inventory', () => {
  it('stock state', () => {
    expect(stockState(0, 10)).toBe('out')
    expect(stockState(-2, 10)).toBe('out')
    expect(stockState(10, 10)).toBe('low')
    expect(stockState(11, 10)).toBe('ok')
  })
  it('expiry state', () => {
    const today = new Date(2026, 11, 12)
    expect(expiryState(null, today)).toBe('none')
    expect(expiryState('2026-12-11', today)).toBe('expired')
    expect(expiryState('2026-12-12', today)).toBe('soon')
    expect(expiryState('2027-01-11', today)).toBe('soon')
    expect(expiryState('2027-01-12', today)).toBe('ok')
  })
  it('fill ratio', () => {
    expect(fillRatio(30, 10)).toBe(1)
    expect(fillRatio(15, 10)).toBe(0.5)
    expect(fillRatio(-5, 10)).toBe(0)
  })
})
