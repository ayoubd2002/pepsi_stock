import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './app/App.tsx'
import { startSync } from './db/sync'

// Ask the browser not to evict local data when storage is low.
navigator.storage?.persist?.().catch(() => {})
startSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
