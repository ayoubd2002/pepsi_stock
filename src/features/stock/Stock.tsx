import { useMemo, useState } from 'react'
import { AlertTriangle, Boxes, ClipboardCheck, PackagePlus, PackageX } from 'lucide-react'
import { save, useRows } from '../../db/repo'
import type { Product, StockMovement, StockType } from '../../db/schema'
import { Badge, Button, Card, Empty, Field, Input, Modal, NumInput, PageHeader, Select, Table } from '../../components/ui'
import { cx } from '../../lib/cx'
import { toast } from '../../components/toast'
import { stockByProduct } from '../../logic/stock'
import { dateLabel, today } from '../../lib/dates'
import { num, toInt } from '../../lib/money'

const TYPE_LABEL: Record<StockType, { label: string; tone: 'green' | 'blue' | 'red' | 'amber' | 'default' }> = {
  purchase: { label: 'شراء', tone: 'green' },
  load: { label: 'تحميل', tone: 'blue' },
  return: { label: 'رجوع', tone: 'default' },
  damaged: { label: 'تالف', tone: 'red' },
  adjust: { label: 'جرد', tone: 'amber' },
}

type Action = 'purchase' | 'damaged' | 'adjust'
const ACTION_TITLE: Record<Action, string> = { purchase: 'دخول سلعة', damaged: 'تسجيل تالف', adjust: 'جرد (تصحيح الكمية)' }

export default function Stock() {
  const products = useRows<Product>('products')
  const movements = useRows<StockMovement>('stock_movements')
  const stock = useMemo(() => stockByProduct(movements), [movements])
  const [action, setAction] = useState<Action | null>(null)
  const [form, setForm] = useState({ product_id: '', qty: '', date: today(), note: '' })
  const pmap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  const openAction = (a: Action, product_id = '') => {
    setForm({ product_id: product_id || products[0]?.id || '', qty: '', date: today(), note: '' })
    setAction(a)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!action) return
    const p = pmap.get(form.product_id)
    if (!p) return toast('اختر المنتج', true)
    const qty = toInt(form.qty)
    const current = stock.get(p.id) ?? 0
    let delta = 0
    if (action === 'purchase') delta = qty
    if (action === 'damaged') {
      if (qty > current) return toast(`المخزون الحالي ${current} فقط`, true)
      delta = -qty
    }
    if (action === 'adjust') delta = qty - current
    if (action !== 'adjust' && qty <= 0) return toast('أدخل الكمية', true)
    if (action === 'adjust' && delta === 0) return toast('الكمية مطابقة، لا تغيير')
    await save<StockMovement>('stock_movements', {
      product_id: p.id, qty: delta, type: action, unit_cost: p.purchase_price, date: form.date, note: form.note.trim(),
    })
    toast('تم الحفظ')
    setAction(null)
  }

  const history = [...movements].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 50)
  const sel = pmap.get(form.product_id)

  return (
    <>
      <PageHeader
        title="المخزون"
        subtitle="الكميات بالصناديق"
        action={products.length > 0 && <>
          <Button onClick={() => openAction('purchase')}><PackagePlus size={18} />دخول سلعة</Button>
          <Button variant="secondary" onClick={() => openAction('damaged')}><PackageX size={18} />تالف</Button>
          <Button variant="secondary" onClick={() => openAction('adjust')}><ClipboardCheck size={18} />جرد</Button>
        </>}
      />

      {products.length === 0 ? (
        <Empty icon={<Boxes size={40} />} text="أضف المنتجات أولًا من صفحة المنتجات." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((p) => {
            const q = stock.get(p.id) ?? 0
            const low = q <= p.min_stock
            return (
              <Card key={p.id} className={cx('p-4', low && 'border-amber-300 bg-amber-50/40')}>
                <div className="flex items-center justify-between gap-2">
                  <div className="truncate font-semibold">{p.name} <span className="text-slate-400 font-normal">{p.size}</span></div>
                  {low && <AlertTriangle size={16} className="shrink-0 text-amber-500" />}
                </div>
                <div className={cx('mt-2 text-3xl font-bold tabular-nums', low ? 'text-amber-600' : 'text-slate-900')}>{num(q)}</div>
                <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                  <span>صندوق</span>
                  <button className="font-semibold text-brand-600 hover:underline" onClick={() => openAction('purchase', p.id)}>+ دخول</button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {history.length > 0 && (
        <Card className="mt-6">
          <div className="px-4 pt-4 font-bold">آخر الحركات</div>
          <Table head={['التاريخ', 'المنتج', 'النوع', 'الكمية', 'ملاحظة']}>
            {history.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{dateLabel(m.date)}</td>
                <td className="px-4 py-2.5">{pmap.get(m.product_id)?.name ?? '—'}</td>
                <td className="px-4 py-2.5"><Badge tone={TYPE_LABEL[m.type].tone}>{TYPE_LABEL[m.type].label}</Badge></td>
                <td className={cx('px-4 py-2.5 font-bold tabular-nums', m.qty > 0 ? 'text-emerald-600' : 'text-rose-600')} dir="ltr">{m.qty > 0 ? '+' : ''}{m.qty}</td>
                <td className="px-4 py-2.5 text-slate-500">{m.note || '—'}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={action ? ACTION_TITLE[action] : ''}
        footer={<><Button type="submit" form="stock-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setAction(null)}>إلغاء</Button></>}
      >
        <form id="stock-form" onSubmit={submit} className="space-y-3">
          <Field label="المنتج">{(id) => (
            <Select id={id} value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} {p.size}</option>)}
            </Select>
          )}</Field>
          <Field
            label={action === 'adjust' ? 'الكمية الفعلية بعد العدّ' : 'عدد الصناديق'}
            hint={sel ? `المخزون الحالي: ${num(stock.get(sel.id) ?? 0)} صندوق` : undefined}
          >{(id) => <NumInput id={id} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />}</Field>
          <Field label="التاريخ">{(id) => <Input id={id} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value || today() })} />}</Field>
          <Field label="ملاحظة">{(id) => <Input id={id} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="اختياري" />}</Field>
        </form>
      </Modal>
    </>
  )
}
