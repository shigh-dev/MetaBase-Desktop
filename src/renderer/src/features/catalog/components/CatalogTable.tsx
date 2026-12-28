// src/renderer/src/features/catalog/components/CatalogTable.tsx

import type { ReactNode } from 'react'

import {
  ChevronLeft,
  ChevronRight,
  RefreshCw
} from 'lucide-react'

import {
  useTranslation
} from 'react-i18next'

export interface CatalogTableColumn<T> {
  readonly key: string
  readonly title: string
  readonly render: (record: T) => ReactNode
  readonly className?: string
}

export interface CatalogTableProps<T> {
  readonly title: string
  readonly items: readonly T[]
  readonly columns: readonly CatalogTableColumn<T>[]
  readonly getRowId: (record: T) => string

  readonly loading: boolean
  readonly error: string | null

  readonly page: number
  readonly pageSize: number
  readonly total: number

  readonly onPageChange: (page: number) => void
  readonly onRetry: () => void

  readonly onRowActivate?: (record: T) => void
  readonly selectedRowId?: string | null
  readonly keepRowsOnRefresh?: boolean
  readonly emptyTitle?: string
  readonly emptyDescription?: string
}

export default function CatalogTable<T>({
  title,
  items,
  columns,
  getRowId,
  loading,
  error,
  page,
  pageSize,
  total,
  onPageChange,
  onRetry,
  onRowActivate,
  selectedRowId,
  keepRowsOnRefresh = false,
  emptyTitle,
  emptyDescription
}: CatalogTableProps<T>): React.JSX.Element {
  const { t, i18n } = useTranslation('catalog')

  const pageCount = Math.max(
    1,
    Math.ceil(total / Math.max(1, pageSize))
  )

  const firstItem =
    total === 0
      ? 0
      : (page - 1) * pageSize + 1

  const lastItem = Math.min(
    total,
    page * pageSize
  )

  const isRtl =
    !i18n.language.startsWith('en')

  const PreviousIcon =
    isRtl ? ChevronRight : ChevronLeft

  const NextIcon =
    isRtl ? ChevronLeft : ChevronRight

  return (
    <section
      aria-label={title}
      aria-busy={loading}
      className="mb-panel overflow-hidden rounded-app-lg border border-line bg-surface"
    >
      {error ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 px-4 py-9 text-center"
        >
          <p className="max-w-md text-sm leading-6 text-danger">
            {t(error, {
              defaultValue: t('loadingError')
            })}
          </p>

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md border border-line px-4 text-xs font-semibold text-content transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
          >
            <RefreshCw
              size={15}
              aria-hidden="true"
            />

            {t('retry')}
          </button>
        </div>
      ) : loading && !(keepRowsOnRefresh && items.length > 0) ? (
        <div
          role="status"
          aria-live="polite"
          className="px-4 py-9 text-center text-sm text-content-secondary"
        >
          <div
            className="mx-auto mb-3 size-7 animate-spin rounded-full border-2 border-line border-t-brand"
            aria-hidden="true"
          />

          {t('loading')}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-9 text-center">
          <p className="text-sm font-semibold text-content">
            {emptyTitle ?? t('empty')}
          </p>

          <p className="max-w-md text-xs leading-6 text-content-secondary">
            {emptyDescription ?? t('emptyDescription')}
          </p>
        </div>
      ) : (
        <div className="mb-pro-table-scroll w-full">
          <table className="mb-pro-table w-full min-w-[640px]  text-start" data-density="compact">
            <caption className="sr-only">
              {title}
            </caption>

            <thead className="text-content-secondary border-b border-line bg-surface-secondary">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={`whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary ${
                      column.className ?? ''
                    }`}
                  >
                    {column.title || <span className="sr-only">{t('actions')}</span>}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
              {items.map((record) => (
                <tr
                  key={getRowId(record)}
                  data-selected={selectedRowId===getRowId(record)}
                  onClick={onRowActivate ? (event) => {
                    const target = event.target
                    if (target instanceof Element && target.closest('button, a, input, select, textarea, [role="button"]')) return
                    onRowActivate(record)
                  } : undefined}
                  className={`transition-colors hover:bg-surface-secondary/60${onRowActivate ? ' cursor-pointer' : ''}${selectedRowId === getRowId(record) ? ' bg-surface-secondary' : ''}`}
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={`px-3 py-2 align-middle text-content ${
                        column.className ?? ''
                      }`}
                    >
                      {column.render(record)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!error && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <p className="text-xs text-content-secondary">
            {t('showing', {
              from: firstItem,
              to: lastItem,
              total
            })}
          </p>

          <div
            role="navigation"
            aria-label={t('pageOf', {
              page,
              pages: pageCount
            })}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              aria-label={t('previousPage')}
              title={t('previousPage')}
              disabled={loading || page <= 1}
              onClick={() =>
                onPageChange(page - 1)
              }
              className="inline-flex size-9 items-center justify-center rounded-app-sm border border-line text-content-secondary transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PreviousIcon
                size={17}
                aria-hidden="true"
              />
            </button>

            <span className="min-w-24 text-center text-xs font-medium text-content-secondary">
              {t('pageOf', {
                page,
                pages: pageCount
              })}
            </span>

            <button
              type="button"
              aria-label={t('nextPage')}
              title={t('nextPage')}
              disabled={
                loading ||
                page >= pageCount
              }
              onClick={() =>
                onPageChange(page + 1)
              }
              className="inline-flex size-9 items-center justify-center rounded-app-sm border border-line text-content-secondary transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              <NextIcon
                size={17}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
