// src/renderer/src/features/workspace/components/WorkspacePreferences.tsx

import {
  Languages,
  Moon,
  Sun
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useTheme } from '../../../theme/theme-provider'
import {
  useSettings
} from '../../settings/SettingsProvider'

interface WorkspacePreferencesProps {
  onError: () => void
}

export default function WorkspacePreferences({
  onError
}: WorkspacePreferencesProps): React.JSX.Element {
  const { t, i18n } = useTranslation('auth')
  const { mode } = useTheme()

  const {
    state,
    saving,
    updatePreferences
  } = useSettings()

  const text = (
    key: string,
    fallback: string
  ): string =>
    t(`workspace.${key}`, {
      defaultValue: fallback
    })

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const disabled =
    saving || state !== 'ready'

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3">
        <Languages
          size={16}
          aria-hidden="true"
          className="text-content-secondary"
        />

        <select
          value={language}
          disabled={disabled}
          aria-label={text('language', 'Language')}
          onChange={(event) => {
            const next = event.target.value

            if (
              next === 'fa' ||
              next === 'ps' ||
              next === 'en'
            ) {
              void updatePreferences({
                language: next
              }).catch(onError)
            }
          }}
          className="min-w-0 bg-transparent text-xs text-content outline-none disabled:opacity-50"
        >
          <option value="fa">دری</option>
          <option value="ps">پښتو</option>
          <option value="en">English</option>
        </select>
      </label>

      <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3">
        {mode === 'dark' ? (
          <Moon
            size={16}
            aria-hidden="true"
            className="text-content-secondary"
          />
        ) : (
          <Sun
            size={16}
            aria-hidden="true"
            className="text-content-secondary"
          />
        )}

        <select
          value={mode}
          disabled={disabled}
          aria-label={text('appearance', 'Appearance')}
          onChange={(event) => {
            const next = event.target.value

            if (
              next === 'light' ||
              next === 'dark' ||
              next === 'system'
            ) {
              void updatePreferences({
                theme: next
              }).catch(onError)
            }
          }}
          className="min-w-0 bg-transparent text-xs text-content outline-none disabled:opacity-50"
        >
          <option value="system">
            {text('system', 'System')}
          </option>

          <option value="light">
            {text('light', 'Light')}
          </option>

          <option value="dark">
            {text('dark', 'Dark')}
          </option>
        </select>
      </label>
    </div>
  )
}