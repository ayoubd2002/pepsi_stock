import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Truck } from 'lucide-react'
import { type Product, type StockMovement, type Trip, type TripItem, type Worker } from '../../db/schema'
import { save, useRows, writeAll } from '../../db/repo'
import { Button, Card, Empty, Field, Input, NumInput, PageHeader, Select } from '../../components/ui'
import { cx } from '../../lib/cx'
import { toast } from '../../components/toast'
import { stockByProduct } from '../../logic/stock'
import { num, toInt } from '../../lib/money'
import { today } from '../../lib/dates'

export default function NewTrip() {
  const nav = useNavigate()
  const workers = useRows<Worker>('workers')
  const products = useRows<Product>('products')
  const movements = useRows<StockMovement>('stock_movements')
  const stock = useMemo(() => stockByProduct(movements), [movements])
  const [workerId, setWorkerId] = useState('')
  const [date, setDate] = useState(today())
  const [qty, setQty] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const wid = workerId || workers[0]?.id || ''
  const total = Object.values(qty).reduce((s, v) => s + toInt(v), 0)

  async function submit() {
    if (!wid) return toast('اختر العامل', true)
    const lines = products.map((p) => ({ p, q: toInt(qty[p.id] ?? '') })).filter((l) => l.q > 0)
    if (lines.length === 0) return toast('أدخل كمية منتج واحد على الأقل', true)
    const over = lines.find((l) => l.q > (stock.get(l.p.id) ?? 0))
    if (over) return toast(`مخزون ${over.p.name} غير كافٍ (${stock.get(over.p.id) ?? 0})`, true)
    setBusy(true)
    try {
      const tripId = await writeAll(async () => {
        const id = await save<Trip>('trips', {
          worker_id: wid, date, status: 'open', total_sales: 0, new_debts: 0, collected_debts: 0, expected_amount: 0, delivered_amount: 0, shortage: 0,
        })
        for (const { p, q } of lines) {
          await save<TripItem>('trip_items', { trip_id: id, product_id: p.id, qty_loaded: q, qty_returned: 0, unit_price: p.sale_price, unit_cost: p.purchase_price, price_overridden: 0 })
          await save<StockMovement>('stock_movements', { product_id: p.id, qty: -q, type: 'load', trip_id: id, unit_cost: p.purchase_price, date, note: '' })
        }
        return id
      })
      toast('تم تحميل الخرجة')
      nav(`/trips/${tripId}`, { replace: true })
    } catch {
      toast('تعذّر الحفظ، حاول مجددًا', true)
      setBusy(false)
    }
  }

  if (workers.length === 0 || products.length === 0) {
    return <Empty icon={<Truck size={40} />} text="تحتاج عاملًا ومنتجًا واحدًا على الأقل قبل تحميل خرجة." action={<Link to={workers.length ? '/products' : '/workers'}><Button variant="secondary">{workers.length ? 'إضافة منتج' : 'إضافة عامل'}</Button></Link>} />
  }

  return (
    <>
      <Link to="/trips" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowRight size={16} />الخرجات</Link>
      <PageHeader title="خرجة جديدة" subtitle="تحميل السلعة صباحًا" />
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="العامل">{(id) => (
            <Select id={id} value={wid} onChange={(e) => setWorkerId(e.target.value)}>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          )}</Field>
          <Field label="التاريخ">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value || today())} />}</Field>
        </div>
      </Card>

      <Card className="mt-4 divide-y divide-slate-100 overflow-hidden">
        {products.map((p) => {
          const avail = stock.get(p.id) ?? 0
          const q = toInt(qty[p.id] ?? '')
          const over = q > avail
          return (
            <div key={p.id} className={cx('flex items-center gap-3 px-4 py-3', over && 'bg-rose-50/60')}>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{p.name} <span className="font-normal text-slate-400">{p.size}</span></div>
                <div className={cx('text-xs', over ? 'text-rose-600 font-semibold' : 'text-slate-500')}>المتوفر: {num(avail)} صندوق</div>
              </div>
              <NumInput
                aria-label={`كمية ${p.name}`}
                value={qty[p.id] ?? ''}
                placeholder="0"
                onChange={(e) => setQty({ ...qty, [p.id]: e.target.value })}
                className={cx('w-24 text-center', over && 'border-rose-300')}
              />
            </div>
          )
        })}
      </Card>

      <div className="sticky bottom-20 md:bottom-4 mt-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <div className="text-sm">المجموع: <b className="text-lg tabular-nums">{num(total)}</b> صندوق</div>
        <Button onClick={submit} disabled={busy || total === 0}><Truck size={18} />تأكيد التحميل</Button>
      </div>
    </>
  )
}
