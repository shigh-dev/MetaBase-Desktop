// src/renderer/src/features/pricing/components/PriceListTable.tsx

import { ChevronLeft, ChevronRight, Eye, Pencil, RefreshCw, Tags, Trash2 } from 'lucide-react'

import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

import type { PriceListRecord, PriceListStatus } from '../../../../../shared/contracts/pricing'

import type { WorkspaceLegalEntity } from '../../../../../shared/contracts/workspace'

export interface PriceListTableProps {
  readonly items: readonly PriceListRecord[]
  readonly legalEntities: readonly WorkspaceLegalEntity[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly busy: boolean
  readonly canManage: boolean
  readonly onPageChange: (page: number) => void
  readonly onRefresh: () => void
  readonly onDelete: (item: PriceListRecord) => void
  readonly onEdit: (item: PriceListRecord) => void
  readonly onChangeStatus: (item: PriceListRecord, status: PriceListStatus) => void
}

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-app-sm border border-line text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

const smallButton =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary disabled:opacity-40'

export function allowedListStatuses(status: PriceListStatus): readonly PriceListStatus[] {
  switch (status) {
    case 'DRAFT':
      return ['ACTIVE', 'ARCHIVED']

    case 'ACTIVE':
      return ['SUSPENDED', 'EXPIRED']

    case 'SUSPENDED':
      return ['ACTIVE', 'EXPIRED', 'ARCHIVED']

    case 'EXPIRED':
      return ['ARCHIVED']

    case 'ARCHIVED':
      return []
  }
}

const statusActions: Record<PriceListStatus, string> = {
  ACTIVE: 'actions.activate',
  SUSPENDED: 'actions.suspend',
  EXPIRED: 'actions.expire',
  ARCHIVED: 'actions.archive',
  DRAFT: 'statuses.DRAFT'
}

const statusColors: Record<PriceListStatus, string> = {
  ACTIVE: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',

  DRAFT: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  SUSPENDED: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  EXPIRED: 'bg-surface-secondary text-content-secondary',

  ARCHIVED: 'bg-surface-secondary text-content-muted'
}

export default function PriceListTable({
  items,
  legalEntities,
  total,
  page,
  pageSize,
  loading,
  refreshing,
  error,
  busy,
  canManage,
  onPageChange,
  onRefresh,
  onEdit,
  onDelete,
  onChangeStatus
}: PriceListTableProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const rtl = !i18n.language.startsWith('en')

  const PreviousIcon = rtl ? ChevronRight : ChevronLeft

  const NextIcon = rtl ? ChevronLeft : ChevronRight

  const allCompanies = t('listEditor.allCompanies')
  const changeStatusLabel = t('listEditor.changeStatus')

  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))

  const from = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + 1)

  const to = Math.min(total, page * pageSize)

  const blocked = busy || loading || refreshing || Boolean(error)

  function companyName(legalEntityId: string | null): string {
    if (legalEntityId === null) {
      return allCompanies
    }

    return legalEntities.find((entity) => entity.id === legalEntityId)?.name ?? '—'
  }

  return (
    <section
      aria-busy={loading || refreshing || busy}
      aria-label={t('sections.priceLists')}
      className="mb-panel overflow-hidden rounded-app-md border border-line bg-surface"
    >
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4 py-2">
        <h2 className="text-sm font-semibold text-content">{t('sections.priceLists')}</h2>

        <div className="flex items-center gap-3">
          <span className="text-xs tabular-nums text-content-secondary">
            {total.toLocaleString(i18n.language)}
          </span>

          <button
            type="button"
            disabled={loading || refreshing || busy}
            onClick={onRefresh}
            aria-label={t('actions.refresh')}
            title={t('actions.refresh')}
            className={iconButton}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3"
        >
          <p className="text-sm text-danger">
            {t(error, {
              defaultValue: t('table.failed')
            })}
          </p>

          <button
            type="button"
            disabled={busy || refreshing}
            onClick={onRefresh}
            className={smallButton}
          >
            {t('actions.retry')}
          </button>
        </div>
      )}

      <div className="mb-pro-table-scroll ">
        <table className="mb-pro-table text-start w-full min-w-[760px]" data-density="compact">
          <caption className="sr-only">{t('sections.priceLists')}</caption>

          <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
            <tr>
              {[
                'fields.name',
                'fields.type',
                'fields.currency',
                'fields.itemCount',
                'fields.status',
                'table.actions'
              ].map((key) => (
                <th
                  key={key}
                  scope="col"
                  className="text-xs whitespace-nowrap px-3 py-2 text-start font-semibold"
                >
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-line">
            {items.map((row) => {
              const detailPath = `/products/price-lists/${row.id}`

              const editable =
                canManage &&
                !row.isSystemProtected &&
                row.status !== 'ARCHIVED' &&
                row.status !== 'EXPIRED'

              const transitions =
                canManage && !row.isSystemProtected ? allowedListStatuses(row.status) : []

              return (
                <tr key={row.id} className="hover:bg-surface-secondary/50">
                  <td className="min-w-48 px-3 py-2">
                    <div className="flex items-start gap-3">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
                        <Tags size={19} aria-hidden="true" />
                      </div>

                      <div className="min-w-0 space-y-1">
                        {blocked ? (
                          <span className="block break-words font-semibold text-content">
                            {row.name}
                          </span>
                        ) : (
                          <Link
                            to={detailPath}
                            className="block break-words font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                          >
                            {row.name}
                          </Link>
                        )}

                        <p className="text-xs text-content-secondary">
                          <bdi>{row.code}</bdi>
                        </p>

                        <p className="break-words text-xs text-content-secondary">
                          {companyName(row.legalEntityId)}
                        </p>

                        {row.isDefault && (
                          <span className="inline-block text-xs font-medium text-brand">
                            {t('fields.isDefault')}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-3 py-2 text-xs text-content">
                    {row.customTypeName || t(`types.${row.type}`)}
                  </td>

                  <td className="px-3 py-2">
                    <bdi className="rounded-md bg-surface-secondary px-2.5 py-1 text-xs font-medium text-content">
                      {row.currencyCode}
                    </bdi>
                  </td>

                  <td className="px-3 py-2 text-sm tabular-nums text-content-secondary">
                    {row.itemCount.toLocaleString(i18n.language)}
                  </td>

                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusColors[row.status]}`}
                    >
                      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />

                      {t(`statuses.${row.status}`)}
                    </span>
                  </td>

                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {blocked ? (
                        <button
                          type="button"
                          disabled
                          className={iconButton}
                          aria-label={t('sections.items')}
                        >
                          <Eye size={16} aria-hidden="true" />
                        </button>
                      ) : (
                        <Link
                          to={detailPath}
                          aria-label={`${t('sections.items')}: ${row.name}`}
                          title={t('sections.items')}
                          className={iconButton}
                        >
                          <Eye size={16} aria-hidden="true" />
                        </Link>
                      )}

                      {editable && (
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => onEdit(row)}
                          aria-label={`${t('actions.edit')}: ${row.name}`}
                          title={t('actions.edit')}
                          className={iconButton}
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                      )}

                      {canManage && !row.isSystemProtected && (
                        <button type="button" disabled={blocked} onClick={() => onDelete(row)}
                          aria-label={`${t('actions.deleteList')}: ${row.name}`}
                          title={t('actions.deleteList')}
                          className={`${iconButton} text-danger hover:text-danger`}>
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      )}
                      {transitions.length > 0 && (
                        <select
                          value=""
                          disabled={blocked}
                          aria-label={`${changeStatusLabel}: ${row.name}`}
                          className="min-h-9 max-w-40 rounded-app-sm border border-line bg-surface px-2 text-xs text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"
                          onChange={(event) => {
                            const next = event.target.value as PriceListStatus

                            if (transitions.includes(next)) {
                              onChangeStatus(row, next)
                            }
                          }}
                        >
                          <option value="">{changeStatusLabel}</option>

                          {transitions.map((status) => (
                            <option key={status} value={status}>
                              {t(statusActions[status])}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {loading && items.length === 0 && (
        <div
          role="status"
          className="flex min-h-40 items-center justify-center gap-3 px-4 text-sm text-content-secondary"
        >
          <span className="size-5 rounded-full border-2 border-line border-t-brand" />

          {t('table.loading')}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="flex min-h-40 flex-col items-center justify-center gap-3 p-4 text-center">
          <Tags size={28} className="text-content-muted" aria-hidden="true" />

          <p className="text-sm text-content-secondary">{t('table.empty')}</p>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <span className="text-xs text-content-secondary">
          {t('table.showing', {
            from,
            to,
            total
          })}
        </span>

        <nav
          aria-label={t('table.pageOf', {
            page,
            pages
          })}
          className="rounded-app-lg border border-line bg-surface p-1.5 flex items-center gap-2"
        >
          <button
            type="button"
            disabled={blocked || page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label={t('table.previous')}
            title={t('table.previous')}
            className={iconButton}
          >
            <PreviousIcon size={17} aria-hidden="true" />
          </button>

          <span className="min-w-20 text-center text-xs tabular-nums text-content-secondary">
            {page} / {pages}
          </span>

          <button
            type="button"
            disabled={blocked || page >= pages}
            onClick={() => onPageChange(page + 1)}
            aria-label={t('table.next')}
            title={t('table.next')}
            className={iconButton}
          >
            <NextIcon size={17} aria-hidden="true" />
          </button>
        </nav>
      </footer>
    </section>
  )
}
