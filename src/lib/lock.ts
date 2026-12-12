import { useSyncExternalStore } from 'react'
import { hasPin } from './pin'

/** App lock state shared between the PIN screen and the "lock" button. */
let locked = hasPin()
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function lockApp() {
  if (!hasPin()) return
  locked = true
  emit()
}
export function unlockApp() {
  locked = false
  emit()
}
export function useLocked() {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb) },
    () => locked,
  )
}

// Lock again when the app was in the background for more than 5 minutes.
const AWAY_MS = 5 * 60 * 1000
let hiddenAt = 0
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) lockApp()
  })
}
