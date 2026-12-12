import { useState } from 'react'
import { endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { Printer } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRows } from '../../db/repo'
import { db, type CashCategory, type CashMovement, type DebtMovement, type Product, type Trip, type TripItem, type Worker } from '../../db/schema'
import { Button, Card, Field, Input, PageHeader, Stat, Table } from '../../components/ui'
import { between, computeStatsIn } from '../../logic/stats'
import { dzd, num } from '../../lib/money'
import { dateLabel, today } from '../../lib/dates'
import { cx } from '../../lib/cx'

const CASH_LABEL: Record<CashCategory, string> = {
  worker_delivery: 'تسليم العمال',
  debt_payment: 'تسديد ديون في الديبو',
  expense: 'مصاريف',
  supplier: 'دفع الموردين',
  salary: 'رواتب',
  advance: 'سلف العمال',
  other_in: 'مداخيل أخرى',
}

const f = (d: Date) => format(d, 'yyyy-MM-dd')

export default function Reports() {
  const trips = useRows<Trip>('trips')
  const items = useRows<TripItem>('trip_items')
  const debts = useRows<DebtMovement>('debt_movements')
  const cash = useRows<CashMovement>('cash_movements')
  const workers = useLiveQuery(() => db.workers.toArray(), [], [] as Worker[])
  const products = useLiveQuery(() => db.products.toArray(), [], [] as Product[])
  const depot = useLiveQuery(() => db.settings.toCollection().first(), [])

  const [from, setFrom] = useState(f(startOfMonth(new Date())))
  const [to, setTo] = useState(today())
  const range = { from: from <= to ? from : to, to: from <= to ? to : from }
  const inRange = between(range.from, range.to)

  const s = computeStatsIn(inRange, trips, items, debts, cash)

  const presets = [
    { label: 'اليوم', from: today(), to: today() },
    { label: 'هذا الشهر', from: f(startOfMonth(new Date())), to: today() },
    { label: 'الشهر الماضي', from: f(startOfMonth(subMonths(new Date(), 1))), to: f(endOfMonth(subMonths(new Date(), 1))) },
  ]

  const settled = trips.filter((t) => t.status === 'settled' && t.date >= range.from && t.date <= range.to)
  const tripIds = new Set(settled.map((t) => t.id))

  const byWorker = (() => {
    const m = new Map<string, { trips: number; sales: number; delivered: number; debts: number; shortage: number }>()
    for (const t of settled) {
      const r = m.get(t.worker_id) ?? { trips: 0, sales: 0, delivered: 0, debts: 0, shortage: 0 }
      r.trips++; r.sales += t.total_sales; r.delivered += t.delivered_amount; r.debts += t.new_debts; r.shortage += t.shortage
      m.set(t.worker_id, r)
    }
    return [...m.entries()].map(([id, r]) => ({ name: workers.find((w) => w.id === id)?.name ?? '—', ...r })).sort((a, b) => b.sales - a.sales)
  })()

  const byProduct = (() => {
    const m = new Map<string, { cases: number; sales: number; profit: number }>()
    for (const i of items) {
      if (!tripIds.has(i.trip_id)) continue
      const sold = Math.max(0, i.qty_loaded - i.qty_returned)
      const r = m.get(i.product_id) ?? { cases: 0, sales: 0, profit: 0 }
      r.cases += sold; r.sales += sold * i.unit_price; r.profit += sold * (i.unit_price - i.unit_cost)
      m.set(i.product_id, r)
    }
    return [...m.entries()].map(([id, r]) => {
      const p = products.find((x) => x.id === id)
      return { name: p ? `${p.name} ${p.size}` : '—', ...r }
    }).sort((a, b) => b.sales - a.sales)
  })()

  const byCash = (() => {
    const m = new Map<CashCategory, number>()
    for (const c of cash) if (inRange(c.date)) m.set(c.category, (m.get(c.category) ?? 0) + c.amount)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  })()

  const td = 'px-4 py-2.5 tabular-nums whitespace-nowrap'

  return (
    <>
      <div className="hidden print:block mb-4 border-b pb-3">
        <div className="text-xl font-bold">{depot?.depot_name || 'ديبو المشروبات'}</div>
        <div className="text-sm">تقرير من {dateLabel(range.from)} إلى {dateLabel(range.to)}</div>
      </div>
      <PageHeader
        title="التقارير"
        subtitle={`من ${dateLabel(range.from)} إلى ${dateLabel(range.to)}`}
        action={<Button variant="secondary" className="no-print" onClick={() => window.print()}><Printer size={18} />طباعة / PDF</Button>}
      />

      <Card className="no-print mb-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40"><Field label="من">{(id) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value || today())} />}</Field></div>
          <div className="w-40"><Field label="إلى">{(id) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value || today())} />}</Field></div>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <Button key={p.label} size="sm" variant={from === p.from && to === p.to ? 'primary' : 'secondary'} className="h-10" onClick={() => { setFrom(p.from); setTo(p.to) }}>{p.label}</Button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="المبيعات" value={dzd(s.sales)} tone="blue" />
        <Stat label="الصناديق المباعة" value={num(s.sold_cases)} />
        <Stat label="المبلغ المحصّل" value={dzd(s.delivered)} tone="green" />
        <Stat label="الربح" value={dzd(s.profit)} tone={s.profit < 0 ? 'red' : 'green'} />
        <Stat label="ديون جديدة" value={dzd(s.new_debts)} tone="red" />
        <Stat label="ديون محصّلة" value={dzd(s.collected_debts)} tone="green" />
        <Stat label="المصاريف" value={dzd(s.expenses)} tone="red" />
        <Stat label="النقص على العمال" value={dzd(s.shortage)} tone={s.shortage ? 'red' : 'default'} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2 print:grid-cols-1">
        <Card className="break-inside-avoid">
          <div className="px-4 pt-4 font-bold">حسب العامل</div>
          {byWorker.length === 0 ? <p className="p-4 text-sm text-slate-500">لا خرجات محاسَبة في هذه الفترة.</p> : (
            <Table head={['العامل', 'الخرجات', 'المبيعات', 'المسلَّم', 'ديون', 'النقص']}>
              {byWorker.map((r) => (
                <tr key={r.name}>
                  <td className={cx(td, 'font-semibold')}>{r.name}</td>
                  <td className={td}>{r.trips}</td>
                  <td className={td}>{dzd(r.sales)}</td>
                  <td className={td}>{dzd(r.delivered)}</td>
                  <td className={td}>{dzd(r.debts)}</td>
                  <td className={cx(td, r.shortage > 0 && 'font-semibold text-rose-600')}>{dzd(r.shortage)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>

        <Card className="break-inside-avoid">
          <div className="px-4 pt-4 font-bold">حسب المنتج</div>
          {byProduct.length === 0 ? <p className="p-4 text-sm text-slate-500">لا مبيعات في هذه الفترة.</p> : (
            <Table head={['المنتج', 'الصناديق', 'المبيعات', 'الربح']}>
              {byProduct.map((r) => (
                <tr key={r.name}>
                  <td className={cx(td, 'font-semibold')}>{r.name}</td>
                  <td className={td}>{num(r.cases)}</td>
                  <td className={td}>{dzd(r.sales)}</td>
                  <td className={cx(td, 'text-emerald-600')}>{dzd(r.profit)}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>

        <Card className="break-inside-avoid xl:col-span-2 print:col-span-1">
          <div className="px-4 pt-4 font-bold">حركة الصندوق</div>
          {byCash.length === 0 ? <p className="p-4 text-sm text-slate-500">لا حركات في هذه الفترة.</p> : (
            <Table head={['البند', 'المبلغ']}>
              {byCash.map(([cat, amt]) => (
                <tr key={cat}>
                  <td className={td}>{CASH_LABEL[cat]}</td>
                  <td className={cx(td, 'font-semibold', amt >= 0 ? 'text-emerald-600' : 'text-rose-600')} dir="ltr">{amt >= 0 ? '+' : '−'}{dzd(Math.abs(amt))}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold">
                <td className={td}>الصافي</td>
                <td className={td} dir="ltr">{dzd(s.cash_net)}</td>
              </tr>
            </Table>
          )}
        </Card>
      </div>
    </>
  )
}
