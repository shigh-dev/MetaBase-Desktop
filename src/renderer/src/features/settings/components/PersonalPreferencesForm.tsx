// src/renderer/src/features/settings/components/PersonalPreferencesForm.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Save, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  SettingsLanguage,
  SettingsPreferences,
  SettingsTheme
} from '../../../../../shared/contracts/settings'

import { useSettings } from '../SettingsProvider'

interface PersonalPreferencesFormProps {
  preferences: SettingsPreferences
}

const selectClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus:border-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60'

export default function PersonalPreferencesForm({
  preferences
}: PersonalPreferencesFormProps): React.JSX.Element {
  const { t } = useTranslation('settings')

  const {
    saving,
    updatePreferences
  } = useSettings()

  const [language, setLanguage] =
    useState<SettingsLanguage>(
      preferences.language
    )

  const [theme, setTheme] =
    useState<SettingsTheme>(
      preferences.theme
    )

  const [compact, setCompact] =
    useState(preferences.compactModeEnabled)

  const [pageSize, setPageSize] =
    useState(preferences.defaultPageSize)

  const [tips, setTips] =
    useState(preferences.showHelpfulTips)

  const [confirmActions, setConfirmActions] =
    useState(preferences.confirmDestructiveActions)

  const [message, setMessage] =
    useState<'saved' | 'error' | null>(null)

  useEffect(() => {
    setLanguage(preferences.language)
    setTheme(preferences.theme)
    setCompact(preferences.compactModeEnabled)
    setPageSize(preferences.defaultPageSize)
    setTips(preferences.showHelpfulTips)
    setConfirmActions(
      preferences.confirmDestructiveActions
    )
  }, [preferences.version])

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    setMessage(null)

    try {
      await updatePreferences({
        language,
        theme,
        compactModeEnabled: compact,
        defaultPageSize: pageSize,
        showHelpfulTips: tips,
        confirmDestructiveActions: confirmActions
      })

      setMessage('saved')
    } catch {
      setMessage('error')
    }
  }

  return (
    <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-3 border-b border-line pb-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
          <UserRound
            size={21}
            aria-hidden="true"
          />
        </div>

        <div>
          <h2 className="text-base font-bold text-content">
            {t('personal')}
          </h2>

          <p className="mt-1 text-xs leading-6 text-content-secondary">
            {t('personalDescription')}
          </p>
        </div>
      </div>

      <form
        onSubmit={(event) => void save(event)}
        className="space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('language')}
            </label>

            <select
              value={language}
              disabled={saving}
              onChange={(event) =>
                setLanguage(
                  event.target.value as SettingsLanguage
                )
              }
              className={selectClass}
            >
              <option value="fa">{t('dari')}</option>
              <option value="ps">{t('pashto')}</option>
              <option value="en">{t('english')}</option>
            </select>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('theme')}
            </label>

            <select
              value={theme}
              disabled={saving}
              onChange={(event) =>
                setTheme(
                  event.target.value as SettingsTheme
                )
              }
              className={selectClass}
            >
              <option value="system">{t('system')}</option>
              <option value="light">{t('light')}</option>
              <option value="dark">{t('dark')}</option>
            </select>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-content-secondary">
              {t('pageSize')}
            </label>

            <select
              value={pageSize}
              disabled={saving}
              onChange={(event) =>
                setPageSize(Number(event.target.value))
              }
              className={selectClass}
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[
            {
              id: 'compact',
              label: t('compact'),
              value: compact,
              onChange: setCompact
            },
            {
              id: 'tips',
              label: t('tips'),
              value: tips,
              onChange: setTips
            },
            {
              id: 'confirm',
              label: t('destructiveConfirmation'),
              value: confirmActions,
              onChange: setConfirmActions
            }
          ].map((item) => (
            <label
              key={item.id}
              className="flex min-h-10 cursor-pointer items-center gap-3 rounded-app-md border border-line px-3 py-2"
            >
              <input
                type="checkbox"
                checked={item.value}
                disabled={saving}
                onChange={(event) =>
                  item.onChange(event.target.checked)
                }
                className="size-4 accent-brand"
              />

              <span className="text-sm text-content-secondary">
                {item.label}
              </span>
            </label>
          ))}
        </div>

        {message && (
          <p
            role="status"
            className={`text-sm ${
              message === 'error'
                ? 'text-danger'
                : 'text-content'
            }`}
          >
            {t(
              message === 'saved'
                ? 'personalSaved'
                : 'saveError'
            )}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
        >
          <Save size={16} aria-hidden="true" />
          {t(saving ? 'saving' : 'save')}
        </button>
      </form>
    </section>
  )
}