// src/renderer/src/features/pricing/components/PriceHistory.tsx
// Append-only pricing audit history. Read-only, permission-aware, paginated.

import { useCallback, useEffect, useState } from 'react'
import { History, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRICING_METHODS } from '../../../../../shared/contracts/pricing'
import type {
  PriceChangeListResult,
  PriceChangeRecord
} from '../../../../../shared/contracts/pricing'
import { pricingErrorKey } from '../hooks/usePricing'
import { scaledToDecimal } from '../hooks/usePriceItems'

export interface PriceHistoryProps {
  readonly identityKey: string
  readonly productId: string | null
  readonly priceListItemId?: string | null
  readonly pageSize?: number
  readonly canView: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default function PriceHistory({
  identityKey, productId, priceListItemId = null, pageSize = 20, canView
}: PriceHistoryProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [items, setItems] = useState<readonly PriceChangeRecord[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 20
  const refresh = useCallback(() => setRevision((n) => n + 1), [])
  const validProduct = productId !== null && UUID.test(productId)
  const validItem = priceListItemId === null || UUID.test(priceListItemId)

  useEffect(() => setPage(1), [identityKey, productId, priceListItemId, size])

  useEffect(() => {
    let cancelled = false
    setItems([])
    setTotal(0)
    setError(null)

    if (!canView || !validProduct || !validItem) {
      setLoading(false)
      return () => { cancelled = true }
    }

    setLoading(true)
    void window.api.rpc.invoke<PriceChangeListResult>(
      PRICING_METHODS.CHANGES_LIST,
      {
        page, pageSize: size, productId,
        ...(priceListItemId ? { priceListItemId } : {})
      }
    ).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) || result.total < 0 ||
          result.page !== page || result.pageSize !== size) {
        throw new Error('PRICING_HISTORY_RESPONSE_INVALID')
      }
      setItems(result.items)
      setTotal(result.total)
    }).catch((cause: unknown) => {
      if (cancelled) return
      setError(pricingErrorKey(cause))
      setItems([])
      setTotal(0)
    }).finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [identityKey, productId, priceListItemId, page, size, canView,
      validProduct, validItem, revision])

  const pages = Math.max(1, Math.ceil(total / size))
  const locale = i18n.language.startsWith('en') ? 'en-US' :
    i18n.language.startsWith('ps') ? 'ps-AF' : 'fa-AF'
  const date = (value: string): string => {
    const d = new Date(value)
    return Number.isFinite(d.getTime())
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(d)
      : value
  }
  const price = (row: PriceChangeRecord, value: string | null): string =>
    value === null ? '—' : `${scaledToDecimal(value, row.unitPriceScale)} ${row.currencyCode}`

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-content">
          <History size={19} aria-hidden="true"/>{t('sections.history')}
        </h2>
        <button type="button" onClick={refresh} disabled={!canView || !validProduct || loading}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-3 text-xs font-semibold disabled:opacity-50">
          <RefreshCw size={15} aria-hidden="true"/>{t('actions.refresh')}
        </button>
      </div>

      {!canView ? (
        <p role="alert" className="p-6 text-sm text-danger">{t('errors.accessDenied')}</p>
      ) : !validProduct ? (
        <p className="p-6 text-sm text-content-secondary">{t('fields.product')}: {t('actions.select')}</p>
      ) : !validItem ? (
        <p role="alert" className="p-6 text-sm text-danger">{t('errors.invalidRequest')}</p>
      ) : error ? (
        <div className="space-y-3 p-6">
          <p role="alert" className="text-sm text-danger">{t(error)}</p>
          <button type="button" onClick={refresh} className="rounded-lg border border-line px-4 py-2 text-sm">{t('actions.retry')}</button>
        </div>
      ) : loading ? (
        <p role="status" className="p-8 text-sm text-content-secondary">{t('table.loading')}</p>
      ) : items.length === 0 ? (
        <p className="p-8 text-sm text-content-secondary">{t('table.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <caption className="sr-only">{t('sections.history')}</caption>
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                <th scope="col" className="px-4 py-3 text-start">{t('fields.occurredAt')}</th>
                <th scope="col" className="px-4 py-3 text-start">{t('fields.source')}</th>
                <th scope="col" className="px-4 py-3 text-start">{t('fields.status')}</th>
                <th scope="col" className="px-4 py-3 text-start">{t('fields.oldPrice')}</th>
                <th scope="col" className="px-4 py-3 text-start">{t('fields.newPrice')}</th>
                <th scope="col" className="px-4 py-3 text-start">{t('fields.reason')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((row) => (
                <tr key={row.eventId} className="align-top">
                  <td className="px-4 py-4 text-content-secondary">
                    <span className="block whitespace-nowrap">{date(row.occurredAt)}</span>
                    <code dir="ltr" className="mt-1 block max-w-[150px] truncate text-[10px]" title={row.eventId}>{row.eventId}</code>
                  </td>
                  <td className="px-4 py-4 text-content-secondary">
                    {row.source === 'BRANCH_PRICE'
                      ? (i18n.language.startsWith('en') ? 'Branch' : i18n.language.startsWith('ps') ? 'څانګه' : 'شعبه')
                      : t('fields.priceList')}
                    {row.priceListItemId && <code dir="ltr" title={row.priceListItemId} className="mt-1 block max-w-[120px] truncate text-[10px]">{row.priceListItemId}</code>}
                  </td>
                  <td className="px-4 py-4">
                    <span className="font-semibold text-content">{t(`changeTypes.${row.changeType}`)}</span>
                    {(row.oldStatus || row.newStatus) && <span className="mt-1 block text-xs text-content-secondary">
                      {row.oldStatus ?? '—'} → {row.newStatus ?? '—'}
                    </span>}
                  </td>
                  <td className="px-4 py-4 font-mono text-xs text-content-secondary" dir="ltr">{price(row, row.oldUnitPriceScaled)}</td>
                  <td className="px-4 py-4 font-mono text-xs font-semibold text-content" dir="ltr">{price(row, row.newUnitPriceScaled)}</td>
                  <td className="px-4 py-4 text-content-secondary">
                    {t(`reasons.${row.reason}`)}
                    {row.reasonDetail && <p className="mt-1 max-w-xs whitespace-pre-wrap text-xs">{row.reasonDetail}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-content-secondary">
        <span>{t('table.showing', {
          from: total === 0 ? 0 : (page - 1) * size + 1,
          to: Math.min(page * size, total), total
        })}</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={loading || page === 1 || !validProduct}
            onClick={() => setPage((old) => Math.max(1, old - 1))}
            className="rounded-lg border border-line px-3 py-2 disabled:opacity-40">
            {t('table.previous')}
          </button>
          <span className="tabular-nums">{t('table.pageOf', { page, pages })}</span>
          <button type="button" disabled={loading || page >= pages || !validProduct}
            onClick={() => setPage((old) => Math.min(pages, old + 1))}
            className="rounded-lg border border-line px-3 py-2 disabled:opacity-40">
            {t('table.next')}
          </button>
        </div>
      </footer>
    </section>
  )
}
