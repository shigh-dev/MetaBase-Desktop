// src/renderer/src/App.tsx

import { useTranslation } from 'react-i18next'
import { Toaster } from 'sonner'
import DesignTheme from './components/ui/DesignTheme'

import { AppRouter } from './app/router'
import { useTheme } from './theme/theme-provider'

export default function App(): React.JSX.Element {
  const { resolved } = useTheme()
  const { i18n } = useTranslation()
  const direction = i18n.dir(i18n.resolvedLanguage ?? i18n.language)

  return (
    <>
      <DesignTheme />
      <AppRouter />
      <Toaster
        theme={resolved}
        dir={direction}
        position="top-center"
        style={{ fontFamily: 'var(--mb-font-family)' }}
        toastOptions={{
          style: {
            background: 'var(--mb-surface)',
            color: 'var(--mb-text)',
            borderColor: 'var(--mb-border)',
            borderRadius: 'var(--mb-radius-md)',
            boxShadow: 'var(--mb-shadow-md)'
          }
        }}
      />
    </>
  )
}
