import { useState } from 'react'
import { save } from '../../db/repo'
import type { Product, StockMovement } from '../../db/schema'
import { Button, Field, Input, Modal, NumInput, Select } from '../../components/ui'
import { toast } from '../../components/toast'
import { num, toInt } from '../../lib/money'
import { today } from '../../lib/dates'

export type StockActionKind = 'purchase' | 'damaged' | 'adjust'
const TITLE: Record<StockActionKind, string> = { purchase: 'دخول سلعة', damaged: 'تسجيل تالف', adjust: 'جرد (تصحيح الكمية)' }

/** Stock in / damaged / count. Mounted with a key so it starts fresh. */
export default function StockAction({ kind, productId, products, stock, onClose }: {
  kind: StockActionKind
  productId?: string
  products: Product[]
  stock: Map<string, number>
  onClose: () => void
}) {
  const [form, setForm] = useState({ product_id: productId || products[0]?.id || '', qty: '', date: today(), note: '' })
  const p = products.find((x) => x.id === form.product_id)
  const current = p ? stock.get(p.id) ?? 0 : 0

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!p) return toast('اختر المنتج', true)
    const qty = toInt(form.qty)
    let delta = 0
    if (kind === 'purchase') delta = qty
    if (kind === 'damaged') {
      if (qty > current) return toast(`المخزون الحالي ${current} فقط`, true)
      delta = -qty
    }
    if (kind === 'adjust') {
      if (form.qty.trim() === '') return toast('أدخل الكمية بعد العدّ', true)
      delta = qty - current
      if (delta === 0) { toast('الكمية مطابقة، لا تغيير'); return onClose() }
    } else if (qty <= 0) return toast('أدخل الكمية', true)
    await save<StockMovement>('stock_movements', {
      product_id: p.id, qty: delta, type: kind, unit_cost: p.purchase_price, date: form.date, note: form.note.trim(),
    })
    toast('تم الحفظ')
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={TITLE[kind]}
      footer={<><Button type="submit" form="stock-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={onClose}>إلغاء</Button></>}>
      <form id="stock-form" onSubmit={submit} className="space-y-3">
        <Field label="المنتج">{(id) => (
          <Select id={id} value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })}>
            {products.map((x) => <option key={x.id} value={x.id}>{x.name} {x.size}</option>)}
          </Select>
        )}</Field>
        <Field label={kind === 'adjust' ? 'الكمية الفعلية بعد العدّ' : 'عدد الصناديق'} hint={p ? `المخزون الحالي: ${num(current)} صندوق` : undefined}>
          {(id) => <NumInput id={id} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />}
        </Field>
        <Field label="التاريخ">{(id) => <Input id={id} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value || today() })} />}</Field>
        <Field label="ملاحظة">{(id) => <Input id={id} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="اختياري" />}</Field>
      </form>
    </Modal>
  )
}
