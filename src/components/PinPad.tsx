import { useCallback, useEffect, useState } from 'react'
import { Delete } from 'lucide-react'
import { cx } from '../lib/cx'

/** Dots + on-screen keypad. Also accepts the physical keyboard. */
export default function PinPad({
  length = 4,
  error,
  onComplete,
}: {
  length?: number
  error?: number // bump to shake & clear
  onComplete: (pin: string) => void
}) {
  const [pin, setPin] = useState('')
  const [shake, setShake] = useState(false)
  const [lastError, setLastError] = useState(error)

  // reset on a new error (derived state, no effect needed)
  if (error !== lastError) {
    setLastError(error)
    setPin('')
    setShake(true)
  }

  const press = useCallback(
    (d: string) => {
      if (pin.length >= length) return
      const next = pin + d
      setPin(next)
      if (next.length === length) setTimeout(() => onComplete(next), 120)
    },
    [pin, length, onComplete],
  )
  const back = useCallback(() => setPin((p) => p.slice(0, -1)), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press, back])

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']
  return (
    <div className="flex flex-col items-center gap-8">
      <div className={cx('flex gap-4', shake && 'shake')} onAnimationEnd={() => setShake(false)} dir="ltr">
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            className={cx(
              'size-4 rounded-full border-2 transition-all duration-150',
              i < pin.length ? 'scale-110 border-brand-600 bg-brand-600' : 'border-slate-300',
              shake && 'border-rose-500 bg-rose-500',
            )}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3" dir="ltr">
        {keys.map((k, i) =>
          k === '' ? <span key={i} /> : (
            <button
              key={i}
              type="button"
              onClick={() => (k === 'del' ? back() : press(k))}
              aria-label={k === 'del' ? 'حذف' : k}
              className="grid size-18 place-items-center rounded-full bg-white text-2xl font-semibold text-slate-800 shadow-sm ring-1 ring-slate-200 transition active:scale-95 active:bg-brand-50 hover:bg-slate-50"
            >
              {k === 'del' ? <Delete size={24} className="text-slate-500" /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
