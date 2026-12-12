/* eslint-disable react-refresh/only-export-components -- toast() is a tiny global helper next to its Toaster */
import { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle } from 'lucide-react'

type T = { id: number; text: string; error?: boolean }
let push: (t: T) => void = () => {}
let n = 0

export function toast(text: string, error = false) {
  push({ id: ++n, text, error })
}

export function Toaster() {
  const [items, setItems] = useState<T[]>([])
  useEffect(() => {
    push = (t) => {
      setItems((s) => [...s, t])
      setTimeout(() => setItems((s) => s.filter((x) => x.id !== t.id)), 2600)
    }
    return () => { push = () => {} }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          className="pop-in pointer-events-auto flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          {t.error ? <AlertCircle size={18} className="text-rose-400" /> : <CheckCircle2 size={18} className="text-emerald-400" />}
          {t.text}
        </div>
      ))}
    </div>
  )
}
