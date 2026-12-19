import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, CheckCircle2, Plus, Printer, Trash2, XCircle } from 'lucide-react'
import {
  db, type CashMovement, type Customer, type DebtMovement, type Product, type StockMovement, type Trip, type TripItem, type Worker, type WorkerDeduction,
} from '../../db/schema'
import { save, useAllRows, useRows, writeAll } from '../../db/repo'
import { Badge, Button, Card, Empty, Modal, NumInput, PageHeader, Select, Table } from '../../components/ui'
import { cx } from '../../lib/cx'
import { toast } from '../../components/toast'
import { computeSettlement } from '../../logic/settlement'
import { dzd, num, toInt } from '../../lib/money'
import { dateLabel } from '../../lib/dates'

type DebtLine = { key: number; customer_id: string; amount: string }
let k = 0

export default function TripDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const trip = useLiveQuery(() => db.trips.get(id), [id])
  const items = useLiveQuery(() => db.trip_items.where('trip_id').equals(id).filter((i) => !i.deleted).toArray(), [id], [] as TripItem[])
  const tripDebts = useLiveQuery(() => db.debt_movements.where('trip_id').equals(id).filter((d) => !d.deleted).toArray(), [id], [] as DebtMovement[])
  const allProducts = useLiveQuery(() => db.products.toArray(), [], [] as Product[])
  const workers = useAllRows<Worker>('workers') // archived too: an old trip still shows its worker
  const customers = useRows<Customer>('customers')
  const debts = useRows<DebtMovement>('debt_movements')

  const [ret, setRet] = useState<Record<string, string>>({})
  const [price, setPrice] = useState<Record<string, string>>({})
  const [newDebts, setNewDebts] = useState<DebtLine[]>([])
  const [collected, setCollected] = useState<DebtLine[]>([])
  const [delivered, setDelivered] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [cancel, setCancel] = useState(false)
  const [busy, setBusy] = useState(false)

  const pmap = useMemo(() => new Map(allProducts.map((p) => [p.id, p])), [allProducts])
  const cmap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers])
  const balance = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of debts) m.set(d.customer_id, (m.get(d.customer_id) ?? 0) + d.amount)
    return m
  }, [debts])

  const isOpen = trip?.status === 'open'
  const lines = items.map((i) => ({
    item: i,
    qty_loaded: i.qty_loaded,
    qty_returned: isOpen ? Math.min(i.qty_loaded, toInt(ret[i.id] ?? '')) : i.qty_returned,
    unit_price: isOpen ? (price[i.id] !== undefined ? toInt(price[i.id]) : i.unit_price) : i.unit_price,
    unit_cost: i.unit_cost,
  }))
  const sumLines = (ls: DebtLine[]) => ls.reduce((s, l) => s + (l.customer_id ? toInt(l.amount) : 0), 0)
  const result = computeSettlement(lines, sumLines(newDebts), sumLines(collected), toInt(delivered))

  if (trip === undefined) return null
  if (!trip || trip.deleted) return <Empty text="الخرجة غير موجودة" action={<Link to="/trips"><Button variant="secondary">رجوع</Button></Link>} />

  const worker = workers.find((w) => w.id === trip.worker_id)
  const myCustomers = customers.filter((c) => c.worker_id === trip.worker_id).sort((a, b) => a.name.localeCompare(b.name, 'ar'))

  function validate(): string | null {
    for (const i of items) if (toInt(ret[i.id] ?? '') > i.qty_loaded) return 'الراجع أكبر من المحمّل'
    for (const l of [...newDebts, ...collected]) if (toInt(l.amount) > 0 && !l.customer_id) return 'اختر الزبون لكل دين'
    const perCustomer = new Map<string, number>()
    for (const l of collected) if (l.customer_id) perCustomer.set(l.customer_id, (perCustomer.get(l.customer_id) ?? 0) + toInt(l.amount))
    for (const [cid, amt] of perCustomer) {
      const owed = balance.get(cid) ?? 0
      if (amt > owed) return `المحصّل من ${cmap.get(cid)?.name} أكبر من دينه (${dzd(owed)})`
    }
    if (delivered.trim() === '') return 'أدخل المبلغ المسلَّم'
    return null
  }

  async function settle() {
    setBusy(true)
    try {
      await writeAll(async () => {
        const fresh = await db.trips.get(id)
        if (!fresh || fresh.status !== 'open') throw new Error('already')
        for (const l of lines) {
          const i = l.item
          const overridden = l.unit_price !== i.unit_price
          await save<TripItem>('trip_items', { id: i.id, qty_returned: l.qty_returned, unit_price: l.unit_price, price_overridden: overridden ? 1 : 0 })
          if (l.qty_returned > 0) {
            await save<StockMovement>('stock_movements', { product_id: i.product_id, qty: l.qty_returned, type: 'return', trip_id: id, unit_cost: i.unit_cost, date: trip!.date, note: '' })
          }
        }
        for (const d of newDebts) if (d.customer_id && toInt(d.amount) > 0)
          await save<DebtMovement>('debt_movements', { customer_id: d.customer_id, trip_id: id, amount: toInt(d.amount), date: trip!.date, note: 'دين جديد' })
        for (const d of collected) if (d.customer_id && toInt(d.amount) > 0)
          await save<DebtMovement>('debt_movements', { customer_id: d.customer_id, trip_id: id, amount: -toInt(d.amount), date: trip!.date, note: 'تحصيل عبر العامل' })
        if (result.shortage > 0)
          await save<WorkerDeduction>('worker_deductions', { worker_id: trip!.worker_id, date: trip!.date, type: 'shortage', amount: result.shortage, trip_id: id, note: 'نقص في المحاسبة' })
        if (result.delivered_amount > 0)
          await save<CashMovement>('cash_movements', { date: trip!.date, type: 'in', amount: result.delivered_amount, category: 'worker_delivery', ref_id: id, note: `تسليم ${worker?.name ?? ''}` })
        await save<Trip>('trips', {
          id, status: 'settled', total_sales: result.total_sales, new_debts: result.new_debts, collected_debts: result.collected_debts,
          expected_amount: result.expected_amount, delivered_amount: result.delivered_amount, shortage: result.shortage,
        })
      })
      toast('تمت المحاسبة بنجاح')
      setConfirm(false)
    } catch {
      toast('هذه الخرجة محاسَبة مسبقًا', true)
      setConfirm(false)
    }
    setBusy(false)
  }

  async function cancelTrip() {
    await writeAll(async () => {
      for (const i of items) {
        await save<StockMovement>('stock_movements', { product_id: i.product_id, qty: i.qty_loaded, type: 'return', trip_id: id, unit_cost: i.unit_cost, date: trip!.date, note: 'إلغاء خرجة' })
      }
      await save<Trip>('trips', { id, deleted: 1 })
    })
    toast('أُلغيت الخرجة ورجعت السلعة للمخزون')
    nav('/trips', { replace: true })
  }

  const debtEditor = (title: string, list: DebtLine[], setList: (l: DebtLine[]) => void, owedHint?: boolean) => (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-bold">{title}</span>
        <Button size="sm" variant="secondary" disabled={myCustomers.length === 0} onClick={() => setList([...list, { key: ++k, customer_id: '', amount: '' }])}><Plus size={14} />إضافة</Button>
      </div>
      {myCustomers.length === 0 && <p className="text-xs text-slate-500">لا يوجد زبائن لهذا العامل. أضفهم من صفحة الزبائن.</p>}
      <div className="space-y-2">
        {list.map((l, idx) => (
          <div key={l.key} className="pop-in flex gap-2">
            <Select value={l.customer_id} onChange={(e) => setList(list.map((x, j) => (j === idx ? { ...x, customer_id: e.target.value } : x)))} className="min-w-0 flex-1">
              <option value="">اختر الزبون</option>
              {myCustomers.map((c) => <option key={c.id} value={c.id}>{c.name}{owedHint ? ` (${num(balance.get(c.id) ?? 0)})` : ''}</option>)}
            </Select>
            <NumInput placeholder="المبلغ" value={l.amount} onChange={(e) => setList(list.map((x, j) => (j === idx ? { ...x, amount: e.target.value } : x)))} className="w-28 shrink-0" />
            <Button variant="ghost" size="sm" className="h-10" onClick={() => setList(list.filter((_, j) => j !== idx))} aria-label="حذف"><Trash2 size={16} /></Button>
          </div>
        ))}
      </div>
    </Card>
  )

  const summary = () => (
    <Card className="p-4">
      <div className="space-y-2 text-sm">
        <Row label="الصناديق المباعة" value={`${num(result.sold_cases)} صندوق`} />
        <Row label="مجموع المبيعات" value={dzd(result.total_sales)} />
        <Row label="− الديون الجديدة" value={dzd(result.new_debts)} />
        <Row label="+ الديون المحصّلة" value={dzd(result.collected_debts)} />
        <div className="border-t border-slate-100 pt-2"><Row label="المطلوب من العامل" value={dzd(result.expected_amount)} strong /></div>
        {isOpen ? (
          <div className="flex items-center justify-between gap-3 pt-1">
            <label htmlFor="delivered" className="font-semibold">المبلغ المسلَّم</label>
            <NumInput id="delivered" value={delivered} placeholder="0" onChange={(e) => setDelivered(e.target.value)} className="w-36 font-bold" />
          </div>
        ) : (
          <Row label="المبلغ المسلَّم" value={dzd(trip!.delivered_amount)} strong />
        )}
        <div className={cx('flex items-center justify-between rounded-xl px-3 py-2.5 font-bold transition-colors', result.shortage > 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700')}>
          <span>{result.shortage > 0 ? 'النقص على العامل' : 'لا يوجد نقص'}</span>
          <span className="tabular-nums">{dzd(result.shortage)}</span>
        </div>
      </div>
    </Card>
  )

  return (
    <>
      <Link to="/trips" className="no-print mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowRight size={16} />الخرجات</Link>
      <PageHeader
        title={`خرجة ${worker?.name ?? ''}`}
        subtitle={<span className="inline-flex items-center gap-2">{dateLabel(trip.date)} {isOpen ? <Badge tone="amber">مفتوحة</Badge> : <Badge tone="green">محاسَبة</Badge>}</span>}
        action={<div className="no-print flex gap-2">
          {isOpen && <Button variant="secondary" onClick={() => setCancel(true)}><XCircle size={16} />إلغاء الخرجة</Button>}
          {!isOpen && <Button variant="secondary" onClick={() => window.print()}><Printer size={16} />طباعة</Button>}
        </div>}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <Table head={['المنتج', 'المحمّل', 'الراجع', 'المباع', 'السعر', 'المجموع']}>
              {lines.map((l) => {
                const p = pmap.get(l.item.product_id)
                const sold = l.qty_loaded - l.qty_returned
                const changed = l.unit_price !== l.item.unit_price || (!isOpen && l.item.price_overridden === 1)
                return (
                  <tr key={l.item.id}>
                    <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{p?.name ?? '—'} <span className="font-normal text-slate-400">{p?.size}</span></td>
                    <td className="px-4 py-2.5 tabular-nums">{l.qty_loaded}</td>
                    <td className="px-4 py-2.5">
                      {isOpen ? (
                        <NumInput aria-label="الراجع" placeholder="0" value={ret[l.item.id] ?? ''} max={l.qty_loaded}
                          onChange={(e) => setRet({ ...ret, [l.item.id]: e.target.value })}
                          className={cx('w-20 text-center', toInt(ret[l.item.id] ?? '') > l.qty_loaded && 'border-rose-400')} />
                      ) : <span className="tabular-nums">{l.qty_returned}</span>}
                    </td>
                    <td className="px-4 py-2.5 font-bold tabular-nums">{sold}</td>
                    <td className="px-4 py-2.5">
                      {isOpen ? (
                        <NumInput aria-label="السعر" value={price[l.item.id] ?? String(l.item.unit_price)}
                          onChange={(e) => setPrice({ ...price, [l.item.id]: e.target.value })}
                          className={cx('w-24 text-center', changed && 'border-amber-400 bg-amber-50')} />
                      ) : <span className="tabular-nums whitespace-nowrap">{num(l.unit_price)}{changed ? ' *' : ''}</span>}
                    </td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums whitespace-nowrap">{dzd(sold * l.unit_price)}</td>
                  </tr>
                )
              })}
            </Table>
            {isOpen && <p className="px-4 pb-3 text-xs text-slate-500">تعديل السعر هنا يخص هذه الخرجة فقط، ولا يغيّر سعر المنتج.</p>}
          </Card>

          {isOpen ? (
            <div className="grid gap-4 md:grid-cols-2">
              {debtEditor("ديون جديدة", newDebts, setNewDebts)}
              {debtEditor("ديون محصّلة", collected, setCollected, true)}
            </div>
          ) : tripDebts.length > 0 && (
            <Card>
              <div className="px-4 pt-4 font-bold">الديون</div>
              <Table head={['الزبون', 'النوع', 'المبلغ']}>
                {tripDebts.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2.5">{cmap.get(d.customer_id)?.name ?? '—'}</td>
                    <td className="px-4 py-2.5">{d.amount > 0 ? <Badge tone="red">دين جديد</Badge> : <Badge tone="green">تحصيل</Badge>}</td>
                    <td className="px-4 py-2.5 font-semibold">{dzd(Math.abs(d.amount))}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
        </div>

        <div className="space-y-3 xl:sticky xl:top-6 xl:self-start">
          {isOpen ? summary() : (
            <Card className="p-4">
              <div className="space-y-2 text-sm">
                <Row label="مجموع المبيعات" value={dzd(trip.total_sales)} />
                <Row label="− الديون الجديدة" value={dzd(trip.new_debts)} />
                <Row label="+ الديون المحصّلة" value={dzd(trip.collected_debts)} />
                <div className="border-t border-slate-100 pt-2"><Row label="المطلوب" value={dzd(trip.expected_amount)} strong /></div>
                <Row label="المسلَّم" value={dzd(trip.delivered_amount)} strong />
                <div className={cx('flex justify-between rounded-xl px-3 py-2.5 font-bold', trip.shortage > 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700')}>
                  <span>النقص</span><span>{dzd(trip.shortage)}</span>
                </div>
              </div>
            </Card>
          )}
          {isOpen && (
            <Button className="no-print h-12 w-full text-base" onClick={() => { const err = validate(); if (err) toast(err, true); else setConfirm(true) }}>
              <CheckCircle2 size={20} />تأكيد المحاسبة
            </Button>
          )}
        </div>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="تأكيد المحاسبة"
        footer={<><Button className="flex-1" disabled={busy} onClick={settle}>تأكيد</Button><Button variant="secondary" onClick={() => setConfirm(false)}>رجوع</Button></>}>
        <p className="text-sm text-slate-600">بعد التأكيد لا يمكن تعديل الخرجة. سيتم تسجيل:</p>
        <ul className="list-disc space-y-1 pr-5 text-sm text-slate-600">
          <li>رجوع {num(lines.reduce((s, l) => s + l.qty_returned, 0))} صندوق للمخزون</li>
          <li>دخول {dzd(result.delivered_amount)} إلى الصندوق</li>
          {result.shortage > 0 && <li className="text-rose-600 font-semibold">اقتطاع نقص {dzd(result.shortage)} من العامل</li>}
        </ul>
      </Modal>

      <Modal open={cancel} onClose={() => setCancel(false)} title="إلغاء الخرجة"
        footer={<><Button variant="danger" className="flex-1" onClick={cancelTrip}>إلغاء الخرجة</Button><Button variant="secondary" onClick={() => setCancel(false)}>رجوع</Button></>}>
        <p className="text-sm text-slate-600">تُلغى الخرجة وترجع كل السلعة المحمّلة إلى المخزون. استعمل هذا فقط إذا كان التحميل خاطئًا.</p>
      </Modal>
    </>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cx('flex items-center justify-between', strong && 'text-base font-bold')}>
      <span className={strong ? '' : 'text-slate-600'}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
