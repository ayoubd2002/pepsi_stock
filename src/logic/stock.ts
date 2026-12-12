import type { StockMovement } from '../db/schema'

/** Current stock = Σ movement qty (positive in, negative out). */
export function stockByProduct(movements: Pick<StockMovement, 'product_id' | 'qty' | 'deleted'>[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const m of movements) {
    if (m.deleted) continue
    map.set(m.product_id, (map.get(m.product_id) ?? 0) + m.qty)
  }
  return map
}
