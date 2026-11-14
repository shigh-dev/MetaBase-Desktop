// src/renderer/src/theme/theme-provider.tsx

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'
import type { ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

interface ThemeState {
  mode: ThemeMode
  resolved: ResolvedTheme
}

interface ThemeContextValue extends ThemeState {
  setMode: (mode: ThemeMode) => Promise<void>
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function initialTheme(): ThemeState {
  return {
    mode: 'system',
    resolved: window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  }
}

export function ThemeProvider({
  children
}: {
  children: ReactNode
}): React.JSX.Element {
  const [theme, setTheme] = useState<ThemeState>(initialTheme)

  useEffect(() => {
    let active = true

    const unsubscribe = window.api.theme.subscribe((state) => {
      if (active) {
        setTheme(state)
      }
    })

    void window.api.theme.get()
      .then((state) => {
        if (active) {
          setTheme(state)
        }
      })
      .catch((error: unknown) => {
        console.error('[MetaBase] Theme initialization failed:', error)
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme.resolved
  }, [theme.resolved])

  const setMode = useCallback(
    async (mode: ThemeMode): Promise<void> => {
      const state = await window.api.theme.set(mode)
      setTheme(state)
    },
    []
  )

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...theme,
      setMode
    }),
    [theme, setMode]
  )

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)

  if (!context) {
    throw new Error('useTheme must be used inside ThemeProvider')
  }

  return context
}