import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Boxes, Home, LayoutGrid, Package, Settings, Truck, Users, UserCog, Wallet, CloudOff, Cloud, X, FileBarChart, Lock, RefreshCw, AlertCircle, HardDrive,
} from 'lucide-react'
import { db } from '../db/schema'
import { usePendingCount } from '../db/repo'
import { cx } from '../lib/cx'
import { Toaster } from '../components/toast'
import { useOnline } from '../lib/useOnline'
import { useSyncStatus, syncNow } from '../db/sync'
import { lockApp } from '../lib/lock'
import { hasPin } from '../lib/pin'
import { AlertAnnouncer, NotificationBell } from '../components/Notifications'
import { useAuth } from '../lib/auth'

/** What a seller sees: trips, customers, products and their account. */
const SELLER_PAGES = new Set(['/trips', '/products', '/customers', '/settings'])

const NAV = [
  { to: '/', label: 'الرئيسية', icon: Home, main: true },
  { to: '/trips', label: 'الخرجات', icon: Truck, main: true },
  { to: '/products', label: 'المنتجات', icon: Package, main: true },
  { to: '/customers', label: 'الزبائن', icon: Users, main: true },
  { to: '/stock', label: 'حركة المخزون', icon: Boxes },
  { to: '/workers', label: 'العمال', icon: UserCog },
  { to: '/cash', label: 'الصندوق', icon: Wallet },
  { to: '/reports', label: 'التقارير', icon: FileBarChart },
  { to: '/settings', label: 'الإعدادات', icon: Settings },
]

function SyncBadge() {
  const online = useOnline()
  const pending = usePendingCount()
  const sync = useSyncStatus()

  let tone = 'bg-emerald-50 text-emerald-700'
  let icon = <Cloud size={14} />
  let label = 'متزامن'
  if (sync.phase === 'disabled') {
    tone = 'bg-slate-100 text-slate-600'; icon = <HardDrive size={14} />; label = 'محلي'
  } else if (!online) {
    tone = 'bg-amber-50 text-amber-700'; icon = <CloudOff size={14} />; label = 'بدون إنترنت'
  } else if (sync.phase === 'syncing') {
    tone = 'bg-brand-50 text-brand-700'; icon = <RefreshCw size={14} className="animate-spin" />; label = 'مزامنة…'
  } else if (sync.phase === 'error') {
    tone = 'bg-rose-50 text-rose-700'; icon = <AlertCircle size={14} />; label = 'خطأ مزامنة'
  } else if (pending > 0) {
    tone = 'bg-amber-50 text-amber-700'; label = 'في الانتظار'
  }

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      className={cx('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors', tone)}
      title={sync.error ?? (pending ? `${pending} تغيير ينتظر الرفع` : undefined)}
    >
      {icon}
      {label}
      {pending > 0 && <span className="tabular-nums opacity-70">· {pending}</span>}
    </button>
  )
}

function LockButton({ className }: { className?: string }) {
  if (!hasPin()) return null
  return (
    <button type="button" onClick={lockApp} aria-label="قفل التطبيق" title="قفل التطبيق" className={cx('rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700', className)}>
      <Lock size={16} />
    </button>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  const depot = useLiveQuery(() => db.settings.toCollection().first(), [])
  const name = depot?.depot_name || 'ديبو المشروبات'
  const isActive = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to))
  const auth = useAuth()
  const isSeller = auth.status === 'signed_in' && auth.profile.role === 'seller'
  const nav = isSeller
    ? NAV.filter((n) => SELLER_PAGES.has(n.to)).map((n) => ({ ...n, main: true, label: n.to === '/settings' ? 'حسابي' : n.label }))
    : NAV
  const hasMore = nav.some((n) => !n.main)
  const moreActive = nav.some((n) => !n.main && isActive(n.to))

  return (
    <div className="min-h-dvh md:flex">
      <Toaster />
      <AlertAnnouncer />

      {/* Desktop sidebar */}
      <aside className="no-print hidden md:flex sticky top-0 h-dvh w-60 shrink-0 flex-col border-l border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="grid size-9 place-items-center rounded-xl bg-brand-600 text-white"><Truck size={18} /></div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold text-slate-900">{name}</div>
            <div className="text-xs text-slate-500">إدارة الديبو</div>
          </div>
          <NotificationBell />
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                cx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )
              }
            >
              <n.icon size={19} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        {auth.status === 'signed_in' && (
          <NavLink to="/settings" className="mx-3 flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50">
            <span className="grid size-7 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{(auth.profile.display_name || auth.profile.username).charAt(0)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-800">{auth.profile.display_name || auth.profile.username}</span>
              <span className="block text-xs text-slate-500">{auth.profile.role === 'admin' ? 'مسؤول' : 'بائع'}</span>
            </span>
          </NavLink>
        )}
        <div className="flex items-center justify-between p-4"><SyncBadge /><LockButton /></div>
      </aside>

      {/* Mobile top bar */}
      <header className="no-print md:hidden sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white"><Truck size={16} /></div>
          <span className="font-bold">{name}</span>
        </div>
        <div className="flex items-center gap-1"><NotificationBell /><LockButton /><SyncBadge /></div>
      </header>

      <main className="min-w-0 flex-1 px-4 py-5 pb-28 md:px-8 md:py-8 md:pb-8">
        <div key={pathname} className="page-in mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="no-print md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur pb-safe">
        <div className={cx('grid', hasMore ? 'grid-cols-5' : 'grid-cols-4')}>
          {nav.filter((n) => n.main).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition-colors', isActive ? 'text-brand-600' : 'text-slate-500')
              }
            >
              <n.icon size={22} />
              {n.label}
            </NavLink>
          ))}
          {hasMore && <button
            onClick={() => setMore(true)}
            className={cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', moreActive ? 'text-brand-600' : 'text-slate-500')}
          >
            <LayoutGrid size={22} />
            المزيد
          </button>}
        </div>
      </nav>

      {more && (
        <div className="md:hidden fixed inset-0 z-40" onClick={() => setMore(false)}>
          <div className="fade-in absolute inset-0 bg-slate-900/30" />
          <div className="sheet-in absolute inset-x-0 bottom-0 rounded-t-3xl bg-white p-4 pb-safe" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <span className="font-bold">المزيد</span>
              <button onClick={() => setMore(false)} className="p-1 text-slate-400" aria-label="إغلاق"><X size={20} /></button>
            </div>
            <div className="grid grid-cols-4 gap-2 pb-4">
              {nav.filter((n) => !n.main).map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  onClick={() => setMore(false)}
                  className={cx(
                    'flex flex-col items-center gap-1.5 rounded-2xl py-3 text-xs font-semibold',
                    isActive(n.to) ? 'bg-brand-50 text-brand-700' : 'bg-slate-50 text-slate-600',
                  )}
                >
                  <n.icon size={22} />
                  {n.label}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
