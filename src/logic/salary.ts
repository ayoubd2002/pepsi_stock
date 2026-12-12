import type { WorkerDeduction } from '../db/schema'

export function monthDeductions(deductions: WorkerDeduction[], workerId: string, month: string) {
  return deductions.filter((d) => !d.deleted && d.worker_id === workerId && d.date.startsWith(month))
}

/** Net salary = monthly salary − Σ month deductions (never below zero). */
export function netSalary(monthlySalary: number, deductions: Pick<WorkerDeduction, 'amount'>[]) {
  const total = deductions.reduce((s, d) => s + d.amount, 0)
  return { total, net: Math.max(0, monthlySalary - total) }
}
