import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArrowRight, Banknote, MinusCircle, Pencil } from 'lucide-react'
import { db, type CashMovement, type DeductionType, type SalaryPayment, type Trip, type Worker, type WorkerDeduction, type WorkerKind } from '../../db/schema'
import { archive, save, useRows, writeAll } from '../../db/repo'
import { manageUsers } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { Badge, Button, Card, Empty, Field, Input, Modal, NumInput, PageHeader, Select, Stat, Table } from '../../components/ui'
import { toast } from '../../components/toast'
import { dzd, toInt } from '../../lib/money'
import { dateLabel, monthLabel, thisMonth, today } from '../../lib/dates'
import { monthDeductions, netSalary } from '../../logic/salary'

const DEDUCTION_LABEL: Record<DeductionType, string> = { advance: 'سلفة', shortage: 'نقص', absence: 'غياب', other: 'أخرى' }

export default function WorkerDetail() {
  const { id = '' } = useParams()
  const worker = useLiveQuery(() => db.workers.get(id), [id])
  const deductions = useRows<WorkerDeduction>('worker_deductions')
  const payments = useRows<SalaryPayment>('salary_payments')
  const trips = useRows<Trip>('trips')
  const [month, setMonth] = useState(thisMonth())
  const [ded, setDed] = useState<{ type: DeductionType; amount: string; date: string; note: string } | null>(null)
  const [edit, setEdit] = useState<{ name: string; phone: string; monthly_salary: string; kind: WorkerKind } | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const navigate = useNavigate()

  const monthDed = useMemo(() => monthDeductions(deductions, id, month).sort((a, b) => b.date.localeCompare(a.date)), [deductions, id, month])
  const paid = payments.find((p) => p.worker_id === id && p.month === month)
  const workerTrips = trips.filter((t) => t.worker_id === id && t.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date))

  if (worker === undefined) return null
  if (!worker || worker.deleted) return <Empty text="العامل غير موجود" action={<Link to="/workers"><Button variant="secondary">رجوع</Button></Link>} />

  const { total, net } = netSalary(worker.monthly_salary, monthDed)

  /** Archive (not delete): history stays; a login account linked to the worker is disabled. */
  async function doArchive() {
    setArchiving(true)
    await archive('workers', id)
    let accountNote = ''
    if (supabase) {
      const { data, error } = await supabase.from('profiles').select('id').eq('worker_id', id).eq('active', true)
      if (error) accountNote = ' · تعذّر التحقق من حسابه: عطّله من الإعدادات عند توفر الإنترنت'
      for (const p of data ?? []) {
        const res = await manageUsers({ action: 'set_active', id: p.id, active: false })
        accountNote = 'error' in res ? ' · تعذّر تعطيل حسابه: عطّله من الإعدادات' : ' · وتم تعطيل حساب دخوله'
      }
    }
    toast(`تمت أرشفة العامل${accountNote}`, accountNote.includes('تعذّر'))
    navigate('/workers')
  }

  async function addDeduction(e: React.FormEvent) {
    e.preventDefault()
    if (!ded) return
    const amount = toInt(ded.amount)
    if (amount <= 0) return toast('أدخل المبلغ', true)
    await writeAll(async () => {
      const did = await save<WorkerDeduction>('worker_deductions', { worker_id: id, date: ded.date, type: ded.type, amount, note: ded.note.trim() })
      // an advance is cash handed to the worker
      if (ded.type === 'advance') {
        await save<CashMovement>('cash_movements', { date: ded.date, type: 'out', amount: -amount, category: 'advance', ref_id: did, note: `سلفة ${worker!.name}` })
      }
    })
    toast('تم تسجيل الاقتطاع')
    setDed(null)
  }

  async function paySalary() {
    await writeAll(async () => {
      const existing = await db.salary_payments.where('worker_id').equals(id).filter((p) => p.month === month && !p.deleted).first()
      if (existing) throw new Error('paid')
      const pid = await save<SalaryPayment>('salary_payments', {
        worker_id: id, month, base_salary: worker!.monthly_salary, total_deductions: total, net_paid: net, paid_at: new Date().toISOString(),
      })
      if (net > 0) await save<CashMovement>('cash_movements', { date: today(), type: 'out', amount: -net, category: 'salary', ref_id: pid, note: `راتب ${worker!.name} - ${monthLabel(month)}` })
    }).then(
      () => toast('تم دفع الراتب'),
      () => toast('الراتب مدفوع مسبقًا لهذا الشهر', true),
    )
    setPayOpen(false)
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!edit?.name.trim()) return toast('اكتب الاسم', true)
    await save<Worker>('workers', { id, name: edit.name.trim(), phone: edit.phone.trim(), monthly_salary: toInt(edit.monthly_salary), kind: edit.kind })
    toast('تم الحفظ')
    setEdit(null)
  }

  return (
    <>
      <Link to="/workers" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowRight size={16} />العمال</Link>
      <PageHeader
        title={worker.name}
        subtitle={worker.phone && <span dir="ltr">{worker.phone}</span>}
        action={<>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} className="w-40" />
          <Button variant="secondary" onClick={() => setEdit({ name: worker.name, phone: worker.phone, monthly_salary: String(worker.monthly_salary), kind: worker.kind ?? 'seller' })}><Pencil size={16} />تعديل</Button>
          <Button variant="ghost" onClick={() => setConfirmArchive(true)}><Archive size={16} />أرشفة</Button>
        </>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="الراتب الشهري" value={dzd(worker.monthly_salary)} />
        <Stat label="اقتطاعات الشهر" value={dzd(total)} tone="red" />
        <Stat label="الصافي" value={dzd(net)} tone="green" />
        <Stat label="حالة الراتب" value={paid ? <Badge tone="green">مدفوع</Badge> : <Badge tone="amber">غير مدفوع</Badge>} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setDed({ type: 'advance', amount: '', date: today(), note: '' })}><MinusCircle size={18} />إضافة اقتطاع</Button>
        <Button disabled={!!paid} onClick={() => setPayOpen(true)}><Banknote size={18} />{paid ? 'تم دفع الراتب' : `دفع راتب ${monthLabel(month)}`}</Button>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="px-4 pt-4 font-bold">اقتطاعات {monthLabel(month)}</div>
          {monthDed.length === 0 ? <p className="p-4 text-sm text-slate-500">لا توجد اقتطاعات.</p> : (
            <Table head={['التاريخ', 'النوع', 'المبلغ', 'ملاحظة']}>
              {monthDed.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{dateLabel(d.date)}</td>
                  <td className="px-4 py-2.5"><Badge tone={d.type === 'shortage' ? 'red' : 'default'}>{DEDUCTION_LABEL[d.type]}</Badge></td>
                  <td className="px-4 py-2.5 font-bold text-rose-600">{dzd(d.amount)}</td>
                  <td className="px-4 py-2.5 text-slate-500">{d.note || '—'}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card>
          <div className="px-4 pt-4 font-bold">خرجات {monthLabel(month)}</div>
          {workerTrips.length === 0 ? <p className="p-4 text-sm text-slate-500">لا توجد خرجات.</p> : (
            <Table head={['التاريخ', 'الحالة', 'المبيعات', 'النقص']}>
              {workerTrips.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 whitespace-nowrap"><Link className="text-brand-600 hover:underline" to={`/trips/${t.id}`}>{dateLabel(t.date)}</Link></td>
                  <td className="px-4 py-2.5">{t.status === 'open' ? <Badge tone="amber">مفتوحة</Badge> : <Badge tone="green">محاسَبة</Badge>}</td>
                  <td className="px-4 py-2.5">{t.status === 'settled' ? dzd(t.total_sales) : '—'}</td>
                  <td className="px-4 py-2.5 text-rose-600">{t.shortage ? dzd(t.shortage) : '—'}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>

      <Modal open={!!ded} onClose={() => setDed(null)} title="إضافة اقتطاع"
        footer={<><Button type="submit" form="ded-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setDed(null)}>إلغاء</Button></>}>
        {ded && (
          <form id="ded-form" onSubmit={addDeduction} className="space-y-3">
            <Field label="النوع" hint={ded.type === 'advance' ? 'السلفة تُسجَّل أيضًا كخروج من الصندوق' : undefined}>{(fid) => (
              <Select id={fid} value={ded.type} onChange={(e) => setDed({ ...ded, type: e.target.value as DeductionType })}>
                <option value="advance">سلفة</option><option value="absence">غياب</option><option value="shortage">نقص</option><option value="other">أخرى</option>
              </Select>
            )}</Field>
            <Field label="المبلغ (دج)">{(fid) => <NumInput id={fid} value={ded.amount} onChange={(e) => setDed({ ...ded, amount: e.target.value })} />}</Field>
            <Field label="التاريخ">{(fid) => <Input id={fid} type="date" value={ded.date} onChange={(e) => setDed({ ...ded, date: e.target.value || today() })} />}</Field>
            <Field label="ملاحظة">{(fid) => <Input id={fid} value={ded.note} onChange={(e) => setDed({ ...ded, note: e.target.value })} placeholder="اختياري" />}</Field>
          </form>
        )}
      </Modal>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="دفع الراتب"
        footer={<><Button className="flex-1" onClick={paySalary}>تأكيد الدفع</Button><Button variant="secondary" onClick={() => setPayOpen(false)}>إلغاء</Button></>}>
        <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
          <div className="flex justify-between"><span>الراتب</span><b>{dzd(worker.monthly_salary)}</b></div>
          <div className="flex justify-between text-rose-600"><span>الاقتطاعات</span><b>− {dzd(total)}</b></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base"><span>الصافي المدفوع</span><b className="text-emerald-600">{dzd(net)}</b></div>
        </div>
        <p className="text-xs text-slate-500">يُسجَّل المبلغ كخروج من الصندوق.</p>
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="تعديل العامل"
        footer={<><Button type="submit" form="wedit-form" className="flex-1">حفظ</Button><Button variant="secondary" onClick={() => setEdit(null)}>إلغاء</Button></>}>
        {edit && (
          <form id="wedit-form" onSubmit={saveEdit} className="space-y-3">
            <Field label="الاسم">{(fid) => <Input id={fid} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
            <Field label="النوع">{(fid) => (
            <Select id={fid} value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as WorkerKind })}>
              <option value="seller">بائع (يمكن أن يكون له حساب دخول)</option>
              <option value="driver">سائق (بدون حساب)</option>
            </Select>
          )}</Field>
            <Field label="الهاتف">{(fid) => <Input id={fid} dir="ltr" className="text-right" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />}</Field>
            <Field label="الراتب الشهري (دج)">{(fid) => <NumInput id={fid} value={edit.monthly_salary} onChange={(e) => setEdit({ ...edit, monthly_salary: e.target.value })} />}</Field>
          </form>
        )}
      </Modal>
      <Modal open={confirmArchive} onClose={() => setConfirmArchive(false)} title="أرشفة العامل"
        footer={<><Button variant="danger" className="flex-1" disabled={archiving} onClick={doArchive}><Archive size={16} />أرشفة</Button><Button variant="secondary" onClick={() => setConfirmArchive(false)}>إلغاء</Button></>}>
        <div className="space-y-2 text-sm text-slate-600">
          <p>سيختفي «{worker.name}» من قائمة العمال ومن اختيار العامل في الخرجات والزبائن.</p>
          <p>تبقى خرجاته ورواتبه واقتطاعاته القديمة محفوظة وتظهر في التقارير. إذا كان له حساب دخول فسيُعطَّل.</p>
        </div>
      </Modal>
    </>
  )
}
