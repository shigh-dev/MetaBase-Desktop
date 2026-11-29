// src/renderer/src/features/products/components/ProductTable.tsx

import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePenLine,
  Package,
  RefreshCw,
  SearchX
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type {
  ProductRecord,
  ProductStatus
} from '../../../../../shared/contracts/products'

import { productUnitLabel } from '../product-presentation'
import type { ProductStockRow } from '../../../../../shared/contracts/products'
import { inventoryFormatScaled } from '../../inventory/hooks/useInventoryResources'

export interface ProductTableProps {
  title?: string
  stock?: readonly ProductStockRow[]
  stockLoading?: boolean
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

const actionClass =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

const cellClass = 'px-3 py-2 align-middle'

const statusStyles: Record<ProductStatus, string> = {
  ACTIVE:
    'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',

  DRAFT:
    'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  SUSPENDED:
    'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  DISCONTINUED:
    'bg-surface-secondary text-content-secondary',

  ARCHIVED:
    'bg-surface-secondary text-content-muted'
}

export default function ProductTable({
  title,
  stock,
  stockLoading = false,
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

  const rtl = !i18n.language.startsWith('en')

  const Previous = rtl ? ChevronRight : ChevronLeft
  const Next = rtl ? ChevronLeft : ChevronRight

  const pages = Math.max(
    1,
    Math.ceil(total / Math.max(1, pageSize))
  )

  const first = items.length
    ? (page - 1) * pageSize + 1
    : 0

  const last = items.length
    ? Math.min(total, first + items.length - 1)
    : 0

  const headings = [
    'table.product',
    'fields.baseUnit',
    'stock.available',
    'table.category',
    'table.status',
    'table.actions'
  ]

  return (
    <section
      aria-label={title ?? t('productList')}
      aria-busy={loading}
      className={`overflow-hidden rounded-2xl border border-line bg-surface ${className}`}
    >
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold text-content">
          {title ?? t('productList')}
        </h2>

        <span className="text-xs tabular-nums text-content-secondary">
          {loading
            ? '…'
            : total.toLocaleString(i18n.language)}
        </span>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center"
        >
          <SearchX
            size={26}
            className="text-content-muted"
            aria-hidden="true"
          />

          <p className="text-sm text-danger">
            {t(error, {
              defaultValue: t('table.error')
            })}
          </p>

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium"
          >
            <RefreshCw size={14} />
            {t('actions.retry')}
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div
          role="status"
          className="flex min-h-48 items-center justify-center gap-3 p-6 text-sm text-content-secondary"
        >
          <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />

          {t('table.loading')}
        </div>
      ) : items.length === 0 ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-2 p-6 text-center">
          <Package
            size={30}
            className="mb-1 text-content-muted"
            aria-hidden="true"
          />

          <p className="text-sm font-semibold text-content">
            {t('table.empty')}
          </p>

          <p className="text-xs text-content-secondary">
            {t('table.emptyDescription')}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] border-collapse text-sm">
            <caption className="sr-only">
              {title ?? t('productList')}
            </caption>

            <thead className="border-b border-line bg-surface-secondary">
              <tr>
                {headings.map((key) => (
                  <th
                    key={key}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                  >
                    {key === 'stock.available' ? (i18n.language.startsWith('en') ? 'Free stock (branch)' : i18n.language.startsWith('ps') ? 'ازاده زېرمه (څانګه)' : 'موجودی آزاد (شعبه)') : t(key)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {items.map((product) => {
                const summary = stock?.find(row=>row.productId===product.id)?.summary
                const selected =
                  selectedProductId === product.id

                const editable =
                  canEdit &&
                  !product.isSystemProtected &&
                  product.status !== 'ARCHIVED'

                return (
                  <tr
                    key={product.id}
                    aria-selected={onSelect ? selected : undefined}
                    onClick={(event) => { if (!(event.target instanceof Element) || !event.target.closest('button,a,input,select,textarea')) onOpen(product) }}
                    tabIndex={0}
                    onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onOpen(product) } }}
                    className={
                      selected
                        ? 'cursor-pointer bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand'
                        : 'cursor-pointer hover:bg-surface-secondary/60 focus-visible:outline-2 focus-visible:outline-brand'
                    }
                  >
                    <td className={`${cellClass} min-w-48`}>
                      <button
                        type="button"
                        onClick={() => onOpen(product)}
                        className="break-words text-start font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                      >
                        {product.name}
                      </button>

                      <div className="mt-1 text-xs text-content-secondary">
                        <bdi>{product.code}</bdi>
                      </div>
                    </td>

                    <td className={`${cellClass} whitespace-nowrap text-content`}>
                      {productUnitLabel(
                        product,
                        i18n.language
                      )}
                    </td>

                    <td className={`${cellClass} whitespace-nowrap tabular-nums`}>
                      {!product.trackInventory ? '—' : stockLoading ? '…' : summary?.state === 'CURRENT' ? <bdi className={summary.available === '0' ? 'text-danger' : 'font-medium'}>{inventoryFormatScaled(summary.available,summary.scale)}</bdi> : summary?.state === 'UNREGISTERED' ? <bdi className="text-danger">0</bdi> : <span title={summary?.reason ?? ''}>—</span>}
                    </td>
                    <td className={`${cellClass} min-w-28 text-xs text-content-secondary`}>
                      <div className="break-words text-content">
                        {product.category?.name ?? '—'}
                      </div>

                      {product.brand && (
                        <div className="mt-1 break-words">
                          {product.brand.name}
                        </div>
                      )}
                    </td>

                    <td className={cellClass}>
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[product.status]}`}>
                        <span
                          className="size-1.5 rounded-full bg-current"
                          aria-hidden="true"
                        />

                        {t(`statuses.${product.status}`)}
                      </span>
                    </td>

                    <td className={cellClass}>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className={actionClass}
                          title={t('actions.details')}
                          aria-label={`${t('actions.details')}: ${product.name}`}
                          onClick={() => onOpen(product)}
                        >
                          <Eye size={16} aria-hidden="true" />
                        </button>

                        {editable && onEdit && (
                          <button
                            type="button"
                            className={actionClass}
                            title={t('actions.edit')}
                            aria-label={`${t('actions.edit')}: ${product.name}`}
                            onClick={() => onEdit(product)}
                          >
                            <FilePenLine
                              size={16}
                              aria-hidden="true"
                            />
                          </button>
                        )}

                        {onSelect && (
                          <button
                            type="button"
                            onClick={() => onSelect(product)}
                            className="rounded-lg bg-brand-soft px-3 py-2 text-xs font-semibold text-brand"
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

      {!error && !loading && (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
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
              className={actionClass}
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label={t('table.previous')}
            >
              <Previous size={17} />
            </button>

            <span className="text-xs tabular-nums text-content-secondary">
              {t('table.pageOf', {
                page,
                pages
              })}
            </span>

            <button
              type="button"
              className={actionClass}
              disabled={page >= pages}
              onClick={() => onPageChange(page + 1)}
              aria-label={t('table.next')}
            >
              <Next size={17} />
            </button>
          </nav>
        </footer>
      )}
    </section>
  )
}