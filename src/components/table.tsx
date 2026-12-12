import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, ImageOff, MoreVertical } from 'lucide-react'
import { cx } from '../lib/cx'

export function TabBar<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60 p-1">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={cx(
            'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition-all',
            value === t.value ? 'bg-white text-brand-700 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="mr-1 tabular-nums opacity-70">({t.count})</span>}
        </button>
      ))}
    </div>
  )
}

export function ProgressBar({ ratio, tone }: { ratio: number; tone: 'green' | 'amber' | 'red' }) {
  const color = tone === 'green' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-rose-500'
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
      <div className={cx('h-full rounded-full transition-all duration-500', color)} style={{ width: `${Math.round(ratio * 100)}%` }} />
    </div>
  )
}

export function Thumb({ src, alt, size = 'md' }: { src?: string | null; alt: string; size?: 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'size-20' : 'size-11'
  return src ? (
    <img src={src} alt={alt} loading="lazy" className={cx(dim, 'shrink-0 rounded-xl border border-slate-200 bg-white object-cover')} />
  ) : (
    <div className={cx(dim, 'grid shrink-0 place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-slate-300')}>
      <ImageOff size={size === 'lg' ? 24 : 16} />
    </div>
  )
}

export function Pagination({ page, pages, total, from, to, onChange }: { page: number; pages: number; total: number; from: number; to: number; onChange: (p: number) => void }) {
  if (total === 0) return null
  const nums: (number | '…')[] = []
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }
  const btn = 'grid size-8 place-items-center rounded-lg text-sm font-semibold transition'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
      <span className="text-sm text-slate-500">عرض {from}–{to} من {total}</span>
      {pages > 1 && (
        <div className="flex items-center gap-1" dir="ltr">
          <button type="button" aria-label="السابق" disabled={page <= 1} onClick={() => onChange(page - 1)} className={cx(btn, 'border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40')}><ChevronLeft size={16} /></button>
          {nums.map((n, i) =>
            n === '…' ? <span key={`e${i}`} className="px-1 text-slate-400">…</span> : (
              <button key={n} type="button" onClick={() => onChange(n)} className={cx(btn, n === page ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50')}>{n}</button>
            ),
          )}
          <button type="button" aria-label="التالي" disabled={page >= pages} onClick={() => onChange(page + 1)} className={cx(btn, 'border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40')}><ChevronRight size={16} /></button>
        </div>
      )}
    </div>
  )
}

export type MenuItem = { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean }

/** ⋮ menu rendered in a portal so table scrolling never clips it. */
export function RowMenu({ items, label = 'المزيد' }: { items: MenuItem[]; label?: string }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [pos])

  function toggle() {
    if (pos) return setPos(null)
    const r = btn.current!.getBoundingClientRect()
    const width = 192
    const height = items.length * 40 + 8
    const top = r.bottom + height + 8 > window.innerHeight ? r.top - height - 4 : r.bottom + 4
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    setPos({ top, left })
  }

  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-label={label} aria-haspopup="menu" aria-expanded={!!pos}
        className="grid size-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800">
        <MoreVertical size={18} />
      </button>
      {pos && createPortal(
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div role="menu" className="pop-in fixed z-50 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl" style={{ top: pos.top, left: pos.left }}>
            {items.map((it) => (
              <button key={it.label} role="menuitem" type="button" onClick={() => { setPos(null); it.onClick() }}
                className={cx('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-sm font-medium transition', it.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-50')}>
                {it.icon}{it.label}
              </button>
            ))}
          </div>
        </>,
        document.body,
      )}
    </>
  )
}

export function KpiCard({ label, value, unit, hint, icon, tone = 'blue' }: { label: string; value: ReactNode; unit?: string; hint?: ReactNode; icon: ReactNode; tone?: 'blue' | 'amber' | 'red' | 'green' }) {
  const toneCls = {
    blue: ['bg-brand-50 text-brand-600', 'text-slate-900'],
    amber: ['bg-amber-50 text-amber-600', 'text-amber-600'],
    red: ['bg-rose-50 text-rose-600', 'text-rose-600'],
    green: ['bg-emerald-50 text-emerald-600', 'text-slate-900'],
  }[tone]
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span className={cx('grid size-8 place-items-center rounded-lg', toneCls[0])}>{icon}</span>
        <span className="text-sm font-semibold text-slate-600">{label}</span>
      </div>
      <div className={cx('mt-3 text-2xl font-bold tabular-nums', toneCls[1])}>
        {value}{unit && <span className="mr-1 text-base font-semibold">{unit}</span>}
      </div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  )
}
