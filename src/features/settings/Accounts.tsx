import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Loader2, LogOut, Plus, RefreshCw, UserCheck, UserX, Users } from 'lucide-react'
import { manageUsers, pendingChanges, signOut, useAuth, type Profile } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { useRows } from '../../db/repo'
import type { Worker } from '../../db/schema'
import { Badge, Button, Card, Field, Input, Modal, Select } from '../../components/ui'
import { toast } from '../../components/toast'
import { useOnline } from '../../lib/useOnline'

const ROLE = { admin: 'مسؤول (أدمين)', seller: 'بائع' } as const

function PasswordInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return <Input id={id} type="text" dir="ltr" className="text-right" autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} placeholder="6 أحرف على الأقل" />
}

/** The signed-in account: name, role, change password, sign out. */
export function MyAccountCard() {
  const auth = useAuth()
  const [pw, setPw] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmOut, setConfirmOut] = useState<number | null>(null)
  const [leaving, setLeaving] = useState(false)
  if (auth.status !== 'signed_in') return null
  const p = auth.profile

  async function savePw(e: React.FormEvent) {
    e.preventDefault()
    if (!pw || pw.length < 6) return toast('كلمة السر: 6 أحرف على الأقل', true)
    setBusy(true)
    const res = await manageUsers({ action: 'change_own_password', password: pw })
    setBusy(false)
    if ('error' in res) return toast(res.error, true)
    toast('تم تغيير كلمة السر')
    setPw(null)
  }

  async function askSignOut() {
    const n = await pendingChanges()
    if (n > 0) setConfirmOut(n)
    else void doSignOut()
  }
  async function doSignOut() {
    setConfirmOut(null)
    setLeaving(true)
    await signOut()
  }

  return (
    <Card className="p-5">
      <h2 className="mb-3 font-bold">حسابي</h2>
      <div className="mb-4 flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">{(p.display_name || p.username).charAt(0)}</div>
        <div className="min-w-0">
          <div className="truncate font-bold text-slate-900">{p.display_name || p.username}</div>
          <div className="text-sm text-slate-500"><span dir="ltr">{p.username}</span> · {ROLE[p.role]}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setPw('')}><KeyRound size={17} />تغيير كلمة السر</Button>
        <Button variant="ghost" onClick={askSignOut} disabled={leaving}>{leaving ? <Loader2 size={17} className="animate-spin" /> : <LogOut size={17} />}{leaving ? 'جاري الخروج…' : 'تسجيل الخروج'}</Button>
      </div>

      <Modal open={pw !== null} onClose={() => setPw(null)} title="تغيير كلمة السر"
        footer={<><Button type="submit" form="mypw-form" className="flex-1" disabled={busy}>حفظ</Button><Button variant="secondary" onClick={() => setPw(null)}>إلغاء</Button></>}>
        <form id="mypw-form" onSubmit={savePw}>
          <Field label="كلمة السر الجديدة">{(id) => <PasswordInput id={id} value={pw ?? ''} onChange={setPw} />}</Field>
        </form>
      </Modal>

      <Modal open={confirmOut !== null} onClose={() => setConfirmOut(null)} title="تسجيل الخروج"
        footer={<><Button variant="danger" className="flex-1" onClick={doSignOut}>خروج على أي حال</Button><Button variant="secondary" onClick={() => setConfirmOut(null)}>إلغاء</Button></>}>
        <p className="text-sm text-slate-600">
          يوجد {confirmOut} تغيير لم يُرسل بعد إلى السحابة. اتصل بالإنترنت وانتظر المزامنة قبل الخروج، وإلا ستضيع هذه التغييرات.
        </p>
      </Modal>
    </Card>
  )
}

async function fetchProfiles(): Promise<Profile[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('profiles').select('id, username, role, worker_id, display_name, active').order('created_at')
  return error ? [] : (data as Profile[])
}

type Dialog =
  | { kind: 'create'; role: 'seller' | 'admin'; worker_id: string; username: string; password: string; display_name: string }
  | { kind: 'password'; profile: Profile; password: string }

