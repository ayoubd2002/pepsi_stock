import { useState, type ReactNode } from 'react'
import { Eye, EyeOff, Loader2, LogIn, Truck } from 'lucide-react'
import { signIn, useAuth } from '../lib/auth'
import { Button, Field, Input } from './ui'

/** Shows the login page until an account is signed in (skipped when the app has no cloud project). */
export default function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth()
  if (auth.status === 'local' || auth.status === 'signed_in') return <>{children}</>
  if (auth.status === 'loading') {
    return <div className="grid min-h-dvh place-items-center bg-slate-50"><Loader2 size={28} className="animate-spin text-brand-600" /></div>
  }
  return <Login message={auth.message} />
}

function Login({ message }: { message?: string }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(message ?? null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await signIn(username, password)
    if (err) { setError(err); setBusy(false) }
  }

  return (
    <div className="fade-in flex min-h-dvh items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30"><Truck size={26} /></div>
          <h1 className="text-2xl font-extrabold text-slate-900">تسجيل الدخول</h1>
          <p className="mt-1 text-sm text-slate-500">إدارة الديبو</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Field label="اسم المستخدم">{(id) => (
            <Input id={id} value={username} onChange={(e) => setUsername(e.target.value)} dir="ltr" className="text-right"
              autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus placeholder="مثال: ahmed" />
          )}</Field>
          <Field label="كلمة السر">{(id) => (
            <div className="relative">
              <Input id={id} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
                dir="ltr" className="pl-10 text-right" autoComplete="current-password" />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                className="absolute left-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-slate-700">
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          )}</Field>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}دخول
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500">ليس لديك حساب؟ اطلب من المسؤول إنشاء حساب لك.</p>
      </div>
    </div>
  )
}
