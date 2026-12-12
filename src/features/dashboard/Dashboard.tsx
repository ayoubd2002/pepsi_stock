import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, subDays } from 'date-fns'
import { AlertTriangle, Banknote, Boxes, ChevronLeft, HandCoins, Plus, ShoppingCart, TrendingUp, Truck, Wallet, Receipt, UserX } from 'lucide-react'
import { useRows } from '../../db/repo'
import type { CashMovement, DebtMovement, Product, StockMovement, Trip, TripItem, Worker } from '../../db/schema'
import { Badge, Button, Card, PageHeader, Segmented, Stat } from '../../components/ui'
import { computeStats } from '../../logic/stats'
import { stockByProduct } from '../../logic/stock'
import { daysToExpiry, expiryState } from '../../logic/inventory'
import { dzd, num } from '../../lib/money'
import { dateLabel, monthLabel, thisMonth, today } from '../../lib/dates'

export default function Dashboard() {
  const trips = useRows<Trip>('trips')
  const items = useRows<TripItem>('trip_items')
  const debts = useRows<DebtMovement>('debt_movements')
  const cash = useRows<CashMovement>('cash_movements')
  const products = useRows<Product>('products')
  const movements = useRows<StockMovement>('stock_movements')
  const workers = useRows<Worker>('workers')
  const [period, setPeriod] = useState<'day' | 'month'>('day')

  const prefix = period === 'day' ? today() : thisMonth()
  const s = useMemo(() => computeStats(prefix, trips, items, debts, cash), [prefix, trips, items, debts, cash])

  const chart = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => format(subDays(new Date(), 6 - i), 'yyyy-MM-dd'))
    const vals = days.map((d) => trips.filter((t) => t.status === 'settled' && t.date === d).reduce((x, t) => x + t.total_sales, 0))
    const max = Math.max(1, ...vals)
    return days.map((d, i) => ({ d, v: vals[i], pct: (vals[i] / max) * 100 }))
  }, [trips])

  const stock = useMemo(() => stockByProduct(movements), [movements])
  const low = products.filter((p) => (stock.get(p.id) ?? 0) <= p.min_stock)
  const expiring = products
    .filter((p) => { const e = expiryState(p.expiry_date); return e === 'soon' || e === 'expired' })
    .sort((a, b) => (a.expiry_date ?? '').localeCompare(b.expiry_date ?? ''))
  const open = trips.filter((t) => t.status === 'open').sort((a, b) => a.date.localeCompare(b.date))
  const wmap = new Map(workers.map((w) => [w.id, w.name]))
  const totalDebt = useMemo(() => debts.reduce((x, d) => x + d.amount, 0), [debts])

  return (
    <>
      <PageHeader
        title="الرئيسية"
        subtitle={period === 'day' ? dateLabel(today()) : monthLabel(thisMonth())}
        action={<>
          <Segmented value={period} onChange={setPeriod} options={[{ value: 'day', label: 'اليوم' }, { value: 'month', label: 'الشهر' }]} />
          <Link to="/trips/new"><Button><Plus size={18} />خرجة جديدة</Button></Link>
        </>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="المبيعات" value={dzd(s.sales)} tone="blue" icon={<ShoppingCart size={16} />} />
        <Stat label="الصناديق المباعة" value={num(s.sold_cases)} icon={<Boxes size={16} />} />
        <Stat label="المبلغ المحصّل" value={dzd(s.delivered)} tone="green" icon={<Banknote size={16} />} />
        <Stat label="الربح" value={dzd(s.profit)} tone={s.profit < 0 ? 'red' : 'green'} icon={<TrendingUp size={16} />} />
        <Stat label="ديون جديدة / محصّلة" value={<span className="text-base">{dzd(s.new_debts)} <span className="text-slate-400">/</span> {dzd(s.collected_debts)}</span>} icon={<HandCoins size={16} />} />
        <Stat label="المصاريف" value={dzd(s.expenses)} tone="red" icon={<Receipt size={16} />} />
        <Stat label="صافي الصندوق" value={dzd(s.cash_net)} icon={<Wallet size={16} />} />
        <Stat label="النقص على العمال" value={dzd(s.shortage)} tone={s.shortage ? 'red' : 'default'} icon={<UserX size={16} />} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="font-bold">مبيعات آخر 7 أيام</span>
            <span className="text-xs text-slate-500">إجمالي ديون الزبائن: <b className="text-rose-600">{dzd(totalDebt)}</b></span>
          </div>
          <div className="flex h-44 items-end gap-2">
            {chart.map((c) => (
              <div key={c.d} className="group flex flex-1 flex-col items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 opacity-0 transition group-hover:opacity-100 tabular-nums">{num(c.v)}</span>
                <div className="flex h-32 w-full items-end">
                  <div
                    className={`w-full rounded-t-lg transition-all duration-500 ${c.d === today() ? 'bg-brand-600' : 'bg-brand-100 group-hover:bg-brand-500'}`}
                    style={{ height: `${Math.max(c.pct, c.v ? 4 : 2)}%` }}
                  />
                </div>
                <span className="text-[11px] text-slate-500">{Number(c.d.slice(8))}</span>
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-2 font-bold"><Truck size={18} className="text-brand-600" />خرجات لم تُحاسَب</span>
              <Badge tone={open.length ? 'amber' : 'green'}>{open.length}</Badge>
            </div>
            {open.length === 0 ? <p className="text-sm text-slate-500">كل الخرجات محاسَبة ✓</p> : (
              <div className="-mx-2">
                {open.slice(0, 5).map((t) => (
                  <Link key={t.id} to={`/trips/${t.id}`} className="flex items-center justify-between rounded-xl px-2 py-2 text-sm transition hover:bg-slate-50">
                    <span><b>{wmap.get(t.worker_id) ?? '—'}</b> <span className="text-slate-500">· {dateLabel(t.date)}</span></span>
                    <ChevronLeft size={16} className="text-slate-400" />
                  </Link>
                ))}
              </div>
            )}
          </Card>
          <Card className="p-4">
            <div className="mb-2 flex items-center gap-2 font-bold"><AlertTriangle size={18} className="text-amber-500" />تنبيهات المخزون</div>
            {low.length === 0 ? <p className="text-sm text-slate-500">المخزون كافٍ ✓</p> : (
              <div className="flex flex-wrap gap-2">
                {low.map((p) => (
                  <Link key={p.id} to="/products"><Badge tone="amber">{p.name} {p.size}: {num(stock.get(p.id) ?? 0)}</Badge></Link>
                ))}
              </div>
            )}
            {expiring.length > 0 && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="mb-2 text-sm font-semibold text-slate-700">الصلاحية</div>
                <div className="flex flex-wrap gap-2">
                  {expiring.map((p) => {
                    const d = daysToExpiry(p.expiry_date)!
                    return (
                      <Link key={p.id} to="/products">
                        <Badge tone={d < 0 ? 'red' : 'amber'}>{p.name} {p.size}: {d < 0 ? 'منتهي' : d === 0 ? 'ينتهي اليوم' : `بعد ${d} يوم`}</Badge>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
