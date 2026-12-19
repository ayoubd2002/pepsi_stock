import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, Phone, Plus, UserCog } from 'lucide-react'
import { save, useRows } from '../../db/repo'
import { WORKER_KIND, type Worker, type WorkerDeduction, type WorkerKind } from '../../db/schema'
import { Badge, Button, Card, Empty, Field, Input, Modal, NumInput, PageHeader, Select } from '../../components/ui'
import { toast } from '../../components/toast'
import { dzd, toInt } from '../../lib/money'
import { thisMonth, today } from '../../lib/dates'
import { monthDeductions, netSalary } from '../../logic/salary'

export default function Workers() {
  const workers = useRows<Worker>('workers')
  const deductions = useRows<WorkerDeduction>('worker_deductions')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<{ name: string; phone: string; start_date: string; monthly_salary: string; kind: WorkerKind }>({ name: '', phone: '', start_date: today(), monthly_salary: '', kind: 'seller' })
  const month = thisMonth()

  const rows = useMemo(
    () => workers.map((w) => ({ w, ...netSalary(w.monthly_salary, monthDeductions(deductions, w.id, month)) })),
    [workers, deductions, month],
  )

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) return toast('اكتب اسم العامل', true)
    await save<Worker>('workers', { name: form.name.trim(), phone: form.phone.trim(), start_date: form.start_date, monthly_salary: toInt(form.monthly_salary), kind: form.kind })
    toast('تمت إضافة العامل')
    setOpen(false)
  }

  return (
    <>
      <PageHeader
        title="العمال"
        subtitle="الراتب والاقتطاعات لهذا الشهر"
        action={<Button onClick={() => { setForm({ name: '', phone: '', start_date: today(), monthly_salary: '', kind: 'seller' }); setOpen(true) }}><Plus size={18} />عامل جديد</Button>}
      />
      {rows.length === 0 ? (
        <Empty icon={<UserCog size={40} />} text="لا يوجد عمال بعد." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ w, total, net }) => (
            <Link key={w.id} to={`/workers/${w.id}`} className="group">
              <Card className="p-4 transition group-hover:shadow-md group-hover:border-brand-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{w.name.charAt(0)}</div>
                    <div>
                      <div className="flex items-center gap-2 font-bold">{w.name}<Badge tone={(w.kind ?? 'seller') === 'seller' ? 'blue' : 'default'}>{WORKER_KIND[w.kind ?? 'seller']}</Badge></div>
                      {w.phone && <div className="flex items-center gap-1 text-xs text-slate-500" dir="ltr"><Phone size={12} />{w.phone}</div>}
                    </div>
                  </div>
                  <ChevronLeft size={18} className="text-slate-300 transition group-hover:-translate-x-0.5 group-hover:text-brand-500" />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                  <div><div className="text-slate-500">الراتب</div><div className="font-bold">{dzd(w.monthly_salary)}</div></div>
                  <div><div className="text-slate-500">الاقتطاعات</div><div className="font-bold text-rose-600">{dzd(total)}</div></div>
                  <div><div className="text-slate-500">الباقي</div><div className="font-bold text-emerald-600">{dzd(net)}</div></div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="عامل جديد"
        footer={<><Button type="submit" form="worker-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setOpen(false)}>إلغاء</Button></>}
      >
        <form id="worker-form" onSubmit={submit} className="space-y-3">
          <Field label="الاسم">{(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field label="النوع">{(fid) => (
            <Select id={fid} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as WorkerKind })}>
              <option value="seller">بائع (يمكن أن يكون له حساب دخول)</option>
              <option value="driver">سائق (بدون حساب)</option>
            </Select>
          )}</Field>
          <Field label="الهاتف">{(id) => <Input id={id} type="tel" dir="ltr" className="text-right" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}</Field>
          <Field label="تاريخ البداية">{(id) => <Input id={id} type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />}</Field>
          <Field label="الراتب الشهري (دج)">{(id) => <NumInput id={id} value={form.monthly_salary} onChange={(e) => setForm({ ...form, monthly_salary: e.target.value })} />}</Field>
        </form>
      </Modal>
    </>
  )
}
