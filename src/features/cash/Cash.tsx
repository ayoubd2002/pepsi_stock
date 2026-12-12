import { useMemo, useState } from 'react'
import { ArrowDownCircle, ArrowUpCircle, Wallet } from 'lucide-react'
import { save, useRows } from '../../db/repo'
import type { CashCategory, CashMovement } from '../../db/schema'
import { Badge, Button, Card, Empty, Field, Input, Modal, NumInput, PageHeader, Stat } from '../../components/ui'
import { cx } from '../../lib/cx'
import { toast } from '../../components/toast'
import { dzd, toInt } from '../../lib/money'
import { dateLabel, today } from '../../lib/dates'

const CASH_LABEL: Record<CashCategory, string> = {
  worker_delivery: 'تسليم عامل',
  debt_payment: 'تسديد دين',
  expense: 'مصروف',
  supplier: 'دفع مورد',
  salary: 'راتب',
  advance: 'سلفة',
  other_in: 'دخل آخر',
}

type Kind = 'expense' | 'supplier' | 'other_in'

export default function Cash() {
  const cash = useRows<CashMovement>('cash_movements')
  const [date, setDate] = useState(today())
  const [form, setForm] = useState<{ kind: Kind; amount: string; note: string } | null>(null)

  const day = useMemo(() => cash.filter((c) => c.date === date).sort((a, b) => b.created_at.localeCompare(a.created_at)), [cash, date])
  const income = day.filter((c) => c.amount > 0).reduce((s, c) => s + c.amount, 0)
  const out = -day.filter((c) => c.amount < 0).reduce((s, c) => s + c.amount, 0)
  const balance = cash.reduce((s, c) => s + c.amount, 0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    const amount = toInt(form.amount)
    if (amount <= 0) return toast('أدخل المبلغ', true)
    if (form.kind === 'expense' && !form.note.trim()) return toast('اكتب سبب المصروف', true)
    const isIn = form.kind === 'other_in'
    await save<CashMovement>('cash_movements', { date, type: isIn ? 'in' : 'out', amount: isIn ? amount : -amount, category: form.kind, note: form.note.trim() })
    toast('تم الحفظ')
    setForm(null)
  }

  const title = form?.kind === 'expense' ? 'مصروف جديد' : form?.kind === 'supplier' ? 'دفع للمورد' : 'دخل آخر'

  return (
    <>
      <PageHeader
        title="الصندوق"
        subtitle={<>الرصيد الحالي: <b className={balance < 0 ? 'text-rose-600' : 'text-slate-900'}>{dzd(balance)}</b></>}
        action={<>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} className="w-44" />
          <Button onClick={() => setForm({ kind: 'expense', amount: '', note: '' })}><ArrowUpCircle size={18} />مصروف</Button>
          <Button variant="secondary" onClick={() => setForm({ kind: 'supplier', amount: '', note: '' })}>دفع مورد</Button>
          <Button variant="secondary" onClick={() => setForm({ kind: 'other_in', amount: '', note: '' })}><ArrowDownCircle size={18} />دخل</Button>
        </>}
      />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="مداخيل اليوم" value={dzd(income)} tone="green" />
        <Stat label="مصاريف اليوم" value={dzd(out)} tone="red" />
        <Stat label="صافي اليوم" value={dzd(income - out)} tone="blue" />
      </div>

      <div className="mt-5">
        {day.length === 0 ? (
          <Empty icon={<Wallet size={40} />} text={`لا حركات في ${dateLabel(date)}`} />
        ) : (
          <Card className="divide-y divide-slate-100 overflow-hidden">
            {day.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                <div className={cx('grid size-9 shrink-0 place-items-center rounded-full', c.amount > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600')}>
                  {c.amount > 0 ? <ArrowDownCircle size={18} /> : <ArrowUpCircle size={18} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><Badge>{CASH_LABEL[c.category]}</Badge></div>
                  <div className="mt-0.5 truncate text-sm text-slate-600">{c.note || '—'}</div>
                </div>
                <div className={cx('font-bold tabular-nums', c.amount > 0 ? 'text-emerald-600' : 'text-rose-600')} dir="ltr">
                  {c.amount > 0 ? '+' : '−'}{dzd(Math.abs(c.amount))}
                </div>
              </div>
            ))}
          </Card>
        )}
      </div>

      <Modal open={!!form} onClose={() => setForm(null)} title={title}
        footer={<><Button type="submit" form="cash-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setForm(null)}>إلغاء</Button></>}>
        {form && (
          <form id="cash-form" onSubmit={submit} className="space-y-3">
            <Field label="المبلغ (دج)">{(id) => <NumInput id={id} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />}</Field>
            <Field label={form.kind === 'expense' ? 'السبب' : 'ملاحظة'}>{(id) => <Input id={id} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder={form.kind === 'expense' ? 'مثال: وقود الشاحنة' : 'اختياري'} />}</Field>
            <p className="text-xs text-slate-500">التاريخ: {dateLabel(date)}</p>
          </form>
        )}
      </Modal>
    </>
  )
}