/** Admin: list accounts, create seller/admin accounts, reset passwords, enable/disable. */
export function AccountsCard() {
  const auth = useAuth()
  const online = useOnline()
  const workers = useRows<Worker>('workers')
  const [list, setList] = useState<Profile[] | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)

  const [version, setVersion] = useState(0)
  const load = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    let off = false
    void fetchProfiles().then((rows) => { if (!off) setList(rows) })
    return () => { off = true }
  }, [version])

  if (auth.status !== 'signed_in' || auth.profile.role !== 'admin') return null
  const me = auth.profile.id
  const sellers = workers.filter((w) => (w.kind ?? 'seller') === 'seller')
  const withAccount = new Set((list ?? []).map((p) => p.worker_id).filter(Boolean))
  const free = sellers.filter((w) => !withAccount.has(w.id))
  const workerName = (id: string | null) => (id ? workers.find((w) => w.id === id)?.name : undefined)

  async function run(body: Record<string, unknown>, ok: string) {
    setBusy(true)
    const res = await manageUsers(body)
    setBusy(false)
    if ('error' in res) { toast(res.error, true); return false }
    toast(ok)
    load()
    return true
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!dialog) return
    if (dialog.kind === 'create') {
      if (dialog.role === 'seller' && !dialog.worker_id) return toast('اختر البائع', true)
      const done = await run({ action: 'create', role: dialog.role, worker_id: dialog.worker_id || null, username: dialog.username, password: dialog.password, display_name: dialog.display_name }, 'تم إنشاء الحساب')
      if (done) setDialog(null)
    } else {
      const done = await run({ action: 'set_password', id: dialog.profile.id, password: dialog.password }, 'تم تغيير كلمة السر')
      if (done) setDialog(null)
    }
  }

  const newSeller = () => setDialog({ kind: 'create', role: 'seller', worker_id: free[0]?.id ?? '', username: '', password: '', display_name: '' })

  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold"><Users size={18} />الحسابات</h2>
        <button type="button" onClick={() => void load()} aria-label="تحديث" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><RefreshCw size={16} /></button>
      </div>
      <p className="mb-4 text-sm text-slate-600">البائع يدخل باسم المستخدم وكلمة السر، ويرى الخرجات والزبائن والمنتجات فقط. السائق لا يدخل التطبيق.</p>

      {!online ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">إدارة الحسابات تحتاج اتصالاً بالإنترنت.</p>
      ) : list === null ? (
        <div className="grid h-20 place-items-center"><Loader2 className="animate-spin text-slate-400" /></div>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {list.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                  {p.display_name || p.username}
                  <Badge tone={p.role === 'admin' ? 'blue' : 'green'}>{ROLE[p.role]}</Badge>
                  {!p.active && <Badge tone="red">معطّل</Badge>}
                  {p.id === me && <Badge>أنت</Badge>}
                </div>
                <div className="text-xs text-slate-500"><span dir="ltr">{p.username}</span>{p.worker_id && ` · ${workerName(p.worker_id) ?? 'عامل محذوف'}`}</div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'password', profile: p, password: '' })}><KeyRound size={14} />كلمة السر</Button>
                {p.id !== me && (p.active
                  ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run({ action: 'set_active', id: p.id, active: false }, 'تم تعطيل الحساب')}><UserX size={14} />تعطيل</Button>
                  : <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run({ action: 'set_active', id: p.id, active: true }, 'تم تفعيل الحساب')}><UserCheck size={14} />تفعيل</Button>)}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={newSeller} disabled={!online}><Plus size={17} />حساب بائع</Button>
        <Button variant="ghost" onClick={() => setDialog({ kind: 'create', role: 'admin', worker_id: '', username: '', password: '', display_name: '' })} disabled={!online}><Plus size={17} />حساب مسؤول</Button>
      </div>
      {online && list && free.length === 0 && (
        <p className="mt-2 text-xs text-slate-500">{sellers.length === 0 ? 'أضف عاملاً من نوع «بائع» في صفحة العمال أولاً.' : 'كل البائعين لهم حسابات. لإضافة بائع جديد أضفه أولاً في صفحة العمال.'}</p>
      )}

      <Modal open={!!dialog} onClose={() => setDialog(null)}
        title={dialog?.kind === 'password' ? `كلمة سر جديدة: ${dialog.profile.display_name || dialog.profile.username}` : dialog?.role === 'admin' ? 'حساب مسؤول جديد' : 'حساب بائع جديد'}
        footer={<><Button type="submit" form="acct-form" className="flex-1" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />}حفظ</Button><Button variant="secondary" onClick={() => setDialog(null)}>إلغاء</Button></>}>
        {dialog && (
          <form id="acct-form" onSubmit={submit} className="space-y-3">
            {dialog.kind === 'create' && (
              <>
                {dialog.role === 'seller' ? (
                  <Field label="البائع">{(id) => (
                    <Select id={id} value={dialog.worker_id} onChange={(e) => setDialog({ ...dialog, worker_id: e.target.value })}>
                      {free.length === 0 && <option value="">لا يوجد بائع بدون حساب</option>}
                      {free.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </Select>
                  )}</Field>
                ) : (
                  <Field label="الاسم">{(id) => <Input id={id} value={dialog.display_name} onChange={(e) => setDialog({ ...dialog, display_name: e.target.value })} />}</Field>
                )}
                <Field label="اسم المستخدم" hint="حروف لاتينية صغيرة وأرقام، مثال: ahmed أو ahmed.b">{(id) => (
                  <Input id={id} dir="ltr" className="text-right" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    value={dialog.username} onChange={(e) => setDialog({ ...dialog, username: e.target.value.toLowerCase().replace(/\s/g, '') })} />
                )}</Field>
              </>
            )}
            <Field label="كلمة السر" hint="أعطها للشخص، ويمكنه تغييرها من «حسابي»">{(id) => <PasswordInput id={id} value={dialog.password} onChange={(v) => setDialog({ ...dialog, password: v })} />}</Field>
          </form>
        )}
      </Modal>
    </Card>
  )
}
