// src/renderer/src/features/pricing/components/PriceHistory.tsx

import { useEffect, useState } from 'react'

import { ChevronLeft, ChevronRight, History, RefreshCw } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { PRICING_METHODS } from '../../../../../shared/contracts/pricing'

import { isPricingId, isPriceHistoryRecord } from '../../../../../shared/contracts/price-workbench'

import type { PriceHistoryRecord } from '../../../../../shared/contracts/price-workbench'

import { scaledToDecimal } from '../hooks/usePriceItems'

import { readPricingPage, usePricingRead } from '../hooks/usePricingRead'

export interface PriceHistoryProps {
  readonly identityKey: string
  readonly productId: string | null
  readonly priceListItemId?: string | null
  readonly pageSize?: number
  readonly canView: boolean
  readonly tenantId?: string
  readonly revision?: number
}

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

function HistoryContent({
  identityKey,
  productId,
  priceListItemId = null,
  pageSize = 20,
  tenantId = identityKey.split(':')[0],
  revision = 0
}: PriceHistoryProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const [page, setPage] = useState(1)

  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 20

  const key = JSON.stringify([identityKey, tenantId, productId, priceListItemId, page, size])

  const history = usePricingRead(key, async () =>
    readPricingPage(
      await window.api.rpc.invoke<unknown>(PRICING_METHODS.CHANGES_LIST, {
        productId,
        page,
        pageSize: size,

        ...(priceListItemId ? { priceListItemId } : {})
      }),
      page,
      size,
      (row): row is PriceHistoryRecord =>
        productId !== null && isPriceHistoryRecord(row, tenantId, productId, priceListItemId)
    )
  )

  const refresh = history.refresh

  useEffect(() => {
    if (revision !== 0) refresh()
  }, [revision, refresh])

  const rows = history.value?.items ?? []
  const total = history.value?.total ?? 0

  const pages = Math.max(1, Math.ceil(total / size))

  useEffect(() => {
    if (
      history.value &&
      !history.loading &&
      !history.refreshing &&
      !history.error &&
      page > pages
    ) {
      setPage(pages)
    }
  }, [history.value, history.loading, history.refreshing, history.error, page, pages])

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      branch: 'قیمت شعبه',
      eventDetails: 'جزئیات رویداد',
      effective: 'زمان اعتبار',
      currentNames: 'نام لیست و واحد براساس اطلاعات فعلی نمایش داده می‌شوند.'
    },
    ps: {
      branch: 'د څانګې بیه',
      eventDetails: 'د پېښې تفصیل',
      effective: 'د اعتبار وخت',
      currentNames: 'د لېست او واحد نومونه د اوسنیو معلوماتو پر بنسټ ښودل کېږي.'
    },
    en: {
      branch: 'Branch price',
      eventDetails: 'Event details',
      effective: 'Effective time',
      currentNames: 'List and unit names reflect their current reference records.'
    }
  }[language]

  const locale = language === 'en' ? 'en-US' : language === 'ps' ? 'ps-AF' : 'fa-AF'

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function date(value: string): string {
    const parsed = new Date(value)

    if (!Number.isFinite(parsed.getTime())) return '—'

    try {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(parsed)
    } catch {
      return parsed.toISOString()
    }
  }

  function amount(row: PriceHistoryRecord, value: string | null): string {
    return value === null
      ? '—'
      : `${scaledToDecimal(value, row.unitPriceScale)} ${row.currencyCode}`
  }

  function status(value: string | null): string {
    return value === null ? '—' : t(`statuses.${value}`, { defaultValue: value })
  }

  return (
    <section
      aria-busy={history.loading || history.refreshing}
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <History size={20} aria-hidden="true" />
          </div>

          <div>
            <h2 className="text-base font-semibold text-content">{t('sections.history')}</h2>

            <p className="mt-1 text-xs text-content-secondary">{total.toLocaleString(locale)}</p>
          </div>
        </div>

        <button
          type="button"
          disabled={history.loading || history.refreshing}
          onClick={refresh}
          className={buttonClass}
        >
          <RefreshCw
            size={15}
            className={history.refreshing ? 'animate-spin' : ''}
            aria-hidden="true"
          />

          {t('actions.refresh')}
        </button>
      </header>

      {history.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"
        >
          <p className="text-sm text-danger">{t(history.error)}</p>

          <button type="button" onClick={refresh} className={buttonClass}>
            {t('actions.retry')}
          </button>
        </div>
      )}

      {history.loading ? (
        <div
          role="status"
          className="flex min-h-32 items-center justify-center gap-3 text-sm text-content-secondary"
        >
          <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />
          {t('table.loading')}
        </div>
      ) : rows.length === 0 && !history.error ? (
        <p className="p-8 text-center text-sm text-content-secondary">{t('table.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">{t('sections.history')}</caption>

            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                {[
                  'fields.occurredAt',
                  'fields.source',
                  'fields.oldPrice',
                  'fields.newPrice',
                  'fields.reason'
                ].map((field) => (
                  <th key={field} scope="col" className="px-4 py-3 text-start font-semibold">
                    {t(field)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {rows.map((row) => {
                const changed =
                  row.oldUnitPriceScaled !== null &&
                  row.newUnitPriceScaled !== null &&
                  row.oldUnitPriceScaled !== row.newUnitPriceScaled

                const direction = changed
                  ? BigInt(row.newUnitPriceScaled!) > BigInt(row.oldUnitPriceScaled!)
                    ? 'up'
                    : 'down'
                  : null

                return (
                  <tr key={row.eventId} className="align-top hover:bg-surface-secondary/40">
                    <td className="px-4 py-4 text-xs text-content-secondary">
                      <p>{date(row.occurredAt)}</p>

                      <p className="mt-2 font-semibold text-content">
                        {t(`changeTypes.${row.changeType}`)}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-medium text-content">
                        {row.source === 'BRANCH_PRICE'
                          ? labels.branch
                          : (row.priceListName ?? t('fields.priceList'))}
                      </p>

                      {row.priceListCode && (
                        <bdi className="mt-1 block text-xs text-content-secondary">
                          {row.priceListCode}
                        </bdi>
                      )}

                      <p className="mt-1 text-xs text-content-secondary">
                        {[row.unitName, row.variantName].filter(Boolean).join(' · ')}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4">
                      <bdi
                        className={`text-xs tabular-nums text-content-secondary ${
                          changed ? 'line-through' : ''
                        }`}
                      >
                        {amount(row, row.oldUnitPriceScaled)}
                      </bdi>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4">
                      <bdi className="font-semibold tabular-nums text-content">
                        {amount(row, row.newUnitPriceScaled)}
                      </bdi>

                      {direction && (
                        <p className="mt-1 text-xs text-content-secondary">
                          <span aria-hidden="true">{direction === 'up' ? '↑ ' : '↓ '}</span>

                          <bdi>
                            {scaledToDecimal(
                              (
                                BigInt(row.newUnitPriceScaled!) - BigInt(row.oldUnitPriceScaled!)
                              ).toString(),
                              row.unitPriceScale
                            )}
                          </bdi>
                        </p>
                      )}
                    </td>

                    <td className="min-w-44 px-4 py-4 text-xs text-content-secondary">
                      <p>{t(`reasons.${row.reason}`)}</p>

                      {row.reasonDetail && (
                        <p className="mt-1 max-w-xs whitespace-pre-wrap break-words">
                          {row.reasonDetail}
                        </p>
                      )}

                      {(row.oldStatus || row.newStatus) && (
                        <p className="mt-2">
                          {status(row.oldStatus)}
                          {' → '}
                          {status(row.newStatus)}
                        </p>
                      )}

                      <details className="mt-2">
                        <summary className="cursor-pointer text-content">
                          {labels.eventDetails}
                        </summary>

                        <p className="mt-2">
                          {labels.effective}: {date(row.effectiveAt)}
                        </p>

                        <bdi className="mt-1 block max-w-48 break-all text-[10px]">
                          {row.eventId}
                        </bdi>
                      </details>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <span className="text-xs text-content-secondary">
          {t('table.showing', {
            from: total === 0 ? 0 : Math.min(total, (page - 1) * size + 1),
            to: Math.min(page * size, total),
            total
          })}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={history.loading || history.refreshing || Boolean(history.error) || page <= 1}
            onClick={() => setPage((value) => value - 1)}
            aria-label={t('table.previous')}
            className={buttonClass}
          >
            <Previous size={15} aria-hidden="true" />
          </button>

          <span className="text-xs tabular-nums text-content-secondary">
            {page} / {pages}
          </span>

          <button
            type="button"
            disabled={
              history.loading || history.refreshing || Boolean(history.error) || page >= pages
            }
            onClick={() => setPage((value) => value + 1)}
            aria-label={t('table.next')}
            className={buttonClass}
          >
            <Next size={15} aria-hidden="true" />
          </button>
        </div>
      </footer>

      <p className="border-t border-line px-4 py-3 text-xs leading-6 text-content-secondary">
        {labels.currentNames}
      </p>
    </section>
  )
}

export default function PriceHistory(props: PriceHistoryProps): React.JSX.Element {
  const { t } = useTranslation('pricing')

  if (
    !props.canView ||
    !isPricingId(props.productId) ||
    (props.priceListItemId != null && !isPricingId(props.priceListItemId))
  ) {
    return (
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <h2 className="flex items-center gap-2 font-semibold text-content">
          <History size={19} aria-hidden="true" />
          {t('sections.history')}
        </h2>

        <p className="text-sm text-content-secondary">
          {!props.canView
            ? t('errors.accessDenied')
            : `${t('actions.select')} — ${t('fields.product')}`}
        </p>
      </section>
    )
  }

  return (
    <HistoryContent
      key={JSON.stringify([
        props.identityKey,
        props.tenantId ?? null,
        props.productId,
        props.priceListItemId ?? null,
        props.pageSize ?? 20
      ])}
      {...props}
    />
  )
}
