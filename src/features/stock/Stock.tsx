import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { format, startOfMonth } from 'date-fns'
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Download, PackageMinus, PackagePlus, Search, Trash2, Boxes, ListChecks, History } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRows } from '../../db/repo'
import { db, type Product, type StockMovement, type StockType, type Worker, type Trip } from '../../db/schema'
import { Badge, Button, Card, Empty, Input, PageHeader } from '../../components/ui'
import { KpiCard, Pagination, TabBar, Thumb } from '../../components/table'
import { usePaged } from '../../lib/usePaged'
import { toast } from '../../components/toast'
import { stockByProduct } from '../../logic/stock'
import { dateLabel, today } from '../../lib/dates'
import { dzd, num } from '../../lib/money'
import { downloadCsv } from '../../lib/csv'
import { cx } from '../../lib/cx'
import StockAction, { type StockActionKind } from './StockAction'
import DepotInventoryView from './DepotInventoryView'

const TYPE: Record<StockType, { label: string; tone: 'green' | 'blue' | 'red' | 'amber' | 'default' }> = {
  purchase: { label: 'شراء', tone: 'green' },
  load: { label: 'تحميل خرجة', tone: 'blue' },
  return: { label: 'رجوع', tone: 'default' },
  damaged: { label: 'تالف', tone: 'red' },
  adjust: { label: 'جرد', tone: 'amber' },
}

type Tab = 'all' | StockType

async function loadAllProducts() {
  return db.products.toArray()
}

async function loadDepot() {
  return (await db.settings.toCollection().first()) ?? null
}

