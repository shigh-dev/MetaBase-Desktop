// src/renderer/src/features/pricing/pages/CurrenciesPage.tsx

import { useEffect, useState } from 'react'

import { Banknote, ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { CurrencyStatus } from '../../../../../shared/contracts/pricing'

import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import {
  currencyDisplayName,
  currencyLanguage
} from '../../../../../shared/contracts/currency-reference'

import { formatExactMoney } from '../../../../../shared/contracts/money-input'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'

import { useCurrencies } from '../hooks/usePricing'
import { PRICING_UI_PERMISSIONS } from '../navigation'
import { ensurePricingTranslations } from '../routes'

ensurePricingTranslations()

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

interface Props {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

function CurrenciesContent({ identityKey, workspace }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const settings = useSettings()

  const language = currencyLanguage(i18n.language)

  const labels = {
    fa: {
      description: 'ارزهای مرجع مورد استفاده در قیمت‌گذاری و معاملات.',
      companyDefault: 'ارز پیش‌فرض شرکت',
      tenantDefault: 'ارز پیش‌فرض کسب‌وکار',
      search: 'جستجوی کد یا نام ارز، مثلاً کلدار...',
      unavailable: 'تنظیمات ارز در دسترس نیست.',
      inactive: 'ارز پیش‌فرض در فهرست ارزهای فعال نیست.',
      readOnly: 'ارزها اطلاعات مرجع سیستم هستند. تنظیم ارز پیش‌فرض از بخش تنظیمات انجام می‌شود.',
      amountExample: 'نمونه نمایش مبلغ',
      precisionWarning: 'این ارز در بعضی مسیرهای فعلی خرید و فروش پشتیبانی کامل ندارد.',
      precision: 'دقت مبلغ'
    },

    ps: {
      description: 'د بیو او معاملو لپاره مرجع اسعار.',
      companyDefault: 'د شرکت اصلي اسعار',
      tenantDefault: 'د سوداګرۍ اصلي اسعار',
      search: 'د اسعارو کوډ یا نوم ولټوئ، لکه کلدارې...',
      unavailable: 'د اسعارو تنظیمات نشته.',
      inactive: 'اصلي اسعار په فعال لېست کې نشته.',
      readOnly: 'اسعار د سیسټم مرجع معلومات دي. اصلي اسعار په تنظیماتو کې ټاکل کېږي.',
      amountExample: 'د مبلغ د ښودلو بېلګه',
      precisionWarning: 'دا اسعار د پېر او پلور په ځینو اوسنیو برخو کې بشپړ ملاتړ نه لري.',
      precision: 'د مبلغ دقت'
    },

    en: {
      description: 'Reference currencies used in pricing and transactions.',
      companyDefault: 'Company default currency',
      tenantDefault: 'Business default currency',
      search: 'Search currency code or name...',
      unavailable: 'Currency settings are unavailable.',
      inactive: 'The default currency is not in the active currency list.',
      readOnly:
        'Currencies are system reference records. Default currencies are configured in Settings.',
      amountExample: 'Amount format example',
      precisionWarning:
        'This currency is not fully supported by some current purchasing and sales workflows.',
      precision: 'Amount precision'
    }
  }[language]

  const snapshot =
    settings.snapshot?.tenant.id === workspace.tenant.id &&
    settings.snapshot.userId === workspace.user.id
      ? settings.snapshot
      : null

  const branch = workspace.branches.find((row) => row.id === workspace.activeBranchId)

  const entityId = branch?.legalEntityId ?? workspace.device.legalEntityId ?? null

  const companyConfiguration =
    snapshot && entityId !== null && snapshot.legalEntity?.id === entityId
      ? snapshot.legalEntityConfiguration
      : null

  const defaultCode =
    entityId !== null
      ? (companyConfiguration?.defaultCurrencyCode ?? null)
      : (snapshot?.configuration.defaultCurrencyCode ?? null)

  const defaultActive =
    defaultCode !== null && (snapshot?.activeCurrencies ?? []).includes(defaultCode)

  const configuredSize = snapshot?.preferences.defaultPageSize ?? 25

  const pageSize = Number.isSafeInteger(configuredSize)
    ? Math.max(1, Math.min(100, configuredSize))
    : 25

  const [search, setSearch] = useState('')

  const currencies = useCurrencies(identityKey, {
    page: 1,
    pageSize,
    search: '',
    status: 'ALL'
  })

  useEffect(() => {
    currencies.setQuery((previous) =>
      previous.pageSize === pageSize ? previous : { ...previous, pageSize, page: 1 }
    )
  }, [pageSize, currencies.setQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const value = search.trim()

      currencies.setQuery((previous) =>
        previous.search === value
          ? previous
          : {
              ...previous,
              search: value,
              page: 1
            }
      )
    }, 250)

    return () => window.clearTimeout(timer)
  }, [search, currencies.setQuery])

  const defaultRow = currencies.items.find((row) => row.code === defaultCode)

  const defaultName =
    defaultCode === null
      ? '—'
      : currencyDisplayName(
          defaultRow ?? {
            code: defaultCode,
            name: defaultCode,
            nativeName: null
          },
          language
        )

  const filtered = Boolean(search.trim()) || (currencies.query.status ?? 'ALL') !== 'ALL'

  const pages = Math.max(1, Math.ceil(currencies.total / currencies.query.pageSize))

  const from =
    currencies.total === 0
      ? 0
      : Math.min(currencies.total, (currencies.query.page - 1) * currencies.query.pageSize + 1)

  const to = Math.min(currencies.total, currencies.query.page * currencies.query.pageSize)

  const blocked =
    currencies.loading ||
    currencies.refreshing ||
    Boolean(currencies.error) ||
    (currencies.query.search ?? '') !== search.trim()

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function clearFilters(): void {
    setSearch('')

    currencies.setQuery({
      page: 1,
      pageSize: currencies.query.pageSize,
      search: '',
      status: 'ALL'
    })
  }

  function refresh(): void {
    currencies.refresh()
    void settings.reload()
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Banknote size={24} aria-hidden="true" />
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-content">
              {t('sections.currencies')}
            </h1>

            <p className="mt-1 text-sm leading-6 text-content-secondary">{labels.description}</p>
          </div>
        </div>

        <button
          type="button"
          disabled={currencies.loading || currencies.refreshing}
          onClick={refresh}
          className={buttonClass}
        >
          <RefreshCw
            size={16}
            className={currencies.refreshing ? 'animate-spin' : ''}
            aria-hidden="true"
          />

          {t('actions.refresh')}
        </button>
      </header>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <p className="text-xs font-semibold text-content-secondary">
          {entityId !== null ? labels.companyDefault : labels.tenantDefault}
        </p>

        {defaultCode !== null ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <bdi className="text-2xl font-bold tracking-tight text-content">{defaultCode}</bdi>

              <span className="text-sm font-medium text-content-secondary">{defaultName}</span>

              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  defaultActive
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-surface-secondary text-content-secondary'
                }`}
              >
                {t('fields.isDefault')}
              </span>
            </div>

            {!defaultActive && (
              <p role="alert" className="mt-3 text-xs text-danger">
                {labels.inactive}
              </p>
            )}
          </>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-content-secondary">{labels.unavailable}</p>

            <button
              type="button"
              disabled={settings.state === 'loading'}
              onClick={() => void settings.reload()}
              className={buttonClass}
            >
              {t('actions.retry')}
            </button>
          </div>
        )}

        <p className="mt-3 text-xs leading-6 text-content-secondary">{labels.readOnly}</p>
      </section>

      <section className="space-y-3 rounded-xl border border-line bg-surface p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              size={17}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
              aria-hidden="true"
            />

            <input
              type="search"
              maxLength={120}
              value={search}
              aria-label={t('actions.search')}
              placeholder={labels.search}
              className={`${inputClass} ps-10`}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {filtered && (
            <button type="button" onClick={clearFilters} className={buttonClass}>
              <X size={15} aria-hidden="true" />
              {t('actions.clear')}
            </button>
          )}
        </div>

        <div role="group" aria-label={t('fields.status')} className="flex flex-wrap gap-2">
          {(['ALL', 'ACTIVE', 'INACTIVE', 'HISTORICAL'] as const).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={(currencies.query.status ?? 'ALL') === status}
              onClick={() =>
                currencies.setQuery((previous) => ({
                  ...previous,
                  page: 1,
                  status: status as CurrencyStatus | 'ALL'
                }))
              }
              className={`min-h-10 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                (currencies.query.status ?? 'ALL') === status
                  ? 'bg-brand-soft text-brand'
                  : 'text-content-secondary hover:bg-surface-secondary'
              }`}
            >
              {t(`statuses.${status}`)}
            </button>
          ))}
        </div>
      </section>

      <section
        aria-label={t('sections.currencies')}
        aria-busy={currencies.loading || currencies.refreshing}
        className="overflow-hidden rounded-2xl border border-line bg-surface"
      >
        <header className="flex min-h-14 items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-content">{t('sections.currencies')}</h2>

          <span className="text-xs tabular-nums text-content-secondary">
            {currencies.total.toLocaleString(i18n.language)}
          </span>
        </header>

        {currencies.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"
          >
            <p className="text-sm text-danger">{t(currencies.error)}</p>

            <button
              type="button"
              disabled={currencies.refreshing}
              onClick={currencies.refresh}
              className={buttonClass}
            >
              {t('actions.retry')}
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption className="sr-only">{t('sections.currencies')}</caption>

            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                {[
                  t('fields.currencyCode'),
                  t('fields.currencyName'),
                  labels.amountExample,
                  t('fields.status')
                ].map((heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 text-start font-semibold"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {currencies.items.map((row) => {
                const name = currencyDisplayName(row, language)

                const example = formatExactMoney(
                  (100n * 10n ** BigInt(row.minorUnits)).toString(),
                  row.minorUnits,
                  row.minorUnits
                )

                return (
                  <tr key={row.code} className="align-top hover:bg-surface-secondary/50">
                    <td className="px-4 py-4">
                      <bdi className="rounded-lg bg-surface-secondary px-3 py-2 font-bold text-content">
                        {row.code}
                      </bdi>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-semibold text-content">{name}</p>

                      {row.name !== name && (
                        <p className="mt-1 text-xs text-content-secondary">{row.name}</p>
                      )}

                      {row.code === defaultCode && (
                        <p className="mt-2 text-xs font-semibold text-brand">
                          {t('fields.isDefault')}
                        </p>
                      )}

                      {row.minorUnits > 6 && (
                        <p className="mt-2 max-w-64 text-xs leading-5 text-content-secondary">
                          {labels.precisionWarning}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <bdi className="font-medium tabular-nums text-content">
                        {example ?? '—'} {row.code}
                      </bdi>

                      <p className="mt-1 text-xs text-content-secondary">
                        {labels.precision}: {row.minorUnits}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                          row.status === 'ACTIVE'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-surface-secondary text-content-secondary'
                        }`}
                      >
                        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />

                        {t(`statuses.${row.status}`)}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {currencies.loading && currencies.items.length === 0 && (
          <div
            role="status"
            className="flex min-h-40 items-center justify-center gap-3 text-sm text-content-secondary"
          >
            <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />
            {t('table.loading')}
          </div>
        )}

        {!currencies.loading && !currencies.error && currencies.items.length === 0 && (
          <p className="py-14 text-center text-sm text-content-secondary">{t('table.empty')}</p>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <span className="text-xs text-content-secondary">
            {t('table.showing', {
              from,
              to,
              total: currencies.total
            })}
          </span>

          <nav
            aria-label={t('table.pageOf', {
              page: currencies.query.page,
              pages
            })}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              disabled={blocked || currencies.query.page <= 1}
              onClick={() =>
                currencies.setQuery((previous) => ({
                  ...previous,
                  page: previous.page - 1
                }))
              }
              className={buttonClass}
              aria-label={t('table.previous')}
            >
              <Previous size={16} aria-hidden="true" />
            </button>

            <span className="min-w-16 text-center text-xs tabular-nums text-content-secondary">
              {currencies.query.page} / {pages}
            </span>

            <button
              type="button"
              disabled={blocked || currencies.query.page >= pages}
              onClick={() =>
                currencies.setQuery((previous) => ({
                  ...previous,
                  page: previous.page + 1
                }))
              }
              className={buttonClass}
              aria-label={t('table.next')}
            >
              <Next size={16} aria-hidden="true" />
            </button>
          </nav>
        </footer>
      </section>
    </div>
  )
}

export default function CurrenciesPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}:${workspace.device.id}`

        return (
          <CurrenciesContent key={identityKey} identityKey={identityKey} workspace={workspace} />
        )
      }}
    </WorkspaceLayout>
  )
}
