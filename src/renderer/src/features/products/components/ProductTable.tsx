// src/renderer/src/features/products/components/ProductTable.tsx

import {
  ChevronLeft,
  ChevronRight,
  FilePenLine,
  Package,
  RefreshCw,
  SearchX
} from 'lucide-react'

import {
  useTranslation
} from 'react-i18next'

import type {
  ProductRecord,
  ProductStatus
} from '../../../../../shared/contracts/products'

export interface ProductTableProps {
  title?: string

  items: readonly ProductRecord[]
  loading: boolean
  error: string | null

  page: number
  pageSize: number
  total: number

  onPageChange: (page: number) => void
  onRetry: () => void
  onOpen: (product: ProductRecord) => void

  onEdit?: (product: ProductRecord) => void
  onSelect?: (product: ProductRecord) => void

  canEdit?: boolean
  selectedProductId?: string | null
  className?: string
}

function formatProductDate(
  value: string,
  language: string
): string {
  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return '—'
  }

  const locale =
    language.startsWith('ps')
      ? 'ps-AF'
      : language.startsWith('en')
        ? 'en-US'
        : 'fa-AF'

  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium'
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

function statusClassName(
  status: ProductStatus
): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'

    case 'DRAFT':
      return 'border-line bg-surface-secondary text-content-secondary'

    case 'SUSPENDED':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'

    case 'DISCONTINUED':
      return 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300'

    case 'ARCHIVED':
      return 'border-line bg-surface-secondary text-content-muted'
  }
}

export default function ProductTable({
  title,
  items,
  loading,
  error,
  page,
  pageSize,
  total,
  onPageChange,
  onRetry,
  onOpen,
  onEdit,
  onSelect,
  canEdit = false,
  selectedProductId = null,
  className = ''
}: ProductTableProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const pages = Math.max(
    1,
    Math.ceil(total / Math.max(1, pageSize))
  )

  const first =
    total === 0
      ? 0
      : (page - 1) * pageSize + 1

  const last = Math.min(
    total,
    page * pageSize
  )

  const rtl =
    !i18n.language.startsWith('en')

  const PreviousIcon =
    rtl ? ChevronRight : ChevronLeft

  const NextIcon =
    rtl ? ChevronLeft : ChevronRight

  return (
    <section
      aria-label={title ?? t('productList')}
      aria-busy={loading}
      className={`overflow-hidden rounded-2xl border border-line bg-surface ${className}`}
    >
      {error !== null ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-4 px-5 py-14 text-center"
        >
          <SearchX
            size={28}
            className="text-danger"
            aria-hidden="true"
          />

          <p className="max-w-md text-sm leading-7 text-danger">
            {t(error, {
              defaultValue: t('table.error')
            })}
          </p>

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-xs font-semibold text-content transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
          >
            <RefreshCw
              size={16}
              aria-hidden="true"
            />
            {t('actions.retry')}
          </button>
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center justify-center gap-3 px-5 py-14"
        >
          <div
            aria-hidden="true"
            className="size-7 animate-spin rounded-full border-2 border-line border-t-brand"
          />

          <p className="text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 px-5 py-14 text-center">
          <Package
            size={31}
            className="text-content-muted"
            aria-hidden="true"
          />

          <p className="text-sm font-semibold text-content">
            {t('table.empty')}
          </p>

          <p className="max-w-md text-xs leading-6 text-content-secondary">
            {t('table.emptyDescription')}
          </p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[850px] border-collapse text-sm">
            <caption className="sr-only">
              {title ?? t('productList')}
            </caption>

            <thead className="border-b border-line bg-surface-secondary">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.product')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.kind')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.category')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.brand')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.status')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-center text-xs font-semibold text-content-secondary"
                >
                  {t('table.variants')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.updatedAt')}
                </th>

                <th
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                >
                  {t('table.actions')}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {items.map((product) => {
                const selected =
                  selectedProductId === product.id

                const editable =
                  canEdit &&
                  onEdit !== undefined &&
                  !product.isSystemProtected &&
                  product.status !== 'ARCHIVED'

                return (
                  <tr
                    key={product.id}
                    aria-selected={
                      onSelect
                        ? selected
                        : undefined
                    }
                    className={`transition-colors ${
                      selected
                        ? 'bg-brand-soft/60'
                        : 'hover:bg-surface-secondary/60'
                    }`}
                  >
                    <td className="px-4 py-4 align-middle">
                      <div className="min-w-44">
                        <button
                          type="button"
                          onClick={() => onOpen(product)}
                          className="text-start text-sm font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                        >
                          {product.name}
                        </button>

                        {product.shortName && (
                          <p className="mt-1 text-xs text-content-secondary">
                            {product.shortName}
                          </p>
                        )}

                        <code
                          dir="ltr"
                          className="mt-1 block text-start text-xs text-content-muted"
                        >
                          {product.code}
                        </code>
                      </div>
                    </td>

                    <td className="px-4 py-4 align-middle text-xs text-content-secondary">
                      {t(`kinds.${product.kind}`)}
                    </td>

                    <td className="px-4 py-4 align-middle text-xs text-content-secondary">
                      {product.category?.name ?? '—'}
                    </td>

                    <td className="px-4 py-4 align-middle text-xs text-content-secondary">
                      {product.brand?.name ?? '—'}
                    </td>

                    <td className="px-4 py-4 align-middle">
                      <span
                        className={`inline-flex rounded-lg border px-2.5 py-1 text-xs font-medium ${statusClassName(product.status)}`}
                      >
                        {t(`statuses.${product.status}`)}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-center text-xs tabular-nums text-content-secondary">
                      {product.variantCount}
                    </td>

                    <td className="px-4 py-4 align-middle text-xs text-content-secondary">
                      <time dateTime={product.updatedAt}>
                        {formatProductDate(
                          product.updatedAt,
                          i18n.language
                        )}
                      </time>
                    </td>

                    <td className="px-4 py-4 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpen(product)}
                          className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                        >
                          {t('actions.details')}
                        </button>

                        {editable && (
                          <button
                            type="button"
                            onClick={() => onEdit(product)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                          >
                            <FilePenLine
                              size={14}
                              aria-hidden="true"
                            />
                            {t('actions.edit')}
                          </button>
                        )}

                        {onSelect && (
                          <button
                            type="button"
                            onClick={() => onSelect(product)}
                            className="rounded-lg bg-brand-soft px-3 py-2 text-xs font-semibold text-brand hover:opacity-80 focus-visible:outline-2 focus-visible:outline-brand"
                          >
                            {t('actions.select')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!error && (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-4">
          <p className="text-xs text-content-secondary">
            {t('table.showing', {
              from: first,
              to: last,
              total
            })}
          </p>

          <nav
            aria-label={t('table.pageOf', {
              page,
              pages
            })}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label={t('table.previous')}
              title={t('table.previous')}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PreviousIcon
                size={17}
                aria-hidden="true"
              />
            </button>

            <span className="min-w-24 text-center text-xs font-medium tabular-nums text-content-secondary">
              {t('table.pageOf', {
                page,
                pages
              })}
            </span>

            <button
              type="button"
              disabled={loading || page >= pages}
              onClick={() => onPageChange(page + 1)}
              aria-label={t('table.next')}
              title={t('table.next')}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              <NextIcon
                size={17}
                aria-hidden="true"
              />
            </button>
          </nav>
        </footer>
      )}
    </section>
  )
}