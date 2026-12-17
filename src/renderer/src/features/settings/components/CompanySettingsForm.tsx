// src/renderer/src/features/settings/components/CompanySettingsForm.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Building2,
  Save,
  SlidersHorizontal
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  SettingsLocale,
  SettingsSnapshot
} from '../../../../../shared/contracts/settings'

import { useSettings } from '../SettingsProvider'

interface CompanySettingsFormProps {
  snapshot: SettingsSnapshot
  canManageOrganization: boolean
  canManageSettings: boolean
}

const inputClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus:border-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

const languageOptions: readonly {
  value: SettingsLocale
  label: string
}[] = [
  { value: 'fa-AF', label: 'دری' },
  { value: 'ps-AF', label: 'پښتو' },
  { value: 'en-US', label: 'English' }
]

export default function CompanySettingsForm({
  snapshot,
  canManageOrganization,
  canManageSettings
}: CompanySettingsFormProps): React.JSX.Element {
  const { t } = useTranslation('settings')
  const {
    saving,
    updateOrganization,
    updateConfiguration
  } = useSettings()

  const [tenantName, setTenantName] =
    useState(snapshot.tenant.name)

  const [entityName, setEntityName] =
    useState(snapshot.legalEntity?.name ?? '')

  const [legalName, setLegalName] =
    useState(snapshot.legalEntity?.legalName ?? '')

  const [currency, setCurrency] =
    useState(snapshot.configuration.defaultCurrencyCode)

  const [locale, setLocale] =
    useState<SettingsLocale>(
      snapshot.configuration.defaultLocale
    )

  const [timeZone, setTimeZone] =
    useState(snapshot.configuration.defaultTimeZone)

  const [entityCurrency, setEntityCurrency] =
    useState(
      snapshot.legalEntityConfiguration
        ?.defaultCurrencyCode ?? ''
    )

  const [entityLocale, setEntityLocale] =
    useState<SettingsLocale>(
      snapshot.legalEntityConfiguration
        ?.defaultLocale ?? 'fa-AF'
    )

  const [entityTimeZone, setEntityTimeZone] =
    useState(
      snapshot.legalEntityConfiguration
        ?.defaultTimeZone ?? 'Asia/Kabul'
    )

  const [organizationMessage, setOrganizationMessage] =
    useState<'saved' | 'error' | null>(null)

  const [configurationMessage, setConfigurationMessage] =
    useState<'saved' | 'error' | null>(null)

  useEffect(() => {
    setTenantName(snapshot.tenant.name)
    setEntityName(snapshot.legalEntity?.name ?? '')
    setLegalName(snapshot.legalEntity?.legalName ?? '')
  }, [
    snapshot.tenant.version,
    snapshot.legalEntity?.version
  ])

  useEffect(() => {
    setCurrency(
      snapshot.configuration.defaultCurrencyCode
    )
    setLocale(
      snapshot.configuration.defaultLocale
    )
    setTimeZone(
      snapshot.configuration.defaultTimeZone
    )
    setEntityCurrency(
      snapshot.legalEntityConfiguration
        ?.defaultCurrencyCode ?? ''
    )
    setEntityLocale(
      snapshot.legalEntityConfiguration
        ?.defaultLocale ?? 'fa-AF'
    )
    setEntityTimeZone(
      snapshot.legalEntityConfiguration
        ?.defaultTimeZone ?? 'Asia/Kabul'
    )
  }, [
    snapshot.configuration.version,
    snapshot.legalEntityConfiguration?.version
  ])

  const saveOrganization = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    setOrganizationMessage(null)

    if (
      !canManageOrganization ||
      tenantName.trim().length < 2 ||
      (
        snapshot.legalEntity !== null &&
        entityName.trim().length < 2
      ) ||
      (
        legalName.trim().length > 0 &&
        legalName.trim().length < 2
      )
    ) {
      setOrganizationMessage('error')
      return
    }

    try {
      await updateOrganization({
        tenant: {
          version: snapshot.tenant.version,
          name: tenantName.trim()
        },
        legalEntity: snapshot.legalEntity
          ? {
              id: snapshot.legalEntity.id,
              version: snapshot.legalEntity.version,
              name: entityName.trim(),
              legalName:
                legalName.trim() || null
            }
          : null
      })

      setOrganizationMessage('saved')
    } catch {
      setOrganizationMessage('error')
    }
  }

  const saveConfiguration = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    setConfigurationMessage(null)

    if (!canManageSettings) {
      setConfigurationMessage('error')
      return
    }

    try {
      await updateConfiguration({
        tenant: {
          version: snapshot.configuration.version,
          defaultCurrencyCode: currency,
          defaultLocale: locale,
          defaultTimeZone: timeZone.trim()
        },
        legalEntity: snapshot.legalEntityConfiguration
          ? {
              version:
                snapshot.legalEntityConfiguration.version,
              defaultCurrencyCode: entityCurrency,
              defaultLocale: entityLocale,
              defaultTimeZone: entityTimeZone.trim()
            }
          : null
      })

      setConfigurationMessage('saved')
    } catch {
      setConfigurationMessage('error')
    }
  }

  const currencyOptions = [
    ...new Set([
      ...snapshot.activeCurrencies,
      snapshot.configuration.defaultCurrencyCode,
      ...(
        snapshot.legalEntityConfiguration
          ? [
              snapshot.legalEntityConfiguration
                .defaultCurrencyCode
            ]
          : []
      )
    ])
  ]

  return (
    <div className="space-y-4">
      <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3 border-b border-line pb-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
            <Building2
              size={21}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2 className="text-base font-bold text-content">
              {t('organization')}
            </h2>

            <p className="mt-1 text-xs leading-6 text-content-secondary">
              {t('organizationDescription')}
            </p>
          </div>
        </div>

        <form
          onSubmit={(event) => void saveOrganization(event)}
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>
                {t('tenantCode')}
              </label>

              <input
                value={snapshot.tenant.code}
                readOnly
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>
                {t('tenantName')}
              </label>

              <input
                required
                minLength={2}
                maxLength={120}
                value={tenantName}
                disabled={!canManageOrganization || saving}
                onChange={(event) =>
                  setTenantName(event.target.value)
                }
                className={inputClass}
              />
            </div>

            {snapshot.legalEntity && (
              <>
                <div>
                  <label className={labelClass}>
                    {t('entityCode')}
                  </label>

                  <input
                    value={snapshot.legalEntity.code}
                    readOnly
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {t('entityName')}
                  </label>

                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={entityName}
                    disabled={!canManageOrganization || saving}
                    onChange={(event) =>
                      setEntityName(event.target.value)
                    }
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={labelClass}>
                    {t('legalName')}
                  </label>

                  <input
                    maxLength={200}
                    value={legalName}
                    disabled={!canManageOrganization || saving}
                    onChange={(event) =>
                      setLegalName(event.target.value)
                    }
                    className={inputClass}
                  />
                </div>
              </>
            )}
          </div>

          {!snapshot.legalEntity && (
            <p className="text-xs text-content-secondary">
              {t('noEntity')}
            </p>
          )}

          {organizationMessage && (
            <p
              role="status"
              className={`text-sm ${
                organizationMessage === 'saved'
                  ? 'text-content'
                  : 'text-danger'
              }`}
            >
              {t(
                organizationMessage === 'saved'
                  ? 'saved'
                  : 'saveError'
              )}
            </p>
          )}

          {canManageOrganization ? (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
            >
              <Save size={16} aria-hidden="true" />
              {t(saving ? 'saving' : 'save')}
            </button>
          ) : (
            <p className="text-xs text-content-muted">
              {t('noPermission')}
            </p>
          )}
        </form>
      </section>

      <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3 border-b border-line pb-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
            <SlidersHorizontal
              size={21}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2 className="text-base font-bold text-content">
              {t('configuration')}
            </h2>

            <p className="mt-1 text-xs leading-6 text-content-secondary">
              {t('configurationDescription')}
            </p>
          </div>
        </div>

        <form
          onSubmit={(event) => void saveConfiguration(event)}
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass}>
                {t('defaultCurrency')}
              </label>

              <select
                value={currency}
                disabled={!canManageSettings || saving}
                onChange={(event) =>
                  setCurrency(event.target.value)
                }
                className={inputClass}
              >
                {currencyOptions.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>
                {t('defaultLanguage')}
              </label>

              <select
                value={locale}
                disabled={!canManageSettings || saving}
                onChange={(event) =>
                  setLocale(
                    event.target.value as SettingsLocale
                  )
                }
                className={inputClass}
              >
                {languageOptions.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>
                {t('timeZone')}
              </label>

              <input
                required
                maxLength={64}
                value={timeZone}
                list="settings-timezones"
                disabled={!canManageSettings || saving}
                onChange={(event) =>
                  setTimeZone(event.target.value)
                }
                className={inputClass}
              />
            </div>
          </div>

          {snapshot.legalEntityConfiguration && (
            <div className="border-t border-line pt-3">
              <h3 className="mb-3 text-sm font-bold text-content">
                {snapshot.legalEntity?.name}
              </h3>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>
                    {t('defaultCurrency')}
                  </label>

                  <select
                    value={entityCurrency}
                    disabled={!canManageSettings || saving}
                    onChange={(event) =>
                      setEntityCurrency(event.target.value)
                    }
                    className={inputClass}
                  >
                    {currencyOptions.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {t('defaultLanguage')}
                  </label>

                  <select
                    value={entityLocale}
                    disabled={!canManageSettings || saving}
                    onChange={(event) =>
                      setEntityLocale(
                        event.target.value as SettingsLocale
                      )
                    }
                    className={inputClass}
                  >
                    {languageOptions.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {t('timeZone')}
                  </label>

                  <input
                    required
                    maxLength={64}
                    list="settings-timezones"
                    value={entityTimeZone}
                    disabled={!canManageSettings || saving}
                    onChange={(event) =>
                      setEntityTimeZone(event.target.value)
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <p className="mt-3 text-xs text-content-muted">
                {t('functionalCurrency')}: {' '}
                {snapshot.legalEntityConfiguration
                  .functionalCurrencyCode}
              </p>
            </div>
          )}

          <datalist id="settings-timezones">
            <option value="Asia/Kabul" />
            <option value="Asia/Dubai" />
            <option value="Asia/Karachi" />
            <option value="UTC" />
          </datalist>

          <p className="text-xs leading-6 text-content-secondary">
            {t('currencyInfo')}
          </p>

          {configurationMessage && (
            <p
              role="status"
              className={`text-sm ${
                configurationMessage === 'saved'
                  ? 'text-content'
                  : 'text-danger'
              }`}
            >
              {t(
                configurationMessage === 'saved'
                  ? 'saved'
                  : 'saveError'
              )}
            </p>
          )}

          {canManageSettings ? (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
            >
              <Save size={16} aria-hidden="true" />
              {t(saving ? 'saving' : 'save')}
            </button>
          ) : (
            <p className="text-xs text-content-muted">
              {t('noPermission')}
            </p>
          )}
        </form>
      </section>
    </div>
  )
}