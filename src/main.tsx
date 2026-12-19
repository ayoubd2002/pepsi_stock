import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { unlockAudioOnFirstTap } from './lib/notify'
import './index.css'
import App from './app/App.tsx'
import { startSync } from './db/sync'
import { startAuth } from './lib/auth'

// Ask the browser not to evict local data when storage is low.
navigator.storage?.persist?.().catch(() => {})
startSync()
startAuth()

unlockAudioOnFirstTap()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
