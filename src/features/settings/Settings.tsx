import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bell, BellOff, CloudUpload, Download, KeyRound, RefreshCw, Save, ShieldOff, Volume2, VolumeX } from 'lucide-react'
import { enableSystem, playChime, setNotify, systemSupport, useNotify, type SystemSupport } from '../../lib/notify'
import { cx } from '../../lib/cx'
import { useRole } from '../../lib/auth'
import { AccountsCard, MyAccountCard } from './Accounts'
import { db, SYNCED_TABLES, type Settings as S } from '../../db/schema'
import { save, usePendingCount } from '../../db/repo'
import { syncNow, useSyncStatus } from '../../db/sync'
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
  const isAdmin = useRole() === 'admin'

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
      <PageHeader title={isAdmin ? 'الإعدادات' : 'حسابي'} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <MyAccountCard />
          {isAdmin && <AccountsCard />}
          {isAdmin && (settings === undefined ? <Card className="h-72 animate-pulse bg-slate-100/60" /> : <DepotForm initial={settings} />)}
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
          <NotificationsCard />
          {isAdmin && <CloudCard />}
          {isAdmin && <Card className="p-5">
            <h2 className="mb-2 font-bold">نسخة احتياطية</h2>
            <p className="mb-3 text-sm text-slate-600">احفظ ملف JSON بكل البيانات على الحاسوب.</p>
            <Button variant="secondary" onClick={exportBackup}><Download size={18} />تصدير نسخة</Button>
          </Card>}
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

  if (!cloudConfigured) {
    return (
      <Card className="p-5">
        <h2 className="mb-2 font-bold">المزامنة السحابية</h2>
        <p className="text-sm text-slate-600">غير مفعّلة. البيانات محفوظة على هذا الجهاز فقط.</p>
      </Card>
    )
  }

  const last = sync.lastSync ? new Date(sync.lastSync).toLocaleString('ar-DZ', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' }) : '—'
  return (
    <Card className="p-5">
      <h2 className="mb-1 font-bold">المزامنة السحابية</h2>
      <p className="mb-3 text-sm text-slate-600">تلقائية: عند فتح التطبيق، وعند رجوع الإنترنت، وبعد كل حفظ.</p>
      <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
        <div className="flex justify-between"><span>الاتصال</span><b className={online ? 'text-emerald-600' : 'text-amber-600'}>{online ? 'متصل' : 'بدون إنترنت'}</b></div>
        <div className="flex justify-between"><span>تغييرات تنتظر الرفع</span><b className="tabular-nums">{pending}</b></div>
        <div className="flex justify-between"><span>آخر مزامنة</span><b>{last}</b></div>
        {sync.phase === 'error' && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700" dir="ltr">{sync.error}</div>}
      </div>
      <Button variant="secondary" className="mt-3" disabled={sync.phase === 'syncing' || !online} onClick={() => void syncNow().then(() => toast('تمت المزامنة'))}>
        {sync.phase === 'syncing' ? <RefreshCw size={18} className="animate-spin" /> : <CloudUpload size={18} />}مزامنة الآن
      </Button>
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

function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40', checked ? 'bg-brand-600' : 'bg-slate-300')}>
      <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', checked ? 'left-0.5' : 'left-[22px]')} />
    </button>
  )
}

function NotificationsCard() {
  const n = useNotify()
  const [perm, setPerm] = useState<SystemSupport>(systemSupport)
  const systemOn = n.system && perm === 'granted'

  async function toggleSystem(on: boolean) {
    if (!on) return setNotify({ system: false })
    const res = await enableSystem()
    setPerm(res)
    if (res === 'granted') toast('تم تفعيل إشعارات الجهاز')
    else if (res === 'denied') toast('رفض المتصفح الإشعارات. فعّلها من إعدادات المتصفح لهذا الموقع', true)
  }

  return (
    <Card className="p-5">
      <h2 className="mb-1 font-bold">الإشعارات</h2>
      <p className="mb-4 text-sm text-slate-600">تنبيه عند نفاد منتج، أو نزوله تحت حد التنبيه، أو اقتراب انتهاء صلاحيته (30 يومًا) أو انتهائها.</p>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
        <div className="flex items-center gap-3 p-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">{n.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-800">صوت الإشعارات</div>
            <div className="text-xs text-slate-500">{n.sound ? 'مفعّل: رنّة عند كل تنبيه جديد' : 'معطّل: بدون صوت'}</div>
          </div>
          <Button size="sm" variant="ghost" onClick={playChime} disabled={!n.sound}>تجربة</Button>
          <Switch label="صوت الإشعارات" checked={n.sound} onChange={(v) => { setNotify({ sound: v }); if (v) playChime() }} />
        </div>

        <div className="flex items-center gap-3 p-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">{systemOn ? <Bell size={18} /> : <BellOff size={18} />}</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-800">إشعارات الجهاز</div>
            <div className="text-xs text-slate-500">
              {perm === 'unsupported' ? 'غير مدعومة في هذا المتصفح. على iPhone ثبّت التطبيق أولاً (مشاركة ← إضافة إلى الشاشة الرئيسية).'
                : perm === 'denied' ? 'مرفوضة من المتصفح. اسمح بالإشعارات لهذا الموقع من إعدادات المتصفح.'
                : systemOn ? 'تظهر في شريط إشعارات الهاتف أو الحاسوب.' : 'إظهار التنبيهات في شريط إشعارات الهاتف أو الحاسوب.'}
            </div>
          </div>
          <Switch label="إشعارات الجهاز" checked={systemOn} disabled={perm === 'unsupported' || perm === 'denied'} onChange={toggleSystem} />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">الإعداد خاص بهذا الجهاز. تصل الإشعارات عندما يكون التطبيق مفتوحًا أو في الخلفية.</p>
    </Card>
  )
}
