import { describe, expect, it } from 'vitest'
import { groupBySize, sizeInfo } from './sizes'

describe('sizes', () => {
  it('normalises labels', () => {
    expect(sizeInfo('PET 0.33 L').label).toBe('PET 0.33L')
    expect(sizeInfo('pet 0,33l').key).toBe(sizeInfo('PET 0.33L').key)
    expect(sizeInfo('CAN 24 CL').label).toBe('CAN 24CL')
    expect(sizeInfo('1.5L').label).toBe('1.5L')
    expect(sizeInfo('').label).toBe('بدون حجم')
  })

  it('orders cans then bottles, small to large', () => {
    const sizes = ['PET 2L', 'PET 1L', 'CAN 33 CL', 'PET 0.33 L', 'CAN 24 CL', 'PET 1.5L', 'PET 0.25L', '', 'PET 1 L']
    const groups = groupBySize(sizes, (s) => s)
    expect(groups.map((g) => [g.size.label, g.items.length])).toEqual([
      ['CAN 24CL', 1], ['CAN 33CL', 1], ['PET 0.25L', 1], ['PET 0.33L', 1], ['PET 1L', 2], ['PET 1.5L', 1], ['PET 2L', 1], ['بدون حجم', 1],
    ])
  })
})
