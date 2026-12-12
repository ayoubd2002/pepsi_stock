import { sha256 } from './crypto'

const KEY = 'depot.pin'
const SKIP = 'depot.pin.skipped'
const ROUNDS = 2000

type Stored = { salt: string; hash: string }

function derive(pin: string, salt: string) {
  let h = `${salt}:${pin}`
  for (let i = 0; i < ROUNDS; i++) h = sha256(h + salt)
  return h
}

function read(): Stored | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return v && typeof v.salt === 'string' && typeof v.hash === 'string' ? v : null
  } catch {
    return null
  }
}

export const hasPin = () => read() !== null
export const pinSkipped = () => localStorage.getItem(SKIP) === '1'
export const skipPin = () => localStorage.setItem(SKIP, '1')

export function setPin(pin: string) {
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: derive(pin, salt) }))
  localStorage.removeItem(SKIP)
}

export function checkPin(pin: string) {
  const s = read()
  return !!s && derive(pin, s.salt) === s.hash
}

export function removePin() {
  localStorage.removeItem(KEY)
}

export const isValidPin = (pin: string) => /^\d{4,6}$/.test(pin)
