import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CloudUpload, Download, KeyRound, LogIn, LogOut, RefreshCw, Save, ShieldOff } from 'lucide-react'
import { db, SYNCED_TABLES, type Settings as S } from '../../db/schema'
import { save, usePendingCount } from '../../db/repo'
import { signIn, signOut, syncNow, useSyncStatus } from '../../db/sync'
import { Button, Card, Field, Input, Modal, PageHeader } from '../../components/ui'
import { SetupPin } from '../../components/PinGate'
import { toast } from '../../components/toast'
import { useOnline } from '../../lib/useOnline'
import { today } from '../../lib/dates'
import { cloudConfigured } from '../../lib/supabase'
import { hasPin, removePin } from '../../lib/pin'

/** null = no row yet; useLiveQuery gives undefined while still loading. Kept outside the component
 *  because the React Compiler mis-handles inline async arrows. */
async function loadSettings(): Promise<S | null> {
  return (await db.settings.toCollection().first()) ?? null
}

export default function Settings() {
  const settings = useLiveQuery(loadSettings, [])
  const [pinSetup, setPinSetup] = useState(false)
  const [pinOn, setPinOn] = useState(hasPin)
  const [confirmRemove, setConfirmRemove] = useState(false)

  if (pinSetup) {
    return (
      <div className="fixed inset-0 z-50">
        <SetupPin onDone={() => { setPinSetup(false); setPinOn(true); toast('تم حفظ الرمز') }} onCancel={() => setPinSetup(false)} />
      </div>
    )
  }

  async function exportBackup() {
    const data: Record<string, unknown[]> = {}
    for (const t of SYNCED_TABLES) data[t] = await db.table(t).toArray()
    const blob = new Blob([JSON.stringify({ version: 1, exported_at: new Date().toISOString(), data }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `depot-backup-${today()}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast('تم تصدير النسخة الاحتياطية')
  }

  return (
    <>
      <PageHeader title="الإعدادات" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {settings === undefined ? <Card className="h-72 animate-pulse bg-slate-100/60" /> : <DepotForm initial={settings} />}
          <Card className="p-5">
            <h2 className="mb-2 font-bold">رمز الدخول PIN</h2>
            <p className="mb-3 text-sm text-slate-600">
              {pinOn ? 'التطبيق محمي برمز. يُقفل عند فتحه، أو بعد 5 دقائق في الخلفية.' : 'التطبيق غير محمي برمز على هذا الجهاز.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant={pinOn ? 'secondary' : 'primary'} onClick={() => setPinSetup(true)}><KeyRound size={18} />{pinOn ? 'تغيير الرمز' : 'إنشاء رمز'}</Button>
              {pinOn && <Button variant="ghost" onClick={() => setConfirmRemove(true)}><ShieldOff size={18} />إزالة الرمز</Button>}
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <CloudCard />
          <Card className="p-5">
            <h2 className="mb-2 font-bold">نسخة احتياطية</h2>
            <p className="mb-3 text-sm text-slate-600">احفظ ملف JSON بكل البيانات على الحاسوب.</p>
            <Button variant="secondary" onClick={exportBackup}><Download size={18} />تصدير نسخة</Button>
          </Card>
        </div>
      </div>

      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} title="إزالة الرمز"
        footer={<><Button variant="danger" className="flex-1" onClick={() => { removePin(); setPinOn(false); setConfirmRemove(false); toast('أُزيل الرمز') }}>إزالة</Button><Button variant="secondary" onClick={() => setConfirmRemove(false)}>إلغاء</Button></>}>
        <p className="text-sm text-slate-600">سيفتح التطبيق على هذا الجهاز بدون رمز.</p>
      </Modal>
    </>
  )
}

function CloudCard() {
  const sync = useSyncStatus()
  const pending = usePendingCount()
  const online = useOnline()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  if (!cloudConfigured) {
    return (
      <Card className="p-5">
        <h2 className="mb-2 font-bold">المزامنة السحابية</h2>
        <p className="text-sm text-slate-600">غير مفعّلة بعد. البيانات محفوظة على هذا الجهاز فقط، والتغييرات ({pending}) محفوظة في الانتظار وستُرفع كلها عند تفعيل السحابة.</p>
      </Card>
    )
  }

  async function login(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) return toast('أدخل الإيميل وكلمة السر', true)
    setBusy(true)
    try {
      await signIn(email.trim(), password)
      setPassword('')
      toast('تم تسجيل الدخول')
    } catch {
      toast('الإيميل أو كلمة السر غير صحيحة', true)
    }
    setBusy(false)
  }

  if (sync.phase === 'signed_out' || !sync.email) {
    return (
      <Card className="p-5">
        <h2 className="mb-1 font-bold">المزامنة السحابية</h2>
        <p className="mb-4 text-sm text-slate-600">سجّل الدخول مرة واحدة على كل جهاز لتتزامن البيانات بينها.</p>
        <form onSubmit={login} className="space-y-3">
          <Field label="الإيميل">{(id) => <Input id={id} type="email" dir="ltr" autoComplete="email" className="text-right" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Field label="كلمة السر">{(id) => <Input id={id} type="password" dir="ltr" autoComplete="current-password" className="text-right" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <Button type="submit" disabled={busy || !online}><LogIn size={18} />{online ? 'تسجيل الدخول' : 'يحتاج اتصالًا بالإنترنت'}</Button>
        </form>
      </Card>
    )
  }

  const last = sync.lastSync ? new Date(sync.lastSync).toLocaleString('ar-DZ', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' }) : '—'
  return (
    <Card className="p-5">
      <h2 className="mb-2 font-bold">المزامنة السحابية</h2>
      <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
        <div className="flex justify-between gap-2"><span>الحساب</span><b dir="ltr" className="truncate">{sync.email}</b></div>
        <div className="flex justify-between"><span>الاتصال</span><b className={online ? 'text-emerald-600' : 'text-amber-600'}>{online ? 'متصل' : 'بدون إنترنت'}</b></div>
        <div className="flex justify-between"><span>تغييرات تنتظر الرفع</span><b className="tabular-nums">{pending}</b></div>
        <div className="flex justify-between"><span>آخر مزامنة</span><b>{last}</b></div>
        {sync.phase === 'error' && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700" dir="ltr">{sync.error}</div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" disabled={sync.phase === 'syncing' || !online} onClick={() => void syncNow().then(() => toast('تمت المزامنة'))}>
          {sync.phase === 'syncing' ? <RefreshCw size={18} className="animate-spin" /> : <CloudUpload size={18} />}مزامنة الآن
        </Button>
        <Button variant="ghost" onClick={() => void signOut()}><LogOut size={18} />تسجيل الخروج</Button>
      </div>
    </Card>
  )
}

function DepotForm({ initial }: { initial: S | null }) {
  const [form, setForm] = useState({ depot_name: initial?.depot_name ?? '', phone: initial?.phone ?? '', address: initial?.address ?? '' })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    await save<S>('settings', { ...(initial ? { id: initial.id } : {}), depot_name: form.depot_name.trim(), phone: form.phone.trim(), address: form.address.trim() })
    toast('تم حفظ المعلومات')
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 font-bold">معلومات الديبو</h2>
      <form onSubmit={submit} className="space-y-3">
        <Field label="اسم الديبو">{(id) => <Input id={id} value={form.depot_name} onChange={(e) => setForm({ ...form, depot_name: e.target.value })} placeholder="ديبو المشروبات" />}</Field>
        <Field label="الهاتف">{(id) => <Input id={id} type="tel" dir="ltr" className="text-right" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}</Field>
        <Field label="العنوان">{(id) => <Input id={id} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />}</Field>
        <Button type="submit"><Save size={18} />حفظ</Button>
      </form>
    </Card>
  )
}
