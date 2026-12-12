import { useState } from 'react'
import { AlertTriangle, ArrowDownUp, Boxes, CalendarClock, Coins, FileDown, Loader2, Package, Search } from 'lucide-react'
import type { Product, Settings } from '../../db/schema'
import { Badge, Button, Card, Input, Segmented } from '../../components/ui'
import { KpiCard, ProgressBar, Thumb } from '../../components/table'
import { toast } from '../../components/toast'
import { daysToExpiry, expiryState, fillRatio, stockState, stockValue } from '../../logic/inventory'
import { buildInventoryPdf, openPdf } from '../../lib/inventoryPdf'
import { dateLabel, today } from '../../lib/dates'
import { dzd, num } from '../../lib/money'
import { cx } from '../../lib/cx'

type Sort = 'name' | 'expiry' | 'qty'

const td = 'px-4 py-3'

/** All products in the depot with quantity and expiry, shown in the stock page. */
export default function DepotInventoryView({ products, stock, depot }: {
  products: Product[]
  stock: Map<string, number>
  depot: Settings | null | undefined
}) {
  const [sort, setSort] = useState<Sort>('name')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const needle = q.trim().toLowerCase()

  const all = products.map((p) => ({ p, qty: stock.get(p.id) ?? 0 }))
  const rows = all
    .filter(({ p }) => !needle || [p.name, p.flavor, p.size].some((s) => s.toLowerCase().includes(needle)))
    .sort((a, b) => {
      if (sort === 'qty') return b.qty - a.qty
      if (sort === 'expiry') return (a.p.expiry_date || '9999-12-31').localeCompare(b.p.expiry_date || '9999-12-31') || a.p.name.localeCompare(b.p.name, 'ar')
      return a.p.name.localeCompare(b.p.name, 'ar')
    })

  const cases = all.reduce((s, r) => s + Math.max(0, r.qty), 0)
  const value = stockValue(products, stock)
  const alerts = all.filter((r) => stockState(r.qty, r.p.min_stock) !== 'ok').length
  const expiring = all.filter((r) => { const e = expiryState(r.p.expiry_date); return e === 'soon' || e === 'expired' }).length
  const shownCases = rows.reduce((s, r) => s + Math.max(0, r.qty), 0)
  const shownValue = rows.reduce((s, r) => s + Math.max(0, r.qty) * r.p.purchase_price, 0)

  function exportPdf() {
    if (busy) return
    setBusy(true)
    openPdf(
      () => buildInventoryPdf({ depotName: depot?.depot_name || 'ديبو المشروبات', depotPhone: depot?.phone, depotAddress: depot?.address, rows }),
      `جرد-المنتجات-${today()}.pdf`,
    ).then(
      (how) => toast(how === 'opened' ? 'تم فتح ملف PDF' : 'تم تحميل ملف PDF'),
      () => toast('تعذّر إنشاء ملف PDF', true),
    ).finally(() => setBusy(false))
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="المنتجات في الديبو" value={num(all.length)} icon={<Package size={17} />} hint={`${num(cases)} صندوق`} />
        <KpiCard label="قيمة المخزون" value={num(value)} unit="دج" tone="green" icon={<Coins size={17} />} hint="بسعر الشراء" />
        <KpiCard label="تنبيهات الكمية" value={num(alerts)} unit="منتج" tone="amber" icon={<AlertTriangle size={17} />} hint="منخفض أو نفد" />
        <KpiCard label="قريبة الانتهاء" value={num(expiring)} unit="منتج" tone="red" icon={<CalendarClock size={17} />} hint="خلال 30 يومًا أو منتهية" />
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div>
            <div className="font-bold text-slate-900">جرد المنتجات</div>
            <div className="text-xs text-slate-500">الكمية الحالية وتاريخ الانتهاء لكل منتج · {dateLabel(today())}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث عن منتج" className="w-44 pr-9" />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500"><ArrowDownUp size={14} />
              <Segmented value={sort} onChange={setSort} options={[{ value: 'name', label: 'الاسم' }, { value: 'expiry', label: 'الصلاحية' }, { value: 'qty', label: 'الكمية' }]} />
            </div>
            <Button onClick={exportPdf} disabled={busy || rows.length === 0}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}طباعة / PDF
            </Button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-slate-500"><Boxes size={36} className="text-slate-300" />{products.length ? 'لا نتائج للبحث' : 'لا توجد منتجات بعد.'}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-900 text-xs text-white">
                  <th className="w-10 px-4 py-3 text-center font-semibold">#</th>
                  <th className="px-4 py-3 text-right font-semibold">المنتج</th>
                  <th className="px-4 py-3 text-right font-semibold">الكمية</th>
                  <th className="hidden px-4 py-3 text-right font-semibold xl:table-cell">القيمة</th>
                  <th className="px-4 py-3 text-right font-semibold">تاريخ الانتهاء</th>
                  <th className="px-4 py-3 text-center font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(({ p, qty }, i) => {
                  const st = stockState(qty, p.min_stock)
                  const ex = expiryState(p.expiry_date)
                  const d = daysToExpiry(p.expiry_date)
                  return (
                    <tr key={p.id} className={cx('transition-colors hover:bg-brand-50/40', i % 2 === 1 && 'bg-slate-50/60')}>
                      <td className={cx(td, 'text-center text-xs text-slate-400 tabular-nums')}>{i + 1}</td>
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          <Thumb src={p.image} alt={p.name} />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900">{p.name}</div>
                            <div className="whitespace-nowrap text-xs text-slate-500">{[p.flavor, p.size].filter(Boolean).join(' · ') || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <div className={cx('mb-1 whitespace-nowrap text-base font-bold tabular-nums', st === 'out' ? 'text-rose-600' : st === 'low' ? 'text-amber-600' : 'text-slate-900')}>
                          {num(qty)} <span className="text-xs font-medium text-slate-500">صندوق</span>
                        </div>
                        <ProgressBar ratio={fillRatio(qty, p.min_stock)} tone={st === 'ok' ? 'green' : st === 'low' ? 'amber' : 'red'} />
                      </td>
                      <td className={cx(td, 'hidden whitespace-nowrap tabular-nums xl:table-cell')}>
                        <div className="font-semibold">{dzd(Math.max(0, qty) * p.purchase_price)}</div>
                        <div className="text-xs text-slate-500">{dzd(p.purchase_price)} / صندوق</div>
                      </td>
                      <td className={td}>
                        {p.expiry_date ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="whitespace-nowrap font-medium text-slate-700">{dateLabel(p.expiry_date)}</span>
                            {ex === 'expired' && <Badge tone="red">منتهي</Badge>}
                            {ex === 'soon' && <Badge tone="amber">{d === 0 ? 'اليوم' : `بعد ${d} يوم`}</Badge>}
                          </div>
                        ) : <span className="text-slate-400">غير محدد</span>}
                      </td>
                      <td className={cx(td, 'text-center')}>
                        <Badge tone={st === 'out' ? 'red' : st === 'low' ? 'amber' : 'green'}>{st === 'out' ? 'نفد' : st === 'low' ? 'منخفض' : 'متوفر'}</Badge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-brand-200 bg-brand-50/60 font-bold">
                  <td className={td} />
                  <td className={cx(td, 'text-brand-700')}>المجموع ({num(rows.length)} منتج)</td>
                  <td className={cx(td, 'whitespace-nowrap tabular-nums')}>{num(shownCases)} <span className="text-xs font-medium text-slate-500">صندوق</span></td>
                  <td className={cx(td, 'hidden whitespace-nowrap tabular-nums text-brand-700 xl:table-cell')}>{dzd(shownValue)}</td>
                  <td className={td} colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
