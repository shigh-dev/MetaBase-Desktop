import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/inventory/components/InventoryMovementsPanel.tsx
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  X
} from 'lucide-react'

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  isInventoryScale,
  isInventorySignedInt64,
  isInventoryTimestamp,
  isInventoryText,
  isInventoryRecord
} from '../../../../../shared/contracts/inventory-validation'
import {
  STOCK_MOVEMENT_TYPES,
  STOCK_MOVEMENT_SOURCE_TYPES,
  isStockMovementListRequest
} from '../../../../../shared/contracts/stock-movements'
import type {
  StockMovementRecord,
  StockMovementListRequest,
  StockMovementType,
  StockMovementSourceType
} from '../../../../../shared/contracts/stock-movements'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import {
  inventoryApi,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryMovementsPanelProps extends InventoryPanelProps {
  readonly productId?: string
  readonly onSelect?: (record: StockMovementRecord) => void
}

type Direction = 'ALL' | 'IN' | 'OUT'

const labels = {
  fa: {
    title: 'گردش کالا',
    search: 'نام یا کد جنس...',
    direction: 'جهت گردش',
    ALL: 'همه',
    IN: 'ورود',
    OUT: 'خروج',
    from: 'از تاریخ ثبت',
    through: 'تا تاریخ ثبت',
    posted: 'تاریخ ثبت',
    occurred: 'تاریخ انجام',
    source: 'نوع سند',
    more: 'فیلترهای بیشتر',
    clear: 'پاک کردن فیلترها',
    invalidDate: 'بازه تاریخ معتبر نیست.',
    variant: 'نوع جنس'
  },
  ps: {
    title: 'د توکو حرکتونه',
    search: 'د جنس نوم یا کوډ...',
    direction: 'د حرکت لوری',
    ALL: 'ټول',
    IN: 'ننوتل',
    OUT: 'وتل',
    from: 'د ثبت له نېټې',
    through: 'د ثبت تر نېټې',
    posted: 'د ثبت نېټه',
    occurred: 'د ترسره کېدو نېټه',
    source: 'د سند ډول',
    more: 'نور فلټرونه',
    clear: 'فلټرونه پاکول',
    invalidDate: 'د نېټو محدوده سمه نه ده.',
    variant: 'د جنس ډول'
  },
  en: {
    title: 'Stock movements',
    search: 'Product name or code...',
    direction: 'Direction',
    ALL: 'All',
    IN: 'Inbound',
    OUT: 'Outbound',
    from: 'Posted from',
    through: 'Posted through',
    posted: 'Posted at',
    occurred: 'Occurred at',
    source: 'Document type',
    more: 'More filters',
    clear: 'Clear filters',
    invalidDate: 'Invalid date range.',
    variant: 'Variant'
  }
} as const

function dayBoundary(value: string, end: boolean): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null

  const date = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}`)

  if (!Number.isFinite(date.getTime())) return null

  const local =
    `${String(date.getFullYear()).padStart(4, '0')}-` +
    `${String(date.getMonth() + 1).padStart(2, '0')}-` +
    `${String(date.getDate()).padStart(2, '0')}`

  return local === value ? date.toISOString() : null
}

function matchesMovement(
  row: StockMovementRecord,
  query: StockMovementListRequest
): boolean {
  const display = row.display

  if (
    row.legalEntityId !== query.legalEntityId ||
    row.branchId !== query.branchId ||
    row.warehouseId !== query.warehouseId ||
    !STOCK_MOVEMENT_TYPES.includes(row.movementType) ||
    !STOCK_MOVEMENT_SOURCE_TYPES.includes(row.sourceType) ||
    !isInventorySignedInt64(row.quantityDeltaScaled) ||
    !isInventorySignedInt64(row.baseQuantityDeltaScaled) ||
    !isInventoryScale(row.quantityScale) ||
    !isInventoryTimestamp(row.postedAt) ||
    !isInventoryTimestamp(row.occurredAt) ||
    !isInventoryRecord(display) ||
    !isInventoryText(display.productName, 300, true) ||
    !isInventoryText(display.productCode, 64, true) ||
    !(
      display.variantName === null || isInventoryText(display.variantName, 300)
    ) ||
    !(
      display.unitCode === null || isInventoryText(display.unitCode, 64, true)
    ) ||
    !(display.unitName === null || isInventoryText(display.unitName, 300, true))
  )
    return false

  const delta = BigInt(row.quantityDeltaScaled)
  const base = BigInt(row.baseQuantityDeltaScaled)

  return (
    delta !== 0n &&
    base !== 0n &&
    delta > 0n === base > 0n &&
    (!query.productId || row.productId === query.productId) &&
    (!query.productVariantId ||
      row.productVariantId === query.productVariantId) &&
    (!query.movementType || row.movementType === query.movementType) &&
    (!query.sourceType || row.sourceType === query.sourceType) &&
    (!query.direction || (query.direction === 'IN' ? base > 0n : base < 0n)) &&
    (!query.from || Date.parse(row.postedAt) >= Date.parse(query.from)) &&
    (!query.through || Date.parse(row.postedAt) <= Date.parse(query.through))
  )
}

function Content({
  identityKey,
  scope,
  canView,
  revision = 0,
  productId,
  onSelect
}: InventoryMovementsPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const lang = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const text = labels[lang]

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [direction, setDirection] = useState<Direction>('ALL')

  const [movementType, setMovementType] = useState<StockMovementType | 'ALL'>(
    'ALL'
  )

  const [sourceType, setSourceType] = useState<StockMovementSourceType | 'ALL'>(
    'ALL'
  )

  const [from, setFrom] = useState('')
  const [through, setThrough] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const fromIso = from ? dayBoundary(from, false) : null
  const throughIso = through ? dayBoundary(through, true) : null

  const validDate =
    (!from || fromIso !== null) &&
    (!through || throughIso !== null) &&
    (!fromIso || !throughIso || Date.parse(fromIso) <= Date.parse(throughIso))

  function reset(): void {
    setPage(1)
    setSelectedId(null)
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim())
      setPage(1)
      setSelectedId(null)
    }, 250)

    return () => window.clearTimeout(timer)
  }, [search])

  const request = useMemo<StockMovementListRequest | null>(() => {
    if (!scope || !canView || !validDate) return null

    const input: StockMovementListRequest = {
      ...scope,
      page,
      pageSize: 25,
      ...(productId ? { productId } : {}),
      ...(term ? { search: term } : {}),
      ...(direction !== 'ALL' ? { direction } : {}),
      ...(movementType !== 'ALL' ? { movementType } : {}),
      ...(sourceType !== 'ALL' ? { sourceType } : {}),
      ...(fromIso ? { from: fromIso } : {}),
      ...(throughIso ? { through: throughIso } : {})
    }

    return isStockMovementListRequest(input) ? input : null
  }, [
    scope,
    canView,
    validDate,
    productId,
    page,
    term,
    direction,
    movementType,
    sourceType,
    fromIso,
    throughIso
  ])

  const state = useInventoryPage(
    identityKey,
    request,
    inventoryApi.movements,
    matchesMovement,
    revision,
    true
  )

  const pages = Math.max(1, Math.ceil(state.total / 25))

  const blocked =
    state.loading || !!state.error || !request || term !== search.trim()

  useEffect(() => {
    if (request && !state.loading && !state.error && page > pages) {
      setPage(pages)
      setSelectedId(null)
    }
  }, [request, state.loading, state.error, page, pages])

  const selected = state.items.find((row) => row.id === selectedId)

  const unit = (row: StockMovementRecord) =>
    findPresetUnit(row.display?.unitCode)?.names[lang] ??
    row.display?.unitName ??
    '—'

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(
        lang === 'en' ? 'en-GB' : lang === 'ps' ? 'ps-AF' : 'fa-AF',
        { dateStyle: 'short', timeStyle: 'medium' }
      ),
    [lang]
  )
  const date = (value: string) => {
    const parsed = new Date(value)
    return Number.isFinite(parsed.getTime())
      ? dateFormatter.format(parsed)
      : '—'
  }

  const quantity = (row: StockMovementRecord) =>
    `${row.baseQuantityDeltaScaled.startsWith('-') ? '' : '+'}${formatDisplayScaled(
      row.quantityDeltaScaled,
      row.quantityScale
    )} ${unit(row)}`

  return (
    <section
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
      aria-busy={state.loading}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
          <ArrowLeftRight
            size={20}
            aria-hidden="true"
            className="text-content-secondary"
          />
          {text.title}
        </h2>

        <button
          type="button"
          className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
          disabled={!request || state.loading}
          onClick={state.refresh}
          aria-label={t('actions.refresh')}
          title={t('actions.refresh')}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </header>

      {!canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : !scope ? (
        <p>{t('messages.selectWarehouse')}</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
            <div className="relative">
              <Search
                aria-hidden="true"
                size={17}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-secondary"
              />
              <input
                type="search"
                className={`${inventoryUiControl} ps-9`}
                maxLength={120}
                value={search}
                aria-label={text.search}
                placeholder={text.search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setSelectedId(null)
                }}
              />
            </div>

            <select
              className={inventoryUiControl}
              aria-label={text.direction}
              value={direction}
              onChange={(e) => {
                const next = (['ALL', 'IN', 'OUT'] as const).find(
                  (v) => v === e.target.value
                )

                if (next) {
                  setDirection(next)
                  reset()
                }
              }}
            >
              {(['ALL', 'IN', 'OUT'] as const).map((v) => (
                <option key={v} value={v}>
                  {text[v]}
                </option>
              ))}
            </select>
          </div>

          <details className="rounded-app-sm border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium">
              {text.more}
              {from || through || movementType !== 'ALL' || sourceType !== 'ALL'
                ? ' · ✓'
                : ''}
            </summary>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className="text-sm">
                {text.from}
                <input
                  type="date"
                  className={inventoryUiControl}
                  value={from}
                  max={through || undefined}
                  onChange={(e) => {
                    setFrom(e.target.value)
                    reset()
                  }}
                />
              </label>

              <label className="text-sm">
                {text.through}
                <input
                  type="date"
                  className={inventoryUiControl}
                  value={through}
                  min={from || undefined}
                  onChange={(e) => {
                    setThrough(e.target.value)
                    reset()
                  }}
                />
              </label>

              <label className="text-sm">
                {t('filters.movementType')}
                <select
                  className={inventoryUiControl}
                  value={movementType}
                  onChange={(e) => {
                    setMovementType(
                      STOCK_MOVEMENT_TYPES.find((v) => v === e.target.value) ??
                        'ALL'
                    )
                    reset()
                  }}
                >
                  <option value="ALL">{text.ALL}</option>
                  {STOCK_MOVEMENT_TYPES.map((v) => (
                    <option key={v} value={v}>
                      {t(`movementTypes.${v}`)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm">
                {text.source}
                <select
                  className={inventoryUiControl}
                  value={sourceType}
                  onChange={(e) => {
                    setSourceType(
                      STOCK_MOVEMENT_SOURCE_TYPES.find(
                        (v) => v === e.target.value
                      ) ?? 'ALL'
                    )
                    reset()
                  }}
                >
                  <option value="ALL">{text.ALL}</option>
                  {STOCK_MOVEMENT_SOURCE_TYPES.map((v) => (
                    <option key={v} value={v}>
                      {t(`sourceTypes.${v}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              className={`${inventoryUiButton} mt-3 inline-flex items-center justify-center gap-2`}
              onClick={() => {
                setFrom('')
                setThrough('')
                setMovementType('ALL')
                setSourceType('ALL')
                reset()
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              {text.clear}
            </button>
          </details>

          {!validDate && (
            <p role="alert" className="text-danger">
              {text.invalidDate}
            </p>
          )}

          {validDate && !request && (
            <p role="alert">{t('errors.invalidForm')}</p>
          )}

          <div aria-live="polite" className="text-xs text-content-secondary">
            {state.loading && t('messages.loading')}
          </div>

          {state.error && (
            <p role="alert" className="text-danger">
              {t(state.error)}
            </p>
          )}

          <div className="mb-pro-table-scroll rounded-app-md border border-line">
            <table className="mb-pro-table text-start w-full min-w-[640px]" data-density="compact">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  {[
                    t('fields.product'),
                    text.direction,
                    t('fields.type'),
                    t('fields.quantity'),
                    text.posted,
                    t('fields.actions')
                  ].map((v, i) => (
                    <th
                      key={i}
                      scope="col"
                      data-align={v===t('fields.quantity')?'end':undefined}
                      className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                    >
                      {v}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {state.items.map((row) => (
                  <tr key={row.id} data-selected={selectedId===row.id}>
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.display?.productName}</p>
                      <bdi className="text-xs text-content-secondary">
                        {row.display?.productCode}
                      </bdi>
                      {row.display?.variantName && (
                        <p className="text-xs">{row.display.variantName}</p>
                      )}
                    </td>

                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2 py-1 text-xs font-medium">
                        {row.baseQuantityDeltaScaled.startsWith('-') ? (
                          <ArrowUpRight size={14} aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft size={14} aria-hidden="true" />
                        )}
                        {row.baseQuantityDeltaScaled.startsWith('-')
                          ? text.OUT
                          : text.IN}
                      </span>
                    </td>

                    <td className="px-3 py-2">
                      {t(`movementTypes.${row.movementType}`)}
                    </td>

                    <td className="mb-pro-number px-3 py-1.5 font-medium" data-numeric="true">
                      <bdi>{quantity(row)}</bdi>
                    </td>

                    <td className="px-3 py-2">{date(row.postedAt)}</td>

                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                        disabled={blocked}
                        onClick={() => {
                          setSelectedId(row.id)
                          onSelect?.(row)
                        }}
                        aria-label={t('actions.view')}
                        title={t('actions.view')}
                      >
                        <Eye size={16} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}

                {request &&
                  !state.loading &&
                  !state.error &&
                  !state.items.length && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-3 py-2 text-center text-sm text-content-secondary"
                      >
                        {t('messages.empty')}
                      </td>
                    </tr>
                  )}
              </tbody>
            </table>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{t('pagination.total', { total: state.total })}</span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={blocked || page <= 1}
                onClick={() => {
                  setPage(page - 1)
                  setSelectedId(null)
                }}
                aria-label={t('actions.previous')}
                title={t('actions.previous')}
              >
                <ChevronLeft
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>

              <bdi>
                {page}/{pages}
              </bdi>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={blocked || page >= pages}
                onClick={() => {
                  setPage(page + 1)
                  setSelectedId(null)
                }}
                aria-label={t('actions.next')}
                title={t('actions.next')}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>
            </div>
          </footer>

          {selected && !blocked && (
            <section className="space-y-3 rounded-app-md border border-line p-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {selected.display?.productName} ·{' '}
                  <bdi>{selected.display?.productCode}</bdi>
                </h3>

                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  onClick={() => setSelectedId(null)}
                >
                  <X size={16} aria-hidden="true" />
                  {t('actions.close')}
                </button>
              </header>

              <dl className="grid gap-3 sm:grid-cols-3">
                {[
                  [text.variant, selected.display?.variantName ?? '—'],
                  [text.source, t(`sourceTypes.${selected.sourceType}`)],
                  [
                    t('fields.type'),
                    t(`movementTypes.${selected.movementType}`)
                  ],
                  [t('fields.quantity'), quantity(selected)],
                  [text.posted, date(selected.postedAt)],
                  [text.occurred, date(selected.occurredAt)]
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-content-secondary">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </>
      )}
    </section>
  )
}

export default function InventoryMovementsPanel(
  props: InventoryMovementsPanelProps
): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([props.identityKey, props.scope, props.canView, props.productId])}
      {...props}
    />
  )
}
