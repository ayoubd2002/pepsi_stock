import { useState, type ReactNode } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'
import PinPad from './PinPad'
import { checkPin, hasPin, pinSkipped, setPin, skipPin } from '../lib/pin'
import { unlockApp, useLocked } from '../lib/lock'

type Mode = 'setup' | 'confirm'

/** Blocks the app until the PIN is entered. On first run, offers to create one. */
export default function PinGate({ children }: { children: ReactNode }) {
  const locked = useLocked()
  const [needsSetup, setNeedsSetup] = useState(() => !hasPin() && !pinSkipped())

  if (needsSetup) return <SetupPin onDone={() => setNeedsSetup(false)} />
  if (locked) return <Unlock />
  return <>{children}</>
}

function Shell({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="fade-in flex min-h-dvh flex-col items-center justify-center gap-8 bg-slate-50 px-6 py-10">
      <div className="text-center">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30">{icon}</div>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </div>
      {children}
    </div>
  )
}

function Unlock() {
  const [err, setErr] = useState(0)
  const [tries, setTries] = useState(0)
  return (
    <Shell icon={<Lock size={26} />} title="أدخل الرمز" subtitle={tries ? `رمز خاطئ (${tries})` : 'لفتح التطبيق'}>
      <PinPad
        error={err}
        onComplete={(pin) => {
          if (checkPin(pin)) unlockApp()
          else { setErr((e) => e + 1); setTries((t) => t + 1) }
        }}
      />
    </Shell>
  )
}

export function SetupPin({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [mode, setMode] = useState<Mode>('setup')
  const [first, setFirst] = useState('')
  const [err, setErr] = useState(0)
  return (
    <Shell
      icon={<ShieldCheck size={26} />}
      title={mode === 'setup' ? 'إنشاء رمز PIN' : 'أعد إدخال الرمز'}
      subtitle={mode === 'setup' ? '4 أرقام تحمي بيانات الديبو على هذا الجهاز' : err ? 'الرمزان غير متطابقين، أعد المحاولة' : 'للتأكيد'}
    >
      <PinPad
        key={mode}
        error={err}
        onComplete={(pin) => {
          if (mode === 'setup') { setFirst(pin); setMode('confirm') }
          else if (pin === first) { setPin(pin); onDone() }
          else { setErr((e) => e + 1); setMode('setup'); setFirst('') }
        }}
      />
      <div className="max-w-xs text-center text-xs text-slate-500">احفظ الرمز جيدًا: إن نُسي، امسح بيانات الموقع من إعدادات المتصفح، وترجع البيانات المتزامنة من السحابة.</div>
      <button
        className="text-sm font-semibold text-slate-500 hover:text-slate-800"
        onClick={() => { if (onCancel) onCancel(); else { skipPin(); onDone() } }}
      >
        {onCancel ? 'إلغاء' : 'لاحقًا'}
      </button>
    </Shell>
  )
}
