import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { format, parseISO, subDays, subMonths } from 'date-fns'
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Banknote, Boxes, CalendarClock, CheckCircle2, ChevronLeft, HandCoins,
  Minus, PackageX, Plus, Receipt, ShoppingCart, TrendingUp, Truck, UserX, Users, Wallet, Warehouse,
} from 'lucide-react'
import { useRows } from '../../db/repo'
import type { CashMovement, DebtMovement, Product, StockMovement, Trip, TripItem, Worker } from '../../db/schema'
import { Button, Card, PageHeader, Segmented } from '../../components/ui'
import { computeStats } from '../../logic/stats'
import { stockByProduct } from '../../logic/stock'
import { daysToExpiry, expiryState, stockState, stockValue } from '../../logic/inventory'
import { dzd, num } from '../../lib/money'
import { dateLabel, monthLabel, thisMonth, today } from '../../lib/dates'
import { cx } from '../../lib/cx'

const WEEKDAYS = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

/** % change vs the previous period; null when there is nothing to compare against. */
function change(cur: number, prev: number) {
  if (!prev) return null
  return ((cur - prev) / Math.abs(prev)) * 100
}

const linkFocus = 'outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2'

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
  const prevPrefix = period === 'day' ? format(subDays(new Date(), 1), 'yyyy-MM-dd') : format(subMonths(new Date(), 1), 'yyyy-MM')
  const prevLabel = period === 'day' ? 'مقارنة بالأمس' : 'مقارنة بالشهر الماضي'

  const s = useMemo(() => computeStats(prefix, trips, items, debts, cash), [prefix, trips, items, debts, cash])
  const p = useMemo(() => computeStats(prevPrefix, trips, items, debts, cash), [prevPrefix, trips, items, debts, cash])

  const chart = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => format(subDays(new Date(), 6 - i), 'yyyy-MM-dd'))
    const vals = days.map((d) => trips.filter((t) => t.status === 'settled' && t.date === d).reduce((x, t) => x + t.total_sales, 0))
    const max = Math.max(1, ...vals)
    const total = vals.reduce((a, b) => a + b, 0)
    return {
      total,
      avg: total / 7,
      bars: days.map((d, i) => ({ d, v: vals[i], pct: (vals[i] / max) * 100, wd: WEEKDAYS[parseISO(d).getDay()] })),
    }
  }, [trips])

  const stock = useMemo(() => stockByProduct(movements), [movements])
  const low = products
    .filter((pr) => (stock.get(pr.id) ?? 0) <= pr.min_stock)
    .sort((a, b) => (stock.get(a.id) ?? 0) - (stock.get(b.id) ?? 0))
  const expiring = products
    .filter((pr) => { const e = expiryState(pr.expiry_date); return e === 'soon' || e === 'expired' })
    .sort((a, b) => (a.expiry_date ?? '').localeCompare(b.expiry_date ?? ''))
  const open = trips.filter((t) => t.status === 'open').sort((a, b) => a.date.localeCompare(b.date))
  const wmap = new Map(workers.map((w) => [w.id, w.name]))
  const totalDebt = useMemo(() => debts.reduce((x, d) => x + d.amount, 0), [debts])
  const stockVal = useMemo(() => stockValue(products, stock), [products, stock])
  const attention = open.length + low.length + expiring.length

  return (
    <>
      <PageHeader
        title="الرئيسية"
        subtitle={period === 'day' ? dateLabel(today()) : monthLabel(thisMonth())}
        action={<>
          <Segmented value={period} onChange={setPeriod} options={[{ value: 'day', label: 'اليوم' }, { value: 'month', label: 'الشهر' }]} />
          <Link to="/trips/new">
            <Button><Plus size={18} aria-hidden />خرجة جديدة</Button>
          </Link>
        </>}
      />

      {/* What needs action first */}
      {attention > 0 && (
        <section aria-label="يحتاج انتباهك" className="mb-4 grid gap-2 sm:grid-cols-3">
          <AttentionChip to="/trips" show={open.length > 0} icon={<Truck size={18} />} tone="amber" count={open.length} label="خرجات لم تُحاسَب" />
          <AttentionChip to="/products" show={low.length > 0} icon={<PackageX size={18} />} tone="red" count={low.length} label="منتجات تحت الحد الأدنى" />
          <AttentionChip to="/products" show={expiring.length > 0} icon={<CalendarClock size={18} />} tone="amber" count={expiring.length} label="منتجات قاربت صلاحيتها" />
        </section>
      )}

      {/* Primary KPIs */}
      <section aria-label="المؤشرات الرئيسية" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="المبيعات" value={s.sales} icon={<ShoppingCart size={18} />} delta={change(s.sales, p.sales)} hint={prevLabel} accent />
        <Kpi label="المبلغ المحصّل" value={s.delivered} icon={<Banknote size={18} />} delta={change(s.delivered, p.delivered)} hint={prevLabel} />
        <Kpi label="الربح" value={s.profit} icon={<TrendingUp size={18} />} delta={change(s.profit, p.profit)} hint={prevLabel} negative={s.profit < 0} />
        <Kpi label="صافي الصندوق" value={s.cash_net} icon={<Wallet size={18} />} delta={change(s.cash_net, p.cash_net)} hint={prevLabel} negative={s.cash_net < 0} />
      </section>

      {/* Secondary metrics */}
      <Card className="mt-3 overflow-hidden">
        <dl className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-3 lg:grid-cols-6">
          <Mini icon={<Boxes size={16} />} label="الصناديق المباعة" value={num(s.sold_cases)} />
          <Mini icon={<HandCoins size={16} />} label="ديون جديدة" value={dzd(s.new_debts)} />
          <Mini icon={<HandCoins size={16} />} label="ديون محصّلة" value={dzd(s.collected_debts)} />
          <Mini icon={<Receipt size={16} />} label="المصاريف" value={dzd(s.expenses)} />
          <Mini icon={<UserX size={16} />} label="النقص على العمال" value={dzd(s.shortage)} warn={s.shortage > 0} />
          <Mini icon={<Users size={16} />} label="ديون الزبائن (الكل)" value={dzd(totalDebt)} warn={totalDebt > 0} />
        </dl>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        {/* 7-day sales */}
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900">مبيعات آخر 7 أيام</h2>
              <p className="mt-0.5 text-xs text-slate-500">حسب يوم الخرجة · الخرجات المحاسَبة فقط</p>
            </div>
            <div className="text-left">
              <div className="text-lg font-bold tabular-nums text-slate-900">{dzd(chart.total)}</div>
              <div className="text-xs text-slate-500">المعدل اليومي: <span className="tabular-nums">{dzd(chart.avg)}</span></div>
            </div>
          </div>

          {chart.total === 0 ? (
            <div className="mt-6 flex h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 text-center">
              <ShoppingCart size={22} className="text-slate-300" aria-hidden />
              <p className="text-sm text-slate-500">لا توجد مبيعات محاسَبة في آخر 7 أيام</p>
            </div>
          ) : (
            <>
              <div className="mt-5 flex h-48 items-end gap-1.5 sm:gap-3" aria-hidden>
                {chart.bars.map((c) => {
                  const isToday = c.d === today()
                  return (
                    <div key={c.d} className="flex h-full flex-1 flex-col items-center gap-1.5">
                      <span className={cx('text-xs font-semibold tabular-nums', c.v ? 'text-slate-700' : 'text-slate-300')}>
                        {c.v ? compact.format(c.v) : '0'}
                      </span>
                      <div className="flex w-full flex-1 items-end">
                        <div
                          className={cx('w-full rounded-t-md transition-[height] duration-500 motion-reduce:transition-none', isToday ? 'bg-brand-600' : 'bg-brand-200')}
                          style={{ height: `${Math.max(c.pct, c.v ? 4 : 1.5)}%` }}
                        />
                      </div>
                      <span className={cx('text-xs', isToday ? 'font-bold text-brand-700' : 'text-slate-500')}>{isToday ? 'اليوم' : c.wd}</span>
                      <span className="text-xs tabular-nums text-slate-400">{Number(c.d.slice(8))}</span>
                    </div>
                  )
                })}
              </div>
              <table className="sr-only">
                <caption>مبيعات آخر 7 أيام، المجموع {dzd(chart.total)}</caption>
                <tbody>
                  {chart.bars.map((c) => <tr key={c.d}><th scope="row">{dateLabel(c.d)}</th><td>{dzd(c.v)}</td></tr>)}
                </tbody>
              </table>
            </>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
            <span className="flex items-center gap-2 text-slate-500"><Warehouse size={16} aria-hidden />قيمة المخزون (سعر الشراء)</span>
            <b className="tabular-nums text-slate-900">{dzd(stockVal)}</b>
          </div>
        </Card>

        <div className="space-y-4">
          {/* Open trips */}
          <Panel
            icon={<Truck size={18} className="text-brand-600" />}
            title="خرجات لم تُحاسَب"
            count={open.length}
            more={open.length > 5 ? { to: '/trips', label: `عرض الكل (${open.length})` } : undefined}
          >
            {open.length === 0 ? <AllGood text="كل الخرجات محاسَبة" /> : (
              <ul className="-mx-2">
                {open.slice(0, 5).map((t) => {
                  const late = t.date < today()
                  return (
                    <li key={t.id}>
                      <Link to={`/trips/${t.id}`} className={cx('flex min-h-11 items-center justify-between gap-2 rounded-xl px-2 text-sm transition-colors hover:bg-slate-50', linkFocus)}>
                        <span className="min-w-0 truncate"><b className="text-slate-900">{wmap.get(t.worker_id) ?? '—'}</b> <span className="text-slate-500">· {dateLabel(t.date)}</span></span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {late && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700"><AlertTriangle size={12} aria-hidden />متأخرة</span>}
                          <ChevronLeft size={16} className="text-slate-400" aria-hidden />
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>

          {/* Stock alerts */}
          <Panel
            icon={<PackageX size={18} className="text-rose-600" />}
            title="تنبيهات المخزون"
            count={low.length}
            more={low.length > 6 ? { to: '/products', label: `عرض الكل (${low.length})` } : undefined}
          >
            {low.length === 0 ? <AllGood text="المخزون كافٍ" /> : (
              <ul className="-mx-2">
                {low.slice(0, 6).map((pr) => {
                  const qty = stock.get(pr.id) ?? 0
                  const out = stockState(qty, pr.min_stock) === 'out'
                  return (
                    <li key={pr.id}>
                      <Link to="/products" className={cx('flex min-h-11 items-center justify-between gap-2 rounded-xl px-2 text-sm transition-colors hover:bg-slate-50', linkFocus)}>
                        <span className="min-w-0 truncate font-semibold text-slate-800">{pr.name} <span className="font-normal text-slate-500">{pr.size}</span></span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-xs tabular-nums text-slate-500"><b className={out ? 'text-rose-700' : 'text-amber-700'}>{num(qty)}</b> / {num(pr.min_stock)}</span>
                          <StatusTag tone={out ? 'red' : 'amber'}>{out ? 'نفد' : 'منخفض'}</StatusTag>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>

          {/* Expiry */}
          {expiring.length > 0 && (
            <Panel
              icon={<CalendarClock size={18} className="text-amber-600" />}
              title="الصلاحية"
              count={expiring.length}
              more={expiring.length > 6 ? { to: '/products', label: `عرض الكل (${expiring.length})` } : undefined}
            >
              <ul className="-mx-2">
                {expiring.slice(0, 6).map((pr) => {
                  const d = daysToExpiry(pr.expiry_date)!
                  return (
                    <li key={pr.id}>
                      <Link to="/products" className={cx('flex min-h-11 items-center justify-between gap-2 rounded-xl px-2 text-sm transition-colors hover:bg-slate-50', linkFocus)}>
                        <span className="min-w-0 truncate font-semibold text-slate-800">{pr.name} <span className="font-normal text-slate-500">{pr.size}</span></span>
                        <StatusTag tone={d < 0 ? 'red' : 'amber'}>{d < 0 ? 'منتهي' : d === 0 ? 'ينتهي اليوم' : `بعد ${d} يوم`}</StatusTag>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}

function Kpi({ label, value, icon, delta, hint, accent, negative }: {
  label: string; value: number; icon: ReactNode; delta: number | null; hint: string; accent?: boolean; negative?: boolean
}) {
  return (
    <Card className={cx('p-4', accent && 'border-brand-200 bg-brand-50/40')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-600">{label}</span>
        <span className={cx('grid size-8 place-items-center rounded-lg', accent ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')} aria-hidden>{icon}</span>
      </div>
      <div className={cx('mt-2 text-2xl font-bold tabular-nums leading-tight', negative ? 'text-rose-600' : 'text-slate-900')}>
        {negative && <span className="sr-only">خسارة </span>}{dzd(value)}
      </div>
      <Delta value={delta} hint={hint} />
    </Card>
  )
}

function Delta({ value, hint }: { value: number | null; hint: string }) {
  if (value === null) return <div className="mt-1.5 text-xs text-slate-400">لا توجد بيانات للمقارنة</div>
  const r = Math.round(value)
  const Icon = r > 0 ? ArrowUpRight : r < 0 ? ArrowDownRight : Minus
  const tone = r > 0 ? 'text-emerald-700' : r < 0 ? 'text-rose-700' : 'text-slate-500'
  return (
    <div className="mt-1.5 flex items-center gap-1 text-xs">
      <span className={cx('inline-flex items-center gap-0.5 font-semibold tabular-nums', tone)} dir="ltr">
        <Icon size={14} aria-hidden />{r > 0 ? '+' : ''}{r}%
      </span>
      <span className="text-slate-500">{hint}</span>
    </div>
  )
}

function Mini({ icon, label, value, warn }: { icon: ReactNode; label: string; value: ReactNode; warn?: boolean }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><span aria-hidden>{icon}</span>{label}</dt>
      <dd className={cx('mt-1 text-base font-bold tabular-nums', warn ? 'text-rose-600' : 'text-slate-900')}>{value}</dd>
    </div>
  )
}

const chipTones = {
  red: 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100',
  amber: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100',
}

function AttentionChip({ to, show, icon, tone, count, label }: { to: string; show: boolean; icon: ReactNode; tone: keyof typeof chipTones; count: number; label: string }) {
  if (!show) return null
  return (
    <Link to={to} className={cx('flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors', chipTones[tone], linkFocus)}>
      <span aria-hidden>{icon}</span>
      <span className="text-lg font-bold tabular-nums">{count}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <ChevronLeft size={16} className="opacity-60" aria-hidden />
    </Link>
  )
}

function Panel({ icon, title, count, more, children }: { icon: ReactNode; title: string; count: number; more?: { to: string; label: string }; children: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-bold text-slate-900"><span aria-hidden>{icon}</span>{title}</h2>
        <span className={cx('min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-bold tabular-nums', count ? 'bg-slate-900 text-white' : 'bg-emerald-50 text-emerald-700')}>{count}</span>
      </div>
      {children}
      {more && (
        <Link to={more.to} className={cx('mt-1 flex min-h-11 items-center justify-center gap-1 rounded-xl text-sm font-semibold text-brand-700 hover:bg-brand-50', linkFocus)}>
          {more.label}<ChevronLeft size={16} aria-hidden />
        </Link>
      )}
    </Card>
  )
}

function StatusTag({ tone, children }: { tone: 'red' | 'amber'; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', tone === 'red' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700')}>
      <AlertTriangle size={12} aria-hidden />{children}
    </span>
  )
}

function AllGood({ text }: { text: string }) {
  return <p className="flex min-h-11 items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} aria-hidden />{text}</p>
}
