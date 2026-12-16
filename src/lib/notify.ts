import { useSyncExternalStore } from 'react'

/**
 * Notification preferences and state, kept per device (localStorage):
 * whether to play a sound, whether to show system notifications,
 * which alerts were already announced and which were read.
 */
const KEY = 'depot.notify.v1'

export interface NotifyState {
  sound: boolean
  system: boolean
  /** alert ids already announced (sound / system notification) */
  known: string[]
  /** alert ids the user has read */
  read: string[]
  /** false until the first check on this device: existing alerts are not announced then */
  started: boolean
}

const DEFAULTS: NotifyState = { sound: true, system: false, known: [], read: [], started: false }

function load(): NotifyState {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return DEFAULTS
  }
}

let state = load()
const listeners = new Set<() => void>()

export function getNotify() {
  return state
}

export function setNotify(patch: Partial<NotifyState>) {
  state = { ...state, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage full or blocked */ }
  listeners.forEach((l) => l())
}

export function useNotify(): NotifyState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, getNotify)
}

// ── sound ────────────────────────────────────────────────────────────────

let ctx: AudioContext | null = null

/** A short two-note chime, made in the browser (no audio file to download). */
export function playChime() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime
    for (const [i, freq] of [880, 1318.5].entries()) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const t = t0 + i * 0.16
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.5)
    }
  } catch { /* audio not available */ }
}

/** Browsers only let a page play sound after a tap; prepare the audio on the first one. */
export function unlockAudioOnFirstTap() {
  const unlock = () => {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AC) { ctx ??= new AC(); void ctx.resume() }
    } catch { /* ignore */ }
    window.removeEventListener('pointerdown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
}

// ── system notifications ─────────────────────────────────────────────────

export type SystemSupport = 'granted' | 'denied' | 'default' | 'unsupported'

export function systemSupport(): SystemSupport {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

/** Ask the browser for permission. Must be called from a tap. */
export async function enableSystem(): Promise<SystemSupport> {
  if (systemSupport() === 'unsupported') return 'unsupported'
  const res = await Notification.requestPermission()
  setNotify({ system: res === 'granted' })
  return res
}

/** Show a notification in the phone/computer notification bar (through the service worker when there is one). */
export async function showSystem(title: string, body: string) {
  if (!getNotify().system || systemSupport() !== 'granted') return
  const options: NotificationOptions = { body, icon: '/pwa-192x192.png', badge: '/pwa-64x64.png', tag: 'depot-alerts', lang: 'ar', dir: 'rtl' }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, options)
    else new Notification(title, options)
  } catch { /* not allowed in this context */ }
}
