// src/renderer/src/features/pricing/components/PriceListTable.tsx
// Product prices are accessible from every PriceList row; lifecycle remains on the page.

import { ChevronLeft, ChevronRight, Pencil, RefreshCw, List } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type {
  PriceListRecord,
  PriceListStatus
} from '../../../../../shared/contracts/pricing'

export interface PriceListTableProps {
  readonly items: readonly PriceListRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly loading: boolean
  readonly error: string | null
  readonly busy: boolean
  readonly canManage: boolean
  readonly onPageChange: (page: number) => void
  readonly onRefresh: () => void
  readonly onEdit: (item: PriceListRecord) => void
  readonly onChangeStatus: (item: PriceListRecord, status: PriceListStatus) => void
}

export function allowedListStatuses(status: PriceListStatus): readonly PriceListStatus[] {
  switch (status) {
    case 'DRAFT': return ['ACTIVE', 'ARCHIVED']
    case 'ACTIVE': return ['SUSPENDED', 'EXPIRED']
    case 'SUSPENDED': return ['ACTIVE', 'EXPIRED', 'ARCHIVED']
    case 'EXPIRED': return ['ARCHIVED']
    case 'ARCHIVED': return []
  }
}

function dateLabel(date: string | null, locale: string): string {
  if (!date) return '—'
  const value = new Date(date)
  if (!Number.isFinite(value.getTime())) return '—'
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(value)
  } catch {
    return value.toISOString().slice(0, 10)
  }
}

function statusColor(status: PriceListStatus): string {
  switch (status) {
    case 'ACTIVE': return 'border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
    case 'SUSPENDED': return 'border-amber-500/30 text-amber-700 dark:text-amber-300'
    case 'EXPIRED': return 'border-orange-500/30 text-orange-700 dark:text-orange-300'
    case 'ARCHIVED': return 'border-line text-content-muted'
    case 'DRAFT': return 'border-line text-content-secondary'
  }
}

export default function PriceListTable({
  items, total, page, pageSize, loading, error, busy,
  canManage, onPageChange, onRefresh, onEdit, onChangeStatus
}: PriceListTableProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const rtl = !i18n.language.startsWith('en')
  const PreviousIcon = rtl ? ChevronRight : ChevronLeft
  const NextIcon = rtl ? ChevronLeft : ChevronRight
  const locale = i18n.language.startsWith('ps') ? 'ps-AF'
    : rtl ? 'fa-AF' : 'en-US'
  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface" aria-busy={loading}>
      {error ? (
        <div role="alert" className="space-y-3 p-8 text-center">
          <p className="text-sm text-danger">{t(error, { defaultValue: t('table.failed') })}</p>
          <button type="button" onClick={onRefresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm">
            <RefreshCw size={16} aria-hidden="true"/>{t('actions.retry')}
          </button>
        </div>
      ) : loading ? (
        <div role="status" className="p-12 text-center text-sm text-content-secondary">
          {t('table.loading')}
        </div>
      ) : items.length === 0 ? (
        <div className="p-12 text-center text-sm text-content-secondary">
          {t('table.empty')}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <caption className="sr-only">{t('sections.priceLists')}</caption>
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                <th className="px-4 py-3 text-start" scope="col">{t('fields.name')}</th>
                <th className="px-4 py-3 text-start" scope="col">{t('fields.type')}</th>
                <th className="px-4 py-3 text-start" scope="col">{t('fields.currency')}</th>
                <th className="px-4 py-3 text-start" scope="col">{t('fields.status')}</th>
                <th className="px-4 py-3 text-start" scope="col">{t('fields.effectiveFrom')}</th>
                <th className="px-4 py-3 text-start" scope="col">{t('fields.itemCount')}</th>
                <th className="px-4 py-3 text-start" scope="col">{t('table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((row) => (
                <tr key={row.id} className="hover:bg-surface-secondary/60">
                  <td className="px-4 py-4 align-top">
                    <div className="max-w-60 break-words font-semibold text-content">{row.name}</div>
                    <code dir="ltr" className="mt-1 block text-start text-xs text-content-muted">{row.code}</code>
                    {row.isDefault && (
                      <span className="mt-1 inline-block text-xs font-medium text-brand">
                        {t('fields.isDefault')}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4 align-top text-xs text-content-secondary">
                    {t(`types.${row.type}`)}
                  </td>
                  <td className="px-4 py-4 align-top"><code dir="ltr">{row.currencyCode}</code></td>
                  <td className="px-4 py-4 align-top">
                    <span className={`inline-flex rounded-lg border px-2.5 py-1 text-xs ${statusColor(row.status)}`}>
                      {t(`statuses.${row.status}`)}
                    </span>
                  </td>
                  <td className="px-4 py-4 align-top text-xs text-content-secondary">
                    {dateLabel(row.effectiveFrom, locale)}
                  </td>
                  <td className="px-4 py-4 align-top text-xs tabular-nums text-content-secondary">
                    {row.itemCount}
                  </td>
                  <td className="px-4 py-4 align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/pricing/price-lists/${row.id}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs text-content hover:bg-surface-secondary">
                        <List size={14} aria-hidden="true"/>{t('sections.items')}
                      </Link>
                      {canManage && !row.isSystemProtected && row.status !== 'ARCHIVED' && (
                        <>
                        {row.status !== 'EXPIRED' && (
                          <button type="button" disabled={busy} onClick={() => onEdit(row)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs disabled:opacity-50">
                            <Pencil size={14} aria-hidden="true"/>{t('actions.edit')}
                          </button>
                        )}
                        {allowedListStatuses(row.status).map((status) => (
                          <button key={status} type="button" disabled={busy}
                            onClick={() => onChangeStatus(row, status)}
                            className={`min-h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50 ${status === 'ARCHIVED' ? 'text-danger' : 'text-content'}`}>
                            {t(`statuses.${status}`)}
                          </button>
                        ))}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <p className="text-xs text-content-secondary">
          {t('table.showing', { from, to, total })}
        </p>
        <nav aria-label={t('table.pageOf', { page, pages })} className="flex items-center gap-2">
          <button type="button" disabled={loading || page <= 1}
            title={t('table.previous')} aria-label={t('table.previous')}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-line disabled:opacity-40">
            <PreviousIcon size={17} aria-hidden="true"/>
          </button>
          <span className="min-w-24 text-center text-xs tabular-nums text-content-secondary">
            {t('table.pageOf', { page, pages })}
          </span>
          <button type="button" disabled={loading || page >= pages}
            title={t('table.next')} aria-label={t('table.next')}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-line disabled:opacity-40">
            <NextIcon size={17} aria-hidden="true"/>
          </button>
        </nav>
      </footer>
    </section>
  )
}
