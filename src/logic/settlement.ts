export interface SettleLine {
  qty_loaded: number
  qty_returned: number
  unit_price: number
  unit_cost: number
}

export interface SettleResult {
  sold_cases: number
  total_sales: number
  new_debts: number
  collected_debts: number
  expected_amount: number
  delivered_amount: number
  shortage: number
  profit: number
}

/**
 * sold     = loaded − returned
 * sales    = Σ sold × price
 * expected = sales − new debts + collected debts
 * shortage = max(0, expected − delivered)
 */
export function computeSettlement(
  lines: SettleLine[],
  newDebts: number,
  collectedDebts: number,
  delivered: number,
): SettleResult {
  let sold_cases = 0
  let total_sales = 0
  let profit = 0
  for (const l of lines) {
    const sold = Math.max(0, l.qty_loaded - l.qty_returned)
    sold_cases += sold
    total_sales += sold * l.unit_price
    profit += sold * (l.unit_price - l.unit_cost)
  }
  const expected_amount = total_sales - newDebts + collectedDebts
  return {
    sold_cases,
    total_sales,
    new_debts: newDebts,
    collected_debts: collectedDebts,
    expected_amount,
    delivered_amount: delivered,
    shortage: Math.max(0, expected_amount - delivered),
    profit,
  }
}
