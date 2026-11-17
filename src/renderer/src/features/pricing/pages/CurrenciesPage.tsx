// src/renderer/src/features/pricing/pages/CurrenciesPage.tsx
// Read-only global currency reference for authorized tenant users.
// Currency settings and exchange-rate management are separate workflows.

import { useEffect, useState } from 'react'
import { Banknote, RefreshCw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useCurrencies } from '../hooks/usePricing'
import { PRICING_UI_PERMISSIONS } from '../navigation'
import { ensurePricingTranslations } from '../routes'

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

interface CurrenciesContentProps {
  identityKey: string
}

function CurrenciesContent({ identityKey }: CurrenciesContentProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const [search, setSearch] = useState('')
  const currencies = useCurrencies(identityKey)

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const value = search.trim()
      currencies.setQuery((current) => current.search === value
        ? current
        : { ...current, search: value, page: 1 }
      )
    }, 300)
    return () => window.clearTimeout(timeout)
  }, [search, currencies.setQuery])

  const totalPages = Math.max(
    1,
    Math.ceil(currencies.total / currencies.query.pageSize)
  )
  const from = currencies.total === 0
    ? 0
    : (currencies.query.page - 1) * currencies.query.pageSize + 1
  const to = Math.min(
    currencies.total,
    currencies.query.page * currencies.query.pageSize
  )

  const name = (native: string | null, english: string): string =>
    !i18n.language.startsWith('en') && native ? native : english

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Banknote size={24} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-content">{t('sections.currencies')}</h1>
            <p className="mt-2 text-sm leading-7 text-content-secondary">{t('subtitle')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={currencies.refresh}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm text-content hover:bg-surface-secondary"
        >
          <RefreshCw size={16} aria-hidden="true" />
          {t('actions.refresh')}
        </button>
      </header>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('actions.search')}</span>
            <div className="relative">
              <Search size={17} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted" />
              <input
                type="search"
                maxLength={120}
                className={`${inputClass} ps-10`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={`${t('fields.currencyCode')} / ${t('fields.currencyName')}`}
              />
            </div>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
            <select
              className={inputClass}
              value={currencies.query.status ?? 'ALL'}
              onChange={(event) => currencies.setQuery((current) => ({
                ...current,
                page: 1,
                status: event.target.value as 'ACTIVE' | 'INACTIVE' | 'HISTORICAL' | 'ALL'
              }))}
            >
              {(['ALL', 'ACTIVE', 'INACTIVE', 'HISTORICAL'] as const).map((status) => (
                <option value={status} key={status}>{t(`statuses.${status}`)}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => {
              setSearch('')
              currencies.setQuery((current) => ({ ...current, page: 1, search: '', status: 'ALL' }))
            }}
            className="min-h-10 rounded-xl border border-line px-4 text-xs font-semibold text-content hover:bg-surface-secondary"
          >
            {t('actions.clear')}
          </button>
        </div>
      </section>

      <section
        aria-label={t('sections.currencies')}
        aria-busy={currencies.loading}
        className="overflow-hidden rounded-2xl border border-line bg-surface"
      >
        {currencies.error ? (
          <div className="space-y-3 px-5 py-12 text-center">
            <p role="alert" className="text-sm text-danger">{t(currencies.error)}</p>
            <button type="button" onClick={currencies.refresh} className="rounded-xl border border-line px-4 py-2 text-sm">{t('actions.retry')}</button>
          </div>
        ) : currencies.loading ? (
          <p role="status" className="px-5 py-12 text-center text-sm text-content-secondary">{t('table.loading')}</p>
        ) : currencies.items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-content-secondary">{t('table.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <caption className="sr-only">{t('sections.currencies')}</caption>
              <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
                <tr>
                  <th scope="col" className="px-4 py-3 text-start">{t('fields.currencyCode')}</th>
                  <th scope="col" className="px-4 py-3 text-start">{t('fields.currencyName')}</th>
                  <th scope="col" className="px-4 py-3 text-start">{t('fields.currencySymbol')}</th>
                  <th scope="col" className="px-4 py-3 text-center">{t('fields.minorUnits')}</th>
                  <th scope="col" className="px-4 py-3 text-start">{t('fields.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {currencies.items.map((currency) => (
                  <tr key={currency.code} className="hover:bg-surface-secondary/60">
                    <td className="px-4 py-4"><code dir="ltr" className="font-semibold">{currency.code}</code></td>
                    <td className="px-4 py-4">
                      <p className="font-semibold text-content">{name(currency.nativeName, currency.name)}</p>
                      {currency.nativeName && currency.nativeName !== name(currency.nativeName, currency.name) && (
                        <p className="mt-1 text-xs text-content-secondary">{currency.nativeName}</p>
                      )}
                      {currency.isIso4217 && <span className="mt-1 block text-xs text-content-muted">ISO 4217</span>}
                    </td>
                    <td className="px-4 py-4 text-content-secondary">{currency.symbol ?? currency.narrowSymbol ?? '—'}</td>
                    <td className="px-4 py-4 text-center tabular-nums text-content-secondary">{currency.minorUnits}</td>
                    <td className="px-4 py-4">
                      <span className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${currency.status === 'ACTIVE'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-line bg-surface-secondary text-content-secondary'}`}
                      >
                        {t(`statuses.${currency.status}`)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-4">
          <p className="text-xs text-content-secondary">
            {t('table.showing', { from, to, total: currencies.total })}
          </p>
          <nav aria-label={t('table.pageOf', { page: currencies.query.page, pages: totalPages })} className="flex items-center gap-2">
            <button
              type="button"
              disabled={currencies.loading || currencies.query.page <= 1}
              onClick={() => currencies.setQuery((current) => ({ ...current, page: current.page - 1 }))}
              aria-label={t('table.previous')}
              className="min-h-10 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
            >
              {t('table.previous')}
            </button>
            <span className="min-w-20 text-center text-xs tabular-nums text-content-secondary">
              {t('table.pageOf', { page: currencies.query.page, pages: totalPages })}
            </span>
            <button
              type="button"
              disabled={currencies.loading || currencies.query.page >= totalPages}
              onClick={() => currencies.setQuery((current) => ({ ...current, page: current.page + 1 }))}
              aria-label={t('table.next')}
              className="min-h-10 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
            >
              {t('table.next')}
            </button>
          </nav>
        </footer>
      </section>

      <p className="text-xs leading-6 text-content-secondary">
        {t('fields.currency')} · {t('messages.amountsAreExact')}
      </p>
    </div>
  )
}

export default function CurrenciesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    ensurePricingTranslations()
    setReady(true)
  }, [])

  if (!ready) return null

  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth }) => (
        <CurrenciesContent
          key={`${auth.identity.tenantId}:${auth.identity.userId}`}
          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}`}
        />
      )}
    </WorkspaceLayout>
  )
}
