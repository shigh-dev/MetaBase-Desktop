
// src/renderer/src/main.tsx

import './styles/theme.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from './theme/theme-provider'
import { initializeI18n } from './i18n'
import App from './App'

async function bootstrap(): Promise<void> {
  await initializeI18n()

  const container = document.getElementById('root')

  if (!container) {
    throw new Error('REACT_ROOT_NOT_FOUND')
  }

  createRoot(container).render(
    <StrictMode>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </StrictMode>
  )
}

void bootstrap().catch((error: unknown) => {
  console.error('[MetaBase] Frontend initialization failed:', error)
  const root = document.getElementById('root')
  if (root) {
    const message = document.createElement('p')
    message.setAttribute('role', 'alert')
    message.className = 'm-6 rounded-xl border border-line bg-surface p-4 text-sm text-content'
    message.textContent = 'MetaBase: Startup failed. Reopen the window. / راه‌اندازی ناموفق بود؛ پنجره را دوباره باز کنید. / پیل ناکام سو؛ کړکۍ بیا خلاصه کړئ.'
    root.replaceChildren(message)
  }
})
