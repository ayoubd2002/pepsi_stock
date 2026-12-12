import { useState } from 'react'
import { Printer, Search } from 'lucide-react'
import type { Product } from '../../db/schema'
import { Badge, Button, Input, Modal, Segmented } from '../../components/ui'
import { Thumb } from '../../components/table'
import { daysToExpiry, expiryState, stockState, stockValue } from '../../logic/inventory'
import { dateLabel, today } from '../../lib/dates'
import { dzd, num } from '../../lib/money'
import { cx } from '../../lib/cx'

type Sort = 'name' | 'expiry' | 'qty'

/** Every product in the depot with its current quantity and expiry date. Printable. */
export default function DepotInventory({ products, stock, depotName, onClose }: {
  products: Product[]
  stock: Map<string, number>
  depotName: string
  onClose: () => void
}) {
  const [sort, setSort] = useState<Sort>('name')
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()

  const rows = products
    .map((p) => ({ p, qty: stock.get(p.id) ?? 0 }))
    .filter(({ p }) => !needle || [p.name, p.flavor, p.size].some((s) => s.toLowerCase().includes(needle)))
    .sort((a, b) => {
      if (sort === 'qty') return b.qty - a.qty
      if (sort === 'expiry') {
        // products with a date first, soonest first
        const ea = a.p.expiry_date || '9999-12-31'
        const eb = b.p.expiry_date || '9999-12-31'
        return ea.localeCompare(eb) || a.p.name.localeCompare(b.p.name, 'ar')
      }
      return a.p.name.localeCompare(b.p.name, 'ar')
    })

  const totalCases = rows.reduce((s, r) => s + Math.max(0, r.qty), 0)

  return (
    <Modal open onClose={onClose} title="كل المنتجات في الديبو" wide printable autoFocus={false}
      footer={<><Button className="flex-1" onClick={() => window.print()}><Printer size={16} />طباعة / PDF</Button><Button variant="secondary" onClick={onClose}>إغلاق</Button></>}>
      <div className="hidden print:block">
        <div className="text-lg font-bold">{depotName}</div>
        <div className="text-sm text-slate-600">جرد المنتجات · {dateLabel(today())}</div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">المنتجات</div><div className="text-lg font-bold tabular-nums">{num(rows.length)}</div></div>
        <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">الصناديق</div><div className="text-lg font-bold tabular-nums">{num(totalCases)}</div></div>
        <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">القيمة</div><div className="text-lg font-bold tabular-nums">{dzd(stockValue(rows.map((r) => r.p), stock))}</div></div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث" className="pr-9" />
        </div>
        <Segmented value={sort} onChange={setSort} options={[{ value: 'name', label: 'الاسم' }, { value: 'expiry', label: 'الصلاحية' }, { value: 'qty', label: 'الكمية' }]} />
      </div>

      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{products.length ? 'لا نتائج' : 'لا توجد منتجات بعد.'}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="py-2 text-right font-semibold">المنتج</th>
              <th className="py-2 text-center font-semibold">الكمية</th>
              <th className="py-2 text-right font-semibold">تاريخ الانتهاء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ p, qty }) => {
              const st = stockState(qty, p.min_stock)
              const ex = expiryState(p.expiry_date)
              const d = daysToExpiry(p.expiry_date)
              return (
                <tr key={p.id}>
                  <td className="py-2.5 pl-2">
                    <div className="flex items-center gap-2.5">
                      <span className="print:hidden"><Thumb src={p.image} alt={p.name} /></span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500">{[p.flavor, p.size].filter(Boolean).join(' · ') || '—'}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 text-center">
                    <span className={cx('text-base font-bold tabular-nums', st === 'out' ? 'text-rose-600' : st === 'low' ? 'text-amber-600' : 'text-slate-900')}>{num(qty)}</span>
                    <div className="text-[11px] text-slate-500">صندوق</div>
                  </td>
                  <td className="py-2.5">
                    {p.expiry_date ? (
                      <div className="space-y-0.5">
                        <div className="whitespace-nowrap">{dateLabel(p.expiry_date)}</div>
                        {ex === 'expired' && <Badge tone="red">منتهي</Badge>}
                        {ex === 'soon' && <Badge tone="amber">{d === 0 ? 'ينتهي اليوم' : `بعد ${d} يوم`}</Badge>}
                      </div>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Modal>
  )
}
