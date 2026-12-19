import { useMemo, useState } from 'react'
import { HandCoins, Plus, Search, Users } from 'lucide-react'
import { save, useAllRows, useRows, writeAll } from '../../db/repo'
import type { CashMovement, Customer, DebtMovement, Worker } from '../../db/schema'
import { Button, Card, Empty, Field, Input, Modal, NumInput, PageHeader, Select, Stat } from '../../components/ui'
import { cx } from '../../lib/cx'
import { toast } from '../../components/toast'
import { dzd, toInt } from '../../lib/money'
import { today } from '../../lib/dates'

export default function Customers() {
  const customers = useRows<Customer>('customers')
  const workers = useRows<Worker>('workers')
  const debts = useRows<DebtMovement>('debt_movements')
  const [worker, setWorker] = useState('')
  const [q, setQ] = useState('')
  const [add, setAdd] = useState<{ name: string; phone: string; address: string; worker_id: string } | null>(null)
  const [pay, setPay] = useState<{ c: Customer; kind: 'pay' | 'debt'; amount: string; note: string } | null>(null)

  const balance = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of debts) m.set(d.customer_id, (m.get(d.customer_id) ?? 0) + d.amount)
    return m
  }, [debts])
  const allWorkers = useAllRows<Worker>('workers') // archived too, for names on old records
  const wmap = useMemo(() => new Map(allWorkers.map((w) => [w.id, w.name])), [allWorkers])

  const list = customers
    .filter((c) => (!worker || c.worker_id === worker) && (!q || c.name.includes(q.trim()) || c.phone.includes(q.trim())))
    .sort((a, b) => (balance.get(b.id) ?? 0) - (balance.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ar'))
  const totalDebt = list.reduce((s, c) => s + Math.max(0, balance.get(c.id) ?? 0), 0)

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!add) return
    if (!add.name.trim()) return toast('اكتب اسم الزبون', true)
    if (!add.worker_id) return toast('اختر العامل', true)
    await save<Customer>('customers', { name: add.name.trim(), phone: add.phone.trim(), address: add.address.trim(), worker_id: add.worker_id })
    toast('تمت إضافة الزبون')
    setAdd(null)
  }

  async function submitPay(e: React.FormEvent) {
    e.preventDefault()
    if (!pay) return
    const amount = toInt(pay.amount)
    if (amount <= 0) return toast('أدخل المبلغ', true)
    const date = today()
    if (pay.kind === 'pay') {
      const owed = balance.get(pay.c.id) ?? 0
      if (amount > owed) return toast(`الدين الحالي ${dzd(owed)} فقط`, true)
      await writeAll(async () => {
        const did = await save<DebtMovement>('debt_movements', { customer_id: pay.c.id, amount: -amount, date, note: pay.note.trim() || 'تسديد في الديبو' })
        await save<CashMovement>('cash_movements', { date, type: 'in', amount, category: 'debt_payment', ref_id: did, note: `تسديد ${pay.c.name}` })
      })
      toast('تم تسجيل التسديد')
    } else {
      await save<DebtMovement>('debt_movements', { customer_id: pay.c.id, amount, date, note: pay.note.trim() || 'دين سابق' })
      toast('تم تسجيل الدين')
    }
    setPay(null)
  }

  return (
    <>
      <PageHeader
        title="الزبائن"
        subtitle="ديون الزبائن يتحمّلها الديبو"
        action={<Button disabled={workers.length === 0} onClick={() => setAdd({ name: '', phone: '', address: '', worker_id: worker || workers[0]?.id || '' })}><Plus size={18} />زبون جديد</Button>}
      />

      {workers.length === 0 ? (
        <Empty icon={<Users size={40} />} text="أضف عاملًا أولًا، فكل زبون مرتبط بعامل." />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهاتف" className="pr-9" />
            </div>
            <Select value={worker} onChange={(e) => setWorker(e.target.value)} className="sm:w-48">
              <option value="">كل العمال</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
            <Stat label="مجموع الديون" value={dzd(totalDebt)} tone="red" />
          </div>

          {list.length === 0 ? (
            <Empty text={customers.length ? 'لا نتائج' : 'لا يوجد زبائن بعد.'} />
          ) : (
            <Card className="divide-y divide-slate-100 overflow-hidden">
              {list.map((c) => {
                const b = balance.get(c.id) ?? 0
                return (
                  <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-slate-50/70">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-xs text-slate-500">{[wmap.get(c.worker_id), c.phone, c.address].filter(Boolean).join(' · ')}</div>
                    </div>
                    <div className={cx('text-left font-bold tabular-nums', b > 0 ? 'text-rose-600' : 'text-slate-400')}>{dzd(b)}</div>
                    <div className="flex gap-1">
                      <Button size="sm" disabled={b <= 0} onClick={() => setPay({ c, kind: 'pay', amount: '', note: '' })}><HandCoins size={15} />تسديد</Button>
                      <Button size="sm" variant="secondary" onClick={() => setPay({ c, kind: 'debt', amount: '', note: '' })}>+ دين</Button>
                    </div>
                  </div>
                )
              })}
            </Card>
          )}
        </>
      )}

      <Modal open={!!add} onClose={() => setAdd(null)} title="زبون جديد"
        footer={<><Button type="submit" form="cust-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setAdd(null)}>إلغاء</Button></>}>
        {add && (
          <form id="cust-form" onSubmit={submitAdd} className="space-y-3">
            <Field label="الاسم">{(id) => <Input id={id} value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} placeholder="مثال: حانوت الأمل" />}</Field>
            <Field label="العامل">{(id) => (
              <Select id={id} value={add.worker_id} onChange={(e) => setAdd({ ...add, worker_id: e.target.value })}>
                {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            )}</Field>
            <Field label="الهاتف">{(id) => <Input id={id} type="tel" dir="ltr" className="text-right" value={add.phone} onChange={(e) => setAdd({ ...add, phone: e.target.value })} />}</Field>
            <Field label="العنوان">{(id) => <Input id={id} value={add.address} onChange={(e) => setAdd({ ...add, address: e.target.value })} />}</Field>
          </form>
        )}
      </Modal>

      <Modal open={!!pay} onClose={() => setPay(null)} title={pay?.kind === 'pay' ? `تسديد — ${pay.c.name}` : `إضافة دين — ${pay?.c.name ?? ''}`}
        footer={<><Button type="submit" form="pay-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setPay(null)}>إلغاء</Button></>}>
        {pay && (
          <form id="pay-form" onSubmit={submitPay} className="space-y-3">
            <Field label="المبلغ (دج)" hint={pay.kind === 'pay' ? `الدين الحالي: ${dzd(balance.get(pay.c.id) ?? 0)} · يدخل الصندوق مباشرة` : 'لتسجيل دين قديم قبل استعمال التطبيق'}>
              {(id) => <NumInput id={id} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />}
            </Field>
            <Field label="ملاحظة">{(id) => <Input id={id} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} placeholder="اختياري" />}</Field>
          </form>
        )}
      </Modal>
    </>
  )
}
