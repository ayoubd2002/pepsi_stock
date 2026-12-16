/**
 * Product sizes ("PET 1L", "CAN 24 CL", "pet 0,33 l"…) grouped under one clean label,
 * ordered cans first, then bottles, each from small to large.
 */
export interface SizeInfo { key: string; label: string; order: number }

const NO_SIZE: SizeInfo = { key: '', label: 'بدون حجم', order: 9e9 }
const TYPE_ORDER: Record<string, number> = { CAN: 0, PET: 1, VERRE: 2 }

export function sizeInfo(size: string | null | undefined): SizeInfo {
  const s = String(size ?? '').toUpperCase().replace(/,/g, '.').replace(/\s+/g, ' ').trim()
  if (!s) return NO_SIZE
  const m = s.match(/^([A-Z]+)?\s*(\d+(?:\.\d+)?)\s*(CL|ML|L)?$/)
  if (!m) return { key: s.replace(/\s/g, ''), label: s, order: 8e9 }
  const type = m[1] ?? ''
  const n = Number(m[2])
  const unit = m[3] ?? (type === 'CAN' ? 'CL' : 'L')
  const liters = unit === 'CL' ? n / 100 : unit === 'ML' ? n / 1000 : n
  const label = `${type ? type + ' ' : ''}${m[2]}${unit}`
  return { key: label.replace(/\s/g, ''), label, order: (TYPE_ORDER[type] ?? 5) * 1e6 + liters * 1000 }
}

export interface SizeGroup<T> { size: SizeInfo; items: T[] }

/** Split items into size groups, in size order; items keep their order inside a group. */
export function groupBySize<T>(items: T[], sizeOf: (t: T) => string | null | undefined): SizeGroup<T>[] {
  const map = new Map<string, SizeGroup<T>>()
  for (const it of items) {
    const info = sizeInfo(sizeOf(it))
    let g = map.get(info.key)
    if (!g) map.set(info.key, (g = { size: info, items: [] }))
    g.items.push(it)
  }
  return [...map.values()].sort((a, b) => a.size.order - b.size.order || a.size.label.localeCompare(b.size.label))
}
