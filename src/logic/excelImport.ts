import type { Product } from '../db/schema'

/** One cell value as read from an .xlsx sheet. */
export type Cell = string | number | boolean | Date | null | undefined

/** A product line found in the sheet. */
export interface ImportRow {
  line: number // 1-based row number in the sheet, for messages
  name: string // without the container/size suffix, e.g. "MIRINDA ORANGE"
  size: string // e.g. "PET 1L", "CAN 24 CL"
  qty: number
  expiry: string | null // 'yyyy-MM-dd'
}

export interface ParsedSheet {
  rows: ImportRow[]
  skipped: number // lines ignored (packaging, empty, unreadable)
  error?: string
}

export type PlanKind = 'new' | 'update' | 'same'
export interface PlanItem {
  kind: PlanKind
  row: ImportRow
  product?: Product
  current: number // current stock (0 for new)
  delta: number // stock change to record
  expiryChanged: boolean
}

const fold = (v: Cell) =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Header names we accept: the depot inventory file (French) and this app's own export (Arabic). */
const HEADERS = {
  name: ['description article', 'description', 'designation', 'article', 'produit', 'المنتج'],
  size: ['nom de groupe', 'groupe', 'format', 'الحجم'],
  qty: ['qte (frdx)', 'qte', 'quantite', 'الكمية (صندوق)', 'الكمية'],
  expiry: ['dlc(jj/mm/aaaa)', 'dlc', 'date de peremption', 'تاريخ الصلاحية', 'الصلاحية'],
}
type Col = keyof typeof HEADERS

/** Column index for each field. Takes the first matching column (so "Qté (Frdx)" wins over "Qté 2 (Frdx)"). */
function findColumns(row: Cell[]): Partial<Record<Col, number>> {
  const cells = row.map(fold)
  const out: Partial<Record<Col, number>> = {}
  for (const key of Object.keys(HEADERS) as Col[]) {
    const names = HEADERS[key]
    // exact match first, then "starts with" (e.g. "qte (frdx)" vs "qte")
    let i = cells.findIndex((c) => names.includes(c))
    if (i < 0) i = cells.findIndex((c) => c !== '' && names.some((n) => c.startsWith(n)))
    if (i >= 0) out[key] = i
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Excel date cell → 'yyyy-MM-dd'. Empty, zero or "00/01/1900" placeholders → null. */
export function parseExpiry(v: Cell): string | null {
  if (v instanceof Date) {
    if (isNaN(v.getTime()) || v.getUTCFullYear() < 1950) return null
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'number') {
    if (v < 18000) return null // before ~1950: a placeholder, not a real date
    const d = new Date(Math.round((v - 25569) * 86400000)) // Excel serial → Unix
    return parseExpiry(d)
  }
  const s = String(v ?? '').trim()
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/) // dd/mm/yyyy
  if (m) {
    const [d, mo, y] = [+m[1], +m[2], +m[3]]
    if (y < 1950 || mo < 1 || mo > 12 || d < 1 || d > 31) return null
    return `${y}-${pad(mo)}-${pad(d)}`
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/) // yyyy-mm-dd
  if (m && +m[1] >= 1950) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  return null
}

/** "1 498", "1,498", 1498 → 1498. Blank → 0. Unreadable → NaN. */
export function parseQty(v: Cell): number {
  if (typeof v === 'number') return Math.round(v)
  const s = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/,/g, '')
  if (s === '') return 0
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n) : NaN
}

/** "PEPSI Extra Fizz CAN 24" → "PEPSI Extra Fizz"; "MIRINDA FRAISE PET 0,33L" → "MIRINDA FRAISE". */
export function cleanName(description: string): string {
  const s = description.replace(/\s+/g, ' ').trim()
  const stripped = s.replace(/\s+(PET|CAN)\s*\d+(?:[.,]\d+)?\s*(?:CL|L)?$/i, '')
  if (stripped !== s) return stripped
  // size written in another form (e.g. "PET 6 X 1L"): just drop the container word
  return s.replace(/\s+(PET|CAN)\b/i, '').trim()
}

/** Key that matches the same product whatever the spacing, accents or case: name + size. */
export function productKey(name: string, size: string): string {
  const n = fold(name).replace(/[^a-z0-9]/g, '')
  const z = fold(size).replace(/,/g, '.').replace(/\s/g, '')
  return `${n}|${z}`
}

/** Find the header row, then read every product line under it. */
export function parseSheet(data: Cell[][]): ParsedSheet {
  let headerAt = -1
  let cols: Partial<Record<Col, number>> = {}
  for (let i = 0; i < Math.min(data.length, 30); i++) {
    const c = findColumns(data[i] ?? [])
    if (c.name !== undefined && c.qty !== undefined) { headerAt = i; cols = c; break }
  }
  if (headerAt < 0) {
    return { rows: [], skipped: 0, error: 'لم أجد عناوين الأعمدة. يجب أن يحتوي الملف على عمود للمنتج (Description article) وعمود للكمية (Qté).' }
  }
  const rows: ImportRow[] = []
  let skipped = 0
  for (let i = headerAt + 1; i < data.length; i++) {
    const r = data[i] ?? []
    const description = String(r[cols.name!] ?? '').trim()
    const group = cols.size !== undefined ? String(r[cols.size] ?? '').trim() : ''
    if (!description) { if (r.some((c) => String(c ?? '').trim() !== '')) skipped++; continue }
    if (/emballage/i.test(group) || /palette/i.test(description)) { skipped++; continue }
    const qty = parseQty(r[cols.qty!])
    if (Number.isNaN(qty)) { skipped++; continue }
    rows.push({
      line: i + 1,
      name: cleanName(description),
      size: group.replace(/\s+/g, ' '),
      qty,
      expiry: cols.expiry !== undefined ? parseExpiry(r[cols.expiry]) : null,
    })
  }
  return { rows, skipped }
}

/** Compare the file with the products we have: what is new, what changes, what stays. */
export function buildPlan(rows: ImportRow[], products: Product[], stock: Map<string, number>): PlanItem[] {
  const byKey = new Map<string, Product>()
  for (const p of products) if (!p.deleted) byKey.set(productKey(p.name, p.size), p)
  // the same product twice in the file: the last line wins
  const last = new Map<string, ImportRow>()
  for (const r of rows) last.set(productKey(r.name, r.size), r)
  return [...last.entries()].map(([key, row]) => {
    const product = byKey.get(key)
    if (!product) return { kind: 'new', row, current: 0, delta: row.qty, expiryChanged: !!row.expiry }
    const current = stock.get(product.id) ?? 0
    const delta = row.qty - current
    const expiryChanged = !!row.expiry && row.expiry !== (product.expiry_date ?? null)
    return { kind: delta !== 0 || expiryChanged ? 'update' : 'same', row, product, current, delta, expiryChanged }
  })
}
