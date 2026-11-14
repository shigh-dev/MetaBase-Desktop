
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
})
