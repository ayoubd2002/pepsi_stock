import { useRegisterSW } from 'virtual:pwa-register/react'
import { RefreshCw, X } from 'lucide-react'
import { Button } from './ui'

/** Shows "update available" when a new version is deployed, and "ready offline" on first install. */
export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // check for a new version every hour while the app stays open
      if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000)
    },
  })

  if (!needRefresh && !offlineReady) return null
  const close = () => { setNeedRefresh(false); setOfflineReady(false) }

  return (
    <div className="no-print pop-in fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-slate-900 p-3 pr-4 text-sm text-white shadow-xl md:bottom-6">
      <span className="flex-1">{needRefresh ? 'تحديث جديد متوفر للتطبيق' : 'التطبيق جاهز للعمل بدون إنترنت'}</span>
      {needRefresh && <Button size="sm" onClick={() => updateServiceWorker(true)}><RefreshCw size={14} />تحديث</Button>}
      <button onClick={close} className="p-1 text-slate-400 hover:text-white" aria-label="إغلاق"><X size={18} /></button>
    </div>
  )
}
