import { useMemo } from 'react'
import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/products/components/ProductTable.tsx

import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePenLine,
  Package,
  RefreshCw,
  SearchX,
  Trash2
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type {
  ProductRecord
} from '../../../../../shared/contracts/products'

import { productUnitLabel, type ProductUnitPresentation } from '../product-presentation'
import type { StockLevel } from '../../../../../shared/contracts/product-center'
import type { ProductStockRow } from '../../../../../shared/contracts/products'

export type ProductTableRow = Pick<ProductRecord,'id'|'name'|'code'|'trackInventory'> & {status:string;category:{name:string}|null;isSystemProtected?:boolean} & ProductUnitPresentation

export interface ProductTableProps<T extends ProductTableRow = ProductRecord> {
  title?: string
  stock?: readonly ProductStockRow[]
  stockLoading?: boolean
  stockScope?: 'warehouse'|'branch'
  levels?: readonly {productId:string;level:StockLevel|null}[]
  onStockAction?: (product:T)=>void
  items: readonly T[]
  loading: boolean
  error: string | null
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onRetry: () => void
  onOpen: (product: T) => void
  onEdit?: (product: T) => void
  onDelete?: (product: T) => void
  deleting?: boolean
  onSelect?: (product: T) => void
  canEdit?: boolean
  selectedProductId?: string | null
  className?: string
}

const actionClass =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-app-sm border border-line text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

const cellClass = 'px-3 py-1.5 align-middle'

export default function ProductTable<T extends ProductTableRow>({
  title,
  stock,
  stockLoading = false,
  stockScope = 'branch',
  levels,
  onStockAction,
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
  onDelete,
  deleting = false,
  onSelect,
  canEdit = false,
  selectedProductId = null,
  className = ''
}: ProductTableProps<T>): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const stockById=useMemo(()=>{const index=new Map<string,ProductStockRow['summary']>();for(const row of stock??[])if(!index.has(row.productId))index.set(row.productId,row.summary);return index},[stock])
  const levelsById=useMemo(()=>{const index=new Map<string,StockLevel|null>();for(const row of levels??[])if(!index.has(row.productId))index.set(row.productId,row.level);return index},[levels])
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
    'table.actions'
  ]

  return (
    <section
      aria-label={title ?? t('productList')}
      aria-busy={loading}
      className={`mb-panel overflow-hidden rounded-app-lg border border-line bg-surface ${className}`}
    >
      <header className="flex items-center justify-between border-b border-line px-4 py-2">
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
          className="flex min-h-48 flex-col items-center justify-center gap-3 p-4 text-center"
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
            className="hover:bg-surface-secondary inline-flex items-center gap-2 rounded-app-sm border border-line px-3 py-2 text-xs font-medium"
          >
            <RefreshCw size={14} />
            {t('actions.retry')}
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div
          role="status"
          className="flex min-h-48 items-center justify-center gap-3 p-4 text-sm text-content-secondary"
        >
          <span className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />

          {t('table.loading')}
        </div>
      ) : items.length === 0 ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-2 p-4 text-center">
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
        <div className="mb-pro-table-scroll">
          <table className="mb-pro-table text-[13px] text-start w-full min-w-[660px] ">
            <caption className="sr-only">
              {title ?? t('productList')}
            </caption>

            <thead className="text-content-secondary border-b border-line bg-surface-secondary">
              <tr>
                {headings.map((key) => (
                  <th
                    key={key}
                    scope="col"
                    className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                  >
                    {key === 'stock.available' ? t(stockScope==='warehouse'?'center.warehouseStock':'center.branchStock') : t(key)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
              {items.map((product) => {
                const summary = stockById.get(product.id)
                const level = levelsById.get(product.id)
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
                        title={product.name} className="mb-pro-text text-start font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                      >
                        {product.name}
                      </button>

                      <div className="mt-0.5 text-xs text-content-secondary">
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
                      {!product.trackInventory ? '—' : stockLoading ? '…' : summary?.state === 'CURRENT' ? <bdi className={summary.available === '0' ? 'text-danger' : 'font-medium'}>{formatDisplayScaled(summary.available,summary.scale)}</bdi> : summary?.state === 'UNREGISTERED' ? <bdi className="text-danger">0</bdi> : <span title={summary?.reason ?? ''}>—</span>}
                      {level==='LOW'&&<span className="ms-2 text-xs text-amber-600 dark:text-amber-300">{t('center.low')}</span>}
                      {level==='REVIEW'&&<span className="ms-2 text-xs text-danger">{t('center.review')}</span>}
                    </td>
                    <td className={`${cellClass} min-w-28 text-xs text-content-secondary`}>
                      <div className="mb-pro-text text-content" title={product.category?.name??'—'}>
                        {product.category?.name ?? '—'}
                      </div>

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

                        {onStockAction && product.trackInventory && product.status==='ACTIVE' && <button type="button" className={actionClass} title={t('center.stockActions')} aria-label={`${t('center.stockActions')}: ${product.name}`} onClick={()=>onStockAction(product)}><Boxes size={16} aria-hidden="true"/></button>}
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

                        {canEdit && !product.isSystemProtected && onDelete && (
                          <button type="button" className={`${actionClass} text-danger`} disabled={deleting}
                            title={t('actions.delete')} aria-label={`${t('actions.delete')}: ${product.name}`} onClick={() => onDelete(product)}>
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        )}

                        {onSelect && (
                          <button
                            type="button"
                            onClick={() => onSelect(product)}
                            className="rounded-app-sm bg-brand-soft px-3 py-2 text-xs font-semibold text-brand"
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
