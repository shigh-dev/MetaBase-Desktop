// src/renderer/src/features/workspace/components/WorkspacePreferences.tsx

import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Check, ChevronDown, Languages, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/theme-provider'
import { useSettings } from '../../settings/SettingsProvider'

interface WorkspacePreferencesProps {
  onError: () => void
}

const languages = [
  { value: 'fa', label: 'دری', direction: 'rtl' },
  { value: 'ps', label: 'پښتو', direction: 'rtl' },
  { value: 'en', label: 'English', direction: 'ltr' }
] as const

type Language = (typeof languages)[number]['value']

const buttonClass = 'inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-secondary text-content-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none'

export default function WorkspacePreferences({onError}: WorkspacePreferencesProps): React.JSX.Element {
  const { state, saving, updatePreferences } = useSettings()
  return <WorkspacePreferenceControls onError={onError} ready={state === 'ready'} saving={saving} updatePreferences={updatePreferences}/>
}

export function WorkspacePreferenceControls({onError, ready, saving, updatePreferences}: WorkspacePreferencesProps & {
  ready: boolean
  saving: boolean
  updatePreferences: (changes: {language?: Language; theme?: 'light' | 'dark'}) => Promise<void>
}): React.JSX.Element {
  const { t, i18n } = useTranslation('auth')
  const { resolved } = useTheme()
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)

  const language: Language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'
  const activeLanguage = languages.find(item => item.value === language) ?? languages[0]
  const disabled = saving || !ready
  const expanded = open && !disabled
  const nextTheme = resolved === 'dark' ? 'light' : 'dark'
  const AppearanceIcon = resolved === 'dark' ? Moon : Sun
  const languageLabel = t('workspace.language', { defaultValue: 'Language' })
  const appearanceLabel = t('workspace.appearance', { defaultValue: 'Appearance' })
  const nextThemeLabel = nextTheme === 'light'
    ? t('workspace.light', { defaultValue: 'Light' })
    : t('workspace.dark', { defaultValue: 'Dark' })
  const themeLabel = `${appearanceLabel}: ${nextThemeLabel}`

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!expanded) return

    const selected = optionsRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
    selected?.focus()

    const handlePointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && !wrapperRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [expanded])

  const closeMenu = (): void => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const chooseLanguage = (next: Language): void => {
    closeMenu()
    if (disabled || next === language) return
    void updatePreferences({ language: next }).catch(onError)
  }

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeMenu()
      return
    }

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(optionsRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])
    if (!items.length) return
    event.preventDefault()
    const current = items.findIndex(item => item === document.activeElement)
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
          : (current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length)
    items[next]?.focus()
  }

  return (
    <div className="flex min-w-0 max-w-full items-center gap-2" aria-busy={saving}>
      <div
        ref={wrapperRef}
        className="relative"
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
        }}
      >
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-label={`${languageLabel}: ${activeLanguage.label}`}
          aria-haspopup="menu"
          aria-expanded={expanded}
          aria-controls={expanded ? menuId : undefined}
          onClick={() => setOpen(value => !value)}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              if (!disabled) setOpen(true)
            } else if (event.key === 'Escape' && expanded) {
              event.preventDefault()
              closeMenu()
            }
          }}
          className={`${buttonClass} gap-2 px-2.5`}
        >
          <Languages size={17} strokeWidth={1.8} aria-hidden="true" className="text-content-muted" />
          <span dir={activeLanguage.direction} className="text-xs font-semibold text-content">{activeLanguage.label}</span>
          <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" className={`text-content-muted transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} />
        </button>

        {expanded && (
          <div
            id={menuId}
            ref={optionsRef}
            role="menu"
            aria-label={languageLabel}
            onKeyDown={handleMenuKeyDown}
            className="absolute end-0 top-full z-50 mt-2 w-44 rounded-app-md border border-line bg-surface p-1.5 shadow-lg dark:shadow-black/30"
          >
            {languages.map(item => (
              <button
                key={item.value}
                type="button"
                role="menuitemradio"
                aria-checked={item.value === language}
                tabIndex={-1}
                onClick={() => chooseLanguage(item.value)}
                className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none ${item.value === language ? 'bg-surface-secondary font-semibold text-content' : 'font-medium text-content-secondary'}`}
              >
                <span dir={item.direction}>{item.label}</span>
                {item.value === language && <Check size={16} strokeWidth={2} aria-hidden="true" className="shrink-0 text-content" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        title={themeLabel}
        aria-label={themeLabel}
        disabled={disabled}
        onClick={() => {
          if (!disabled) void updatePreferences({ theme: nextTheme }).catch(onError)
        }}
        className={`${buttonClass} size-10`}
      >
        <AppearanceIcon size={19} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  )
}
