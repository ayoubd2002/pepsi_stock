const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export const num = (n: number) => nf.format(Math.round(n || 0))
export const dzd = (n: number) => `${num(n)} دج`

/** Parse user text to a non-negative integer. */
export function toInt(v: string | number): number {
  const n = Math.floor(Number(String(v).replace(/[^\d.-]/g, '')))
  return Number.isFinite(n) && n > 0 ? n : 0
}