export default function Stock() {
  const products = useRows<Product>('products')
  const allProducts = useLiveQuery(loadAllProducts, [], [] as Product[]) // archived too, for old movements
  const movements = useRows<StockMovement>('stock_movements')
  const trips = useRows<Trip>('trips')
  const workers = useRows<Worker>('workers')
  const stock = useMemo(() => stockByProduct(movements), [movements])
  const pmap = useMemo(() => new Map(allProducts.map((p) => [p.id, p])), [allProducts])
  const tripWorker = useMemo(() => {
    const w = new Map(workers.map((x) => [x.id, x.name]))
    return new Map(trips.map((t) => [t.id, w.get(t.worker_id) ?? '']))
  }, [trips, workers])

  const [tab, setTab] = useState<Tab>('all')
  const [q, setQ] = useState('')
  const [from, setFrom] = useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'))
  const [to, setTo] = useState(today())
  const [action, setAction] = useState<{ kind: StockActionKind } | null>(null)
  const [params, setParams] = useSearchParams()
  const view: 'moves' | 'products' = params.get('view') === 'products' ? 'products' : 'moves'
  const setView = (v: 'moves' | 'products') => setParams(v === 'products' ? { view: 'products' } : {}, { replace: true })
  const depot = useLiveQuery(loadDepot, [])

  const lo = from <= to ? from : to
  const hi = from <= to ? to : from
  const inRange = movements.filter((m) => m.date >= lo && m.date <= hi)
  const sumQty = (t: StockType[]) => inRange.filter((m) => t.includes(m.type)).reduce((s, m) => s + Math.abs(m.qty), 0)
  const damagedValue = inRange.filter((m) => m.type === 'damaged').reduce((s, m) => s + Math.abs(m.qty) * m.unit_cost, 0)

  const needle = q.trim().toLowerCase()
  const list = inRange
    .filter((m) => (tab === 'all' || m.type === tab) && (!needle || (pmap.get(m.product_id)?.name ?? '').toLowerCase().includes(needle) || m.note.toLowerCase().includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  const paged = usePaged(list, 12)
  const count = (t: StockType) => inRange.filter((m) => m.type === t).length

  function exportExcel() {
    downloadCsv(`stock-movements-${lo}_${hi}.csv`,
      ['التاريخ', 'المنتج', 'الحجم', 'النوع', 'الكمية', 'الرصيد الحالي', 'سعر الشراء', 'ملاحظة'],
      list.map((m) => {
        const p = pmap.get(m.product_id)
        return [m.date, p?.name ?? '', p?.size ?? '', TYPE[m.type].label, m.qty, stock.get(m.product_id) ?? 0, m.unit_cost, m.note || (m.trip_id ? tripWorker.get(m.trip_id) ?? '' : '')]
      }))
    toast('تم تصدير الملف')
  }

  const openAction = (kind: StockActionKind) => setAction({ kind })

  return (
    <>
      <PageHeader
        title="المخزون"
        subtitle={view === 'products' ? 'كل المنتجات الموجودة في الديبو مع الكمية وتاريخ الانتهاء' : `حركات من ${dateLabel(lo)} إلى ${dateLabel(hi)}`}
        action={products.length > 0 && <>
          <Button onClick={() => openAction('purchase')}><PackagePlus size={16} />دخول سلعة</Button>
          <Button variant="secondary" onClick={() => openAction('damaged')}><PackageMinus size={16} />تالف</Button>
          <Button variant="secondary" onClick={() => openAction('adjust')}><ClipboardCheck size={16} />جرد</Button>
        </>}
      />

      <div className="mb-4 inline-flex w-full rounded-2xl border border-slate-200 bg-white p-1 shadow-sm sm:w-auto">
        {([
          { v: 'moves', label: 'سجل الحركات', icon: <History size={17} /> },
          { v: 'products', label: 'كل المنتجات في الديبو', icon: <ListChecks size={17} /> },
        ] as const).map((t) => (
          <button key={t.v} type="button" onClick={() => setView(t.v)}
            className={cx('flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all sm:flex-none',
              view === t.v ? 'bg-brand-600 text-white shadow-md shadow-brand-600/25' : 'text-slate-600 hover:bg-slate-50')}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {view === 'products' ? (
        <DepotInventoryView products={products} stock={stock} depot={depot} />
      ) : (<>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="دخول (شراء)" value={num(sumQty(['purchase']))} unit="صندوق" tone="green" icon={<ArrowDownToLine size={17} />} hint={`${count('purchase')} عملية`} />
        <KpiCard label="خروج للخرجات" value={num(sumQty(['load']) - sumQty(['return']))} unit="صندوق" icon={<ArrowUpFromLine size={17} />} hint={`محمّل ${num(sumQty(['load']))} · راجع ${num(sumQty(['return']))}`} />
        <KpiCard label="التالف" value={num(sumQty(['damaged']))} unit="صندوق" tone="red" icon={<Trash2 size={17} />} hint={`خسارة ${dzd(damagedValue)}`} />
        <KpiCard label="تصحيحات الجرد" value={num(count('adjust'))} unit="مرة" tone="amber" icon={<ClipboardCheck size={17} />} hint="فرق بين العدّ والنظام" />
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabBar value={tab} onChange={(t) => { setTab(t); paged.setPage(1) }} tabs={[
              { value: 'all', label: 'الكل', count: inRange.length },
              { value: 'purchase', label: 'شراء', count: count('purchase') },
              { value: 'load', label: 'تحميل', count: count('load') },
              { value: 'return', label: 'رجوع', count: count('return') },
              { value: 'damaged', label: 'تالف', count: count('damaged') },
              { value: 'adjust', label: 'جرد', count: count('adjust') },
            ]} />
            <Button variant="secondary" onClick={exportExcel} disabled={list.length === 0}><Download size={16} />تصدير Excel</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => { setQ(e.target.value); paged.setPage(1) }} placeholder="بحث بالمنتج أو الملاحظة" className="w-56 pr-9" />
            </div>
            <span className="text-sm text-slate-500">من</span>
            <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value || today()); paged.setPage(1) }} className="w-40" />
            <span className="text-sm text-slate-500">إلى</span>
            <Input type="date" value={to} onChange={(e) => { setTo(e.target.value || today()); paged.setPage(1) }} className="w-40" />
          </div>
        </div>

        {products.length === 0 ? (
          <div className="p-6"><Empty icon={<Boxes size={40} />} text="أضف المنتجات أولًا من صفحة المنتجات." /></div>
        ) : list.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">لا حركات في هذه الفترة.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500">
                    {['التاريخ', 'المنتج', 'النوع', 'الكمية', 'الرصيد الحالي', 'التفاصيل'].map((h) => (
                      <th key={h} className="whitespace-nowrap px-4 py-3 text-right font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paged.slice.map((m) => {
                    const p = pmap.get(m.product_id)
                    const detail = m.note || (m.trip_id && tripWorker.get(m.trip_id) ? `خرجة ${tripWorker.get(m.trip_id)}` : '—')
                    return (
                      <tr key={m.id} className="transition-colors hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-slate-500">{dateLabel(m.date)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Thumb src={p?.image} alt={p?.name ?? ''} />
                            <div className="min-w-0">
                              <div className="truncate font-semibold">{p?.name ?? '—'}</div>
                              <div className="text-xs text-slate-500">{p?.size}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3"><Badge tone={TYPE[m.type].tone}>{TYPE[m.type].label}</Badge></td>
                        <td className={cx('whitespace-nowrap px-4 py-3 font-bold tabular-nums', m.qty > 0 ? 'text-emerald-600' : 'text-rose-600')} dir="ltr">{m.qty > 0 ? '+' : ''}{m.qty}</td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">{num(stock.get(m.product_id) ?? 0)}</td>
                        <td className="px-4 py-3 text-slate-500">
                          {m.trip_id ? <Link to={`/trips/${m.trip_id}`} className="text-brand-600 hover:underline">{detail}</Link> : detail}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={paged.page} pages={paged.pages} total={paged.total} from={paged.from} to={paged.to} onChange={paged.setPage} />
          </>
        )}
      </Card>

      </>)}

      {action && <StockAction kind={action.kind} products={products} stock={stock} onClose={() => setAction(null)} />}
    </>
  )
}
