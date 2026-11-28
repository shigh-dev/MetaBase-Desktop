// src/renderer/src/features/inventory/components/InventoryMovementsPanel.tsx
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
  inventoryFormatScaled,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryMovementsPanelProps extends InventoryPanelProps {
  readonly onSelect?: (record: StockMovementRecord) => void
}

type Direction = 'ALL' | 'IN' | 'OUT'

const copy = {
  fa: {
    title: 'گردش موجودی کالا',
    search: 'جستجوی نام یا کد جنس...',
    direction: 'جهت گردش',
    ALL: 'همه',
    IN: 'ورود',
    OUT: 'خروج',
    from: 'از تاریخ ثبت',
    through: 'تا تاریخ ثبت',
    posted: 'تاریخ ثبت',
    occurred: 'تاریخ انجام',
    unit: 'واحد',
    details: 'جزئیات فنی',
    source: 'نوع سند',
    pageIn: 'ورودهای همین صفحه',
    pageOut: 'خروج‌های همین صفحه',
    help: 'تاریخچه گدام انتخابی؛ فیلتر تاریخ براساس زمان ثبت در دفتر موجودی است. مقادیر با واحد اصلی همان گردش نمایش داده می‌شوند.',
    invalidDate: 'بازه تاریخ معتبر نیست.',
    variant: 'نوع جنس'
  },

  ps: {
    title: 'د زېرمې حرکتونه',
    search: 'د جنس نوم یا کوډ ولټوئ...',
    direction: 'د حرکت لوری',
    ALL: 'ټول',
    IN: 'ننوتل',
    OUT: 'وتل',
    from: 'د ثبت له نېټې',
    through: 'د ثبت تر نېټې',
    posted: 'د ثبت نېټه',
    occurred: 'د ترسره کېدو نېټه',
    unit: 'واحد',
    details: 'تخنیکي جزئیات',
    source: 'د سند ډول',
    pageIn: 'د همدې پاڼې ننوتل',
    pageOut: 'د همدې پاڼې وتل',
    help: 'د ټاکلي ګدام سابقه؛ د نېټې فلټر د زېرمې په دفتر کې د ثبت پر وخت ولاړ دی. مقدار د حرکت په خپل واحد ښودل کېږي.',
    invalidDate: 'د نېټو محدوده سمه نه ده.',
    variant: 'د جنس ډول'
  },

  en: {
    title: 'Inventory movement history',
    search: 'Search by product name or code...',
    direction: 'Direction',
    ALL: 'All',
    IN: 'Inbound',
    OUT: 'Outbound',
    from: 'Posted from',
    through: 'Posted through',
    posted: 'Posted at',
    occurred: 'Occurred at',
    unit: 'Unit',
    details: 'Technical details',
    source: 'Document type',
    pageIn: 'Inbound entries on this page',
    pageOut: 'Outbound entries on this page',
    help: 'History of the selected warehouse. Date filters use ledger posting time. Quantities retain the original movement unit.',
    invalidDate: 'Invalid date range.',
    variant: 'Variant'
  }
} as const

function dayBoundary(value: string, end: boolean): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }

  const date = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}`)

  if (!Number.isFinite(date.getTime())) {
    return null
  }

  const local =
    `${String(date.getFullYear()).padStart(4, '0')}-` +
    `${String(date.getMonth() + 1).padStart(2, '0')}-` +
    `${String(date.getDate()).padStart(2, '0')}`

  return local === value ? date.toISOString() : null
}

function matchesMovement(row: StockMovementRecord, query: StockMovementListRequest): boolean {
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
    !(display.variantName === null || isInventoryText(display.variantName, 300)) ||
    !(display.unitCode === null || isInventoryText(display.unitCode, 64, true)) ||
    !(display.unitName === null || isInventoryText(display.unitName, 300, true))
  ) {
    return false
  }

  const delta = BigInt(row.quantityDeltaScaled)
  const base = BigInt(row.baseQuantityDeltaScaled)

  return (
    delta !== 0n &&
    base !== 0n &&
    delta > 0n === base > 0n &&
    (!query.productId || row.productId === query.productId) &&
    (!query.productVariantId || row.productVariantId === query.productVariantId) &&
    (!query.movementType || row.movementType === query.movementType) &&
    (!query.sourceType || row.sourceType === query.sourceType) &&
    (!query.direction || (query.direction === 'IN' ? base > 0n : base < 0n)) &&
    (!query.from || Date.parse(row.postedAt) >= Date.parse(query.from)) &&
    (!query.through || Date.parse(row.postedAt) <= Date.parse(query.through))
  )
}

export default function InventoryMovementsPanel(
  props: InventoryMovementsPanelProps
): React.JSX.Element {
  return (
    <MovementHistory
      key={JSON.stringify([props.identityKey, props.scope, props.canView])}
      {...props}
    />
  )
}

function MovementHistory({
  identityKey,
  scope,
  canView,
  revision = 0,
  onSelect
}: InventoryMovementsPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const labels = copy[language]

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [direction, setDirection] = useState<Direction>('ALL')

  const [movementType, setMovementType] = useState<StockMovementType | 'ALL'>('ALL')

  const [sourceType, setSourceType] = useState<StockMovementSourceType | 'ALL'>('ALL')

  const [from, setFrom] = useState('')
  const [through, setThrough] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const fromIso = from ? dayBoundary(from, false) : null
  const throughIso = through ? dayBoundary(through, true) : null

  const validDate =
    (!from || fromIso !== null) &&
    (!through || throughIso !== null) &&
    (!fromIso || !throughIso || Date.parse(fromIso) <= Date.parse(throughIso))

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim())
      setPage(1)
      setSelectedId(null)
    }, 250)

    return () => window.clearTimeout(timer)
  }, [search])

  const request = useMemo<StockMovementListRequest | null>(() => {
    if (!scope || !canView || !validDate) {
      return null
    }

    const query: StockMovementListRequest = {
      ...scope,
      page,
      pageSize: 25,

      ...(term ? { search: term } : {}),

      ...(direction !== 'ALL' ? { direction } : {}),

      ...(movementType !== 'ALL' ? { movementType } : {}),

      ...(sourceType !== 'ALL' ? { sourceType } : {}),

      ...(fromIso ? { from: fromIso } : {}),

      ...(throughIso ? { through: throughIso } : {})
    }

    return isStockMovementListRequest(query) ? query : null
  }, [
    scope,
    canView,
    validDate,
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

  const blocked = state.loading || !!state.error || !request || term !== search.trim()

  const selected = selectedId ? (state.items.find((row) => row.id === selectedId) ?? null) : null

  const inbound = state.items.filter((row) => !row.baseQuantityDeltaScaled.startsWith('-')).length

  const outbound = state.items.length - inbound

  const unitName = (row: StockMovementRecord) =>
    findPresetUnit(row.display?.unitCode)?.names[language] ?? row.display?.unitName ?? '—'

  const localDate = (value: string) =>
    new Date(value).toLocaleString(
      language === 'en' ? 'en-GB' : language === 'ps' ? 'ps-AF' : 'fa-AF'
    )

  function resetPage(): void {
    setPage(1)
    setSelectedId(null)
  }

  useEffect(() => {
    if (request && !state.loading && !state.error && page > pages) {
      setPage(pages)
      setSelectedId(null)
    }
  }, [request, state.loading, state.error, page, pages])

  return (
    <section
      className="space-y-4 rounded-2xl border border-line bg-surface p-4"
      aria-busy={state.loading}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{labels.title}</h2>

        <button
          type="button"
          className={inventoryUiButton}
          disabled={!request || state.loading}
          onClick={state.refresh}
        >
          {t('actions.refresh')}
        </button>
      </header>

      {!scope ? (
        <p role="status">{t('messages.selectWarehouse')}</p>
      ) : !canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <label className="text-sm">
              {labels.search}

              <input
                type="search"
                className={inventoryUiControl}
                value={search}
                maxLength={120}
                placeholder={labels.search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setSelectedId(null)
                }}
              />
            </label>

            <label className="text-sm">
              {labels.direction}

              <select
                className={inventoryUiControl}
                value={direction}
                onChange={(event) => {
                  const value = event.target.value

                  if (value === 'ALL' || value === 'IN' || value === 'OUT') {
                    setDirection(value)
                    resetPage()
                  }
                }}
              >
                <option value="ALL">{labels.ALL}</option>
                <option value="IN">{labels.IN}</option>
                <option value="OUT">{labels.OUT}</option>
              </select>
            </label>

            <label className="text-sm">
              {t('filters.movementType')}

              <select
                className={inventoryUiControl}
                value={movementType}
                onChange={(event) => {
                  const value = STOCK_MOVEMENT_TYPES.find((type) => type === event.target.value)

                  setMovementType(value ?? 'ALL')
                  resetPage()
                }}
              >
                <option value="ALL">{labels.ALL}</option>

                {STOCK_MOVEMENT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`movementTypes.${value}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm">
              {labels.source}

              <select
                className={inventoryUiControl}
                value={sourceType}
                onChange={(event) => {
                  const value = STOCK_MOVEMENT_SOURCE_TYPES.find(
                    (type) => type === event.target.value
                  )

                  setSourceType(value ?? 'ALL')
                  resetPage()
                }}
              >
                <option value="ALL">{labels.ALL}</option>

                {STOCK_MOVEMENT_SOURCE_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`sourceTypes.${value}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm">
              {labels.from}

              <input
                type="date"
                className={inventoryUiControl}
                value={from}
                max={through || undefined}
                onChange={(event) => {
                  setFrom(event.target.value)
                  resetPage()
                }}
              />
            </label>

            <label className="text-sm">
              {labels.through}

              <input
                type="date"
                className={inventoryUiControl}
                value={through}
                min={from || undefined}
                onChange={(event) => {
                  setThrough(event.target.value)
                  resetPage()
                }}
              />
            </label>
          </div>

          {!validDate && (
            <p role="alert" className="text-danger text-sm">
              {labels.invalidDate}
            </p>
          )}

          {validDate && !request && (
            <p role="alert" className="text-danger text-sm">
              {t('errors.invalidForm')}
            </p>
          )}

          <div className="flex flex-wrap gap-4 rounded-lg bg-surface-secondary/40 p-3 text-sm">
            <span>{t('pagination.total', { total: state.total })}</span>

            <span>
              {labels.pageIn}: <bdi>{inbound}</bdi>
            </span>

            <span>
              {labels.pageOut}: <bdi>{outbound}</bdi>
            </span>
          </div>

          <div className="min-h-5 text-xs text-content-secondary" aria-live="polite">
            {state.loading && t('messages.loading')}
          </div>

          {state.error && (
            <p role="alert" className="text-danger">
              {t(state.error)}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-surface-secondary">
                <tr>
                  {[
                    t('fields.product'),
                    labels.direction,
                    t('fields.type'),
                    labels.source,
                    t('fields.quantity'),
                    labels.posted,
                    t('fields.actions')
                  ].map((label, index) => (
                    <th key={index} scope="col" className="p-3 text-start">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {state.items.map((row) => {
                  const outgoing = row.baseQuantityDeltaScaled.startsWith('-')

                  return (
                    <tr key={row.id} className="hover:bg-surface-secondary/40">
                      <td className="p-3">
                        <p className="font-semibold">{row.display?.productName ?? '—'}</p>

                        <bdi className="block text-xs text-content-secondary">
                          {row.display?.productCode ?? '—'}
                        </bdi>

                        {row.display?.variantName && (
                          <p className="text-xs text-content-secondary">
                            {row.display.variantName}
                          </p>
                        )}
                      </td>

                      <td className="p-3">
                        <span
                          className={`rounded-full bg-surface-secondary px-2 py-1 text-xs ${
                            outgoing ? 'text-danger' : 'text-content'
                          }`}
                        >
                          {outgoing ? labels.OUT : labels.IN}
                        </span>
                      </td>

                      <td className="p-3">{t(`movementTypes.${row.movementType}`)}</td>

                      <td className="p-3">{t(`sourceTypes.${row.sourceType}`)}</td>

                      <td className="p-3">
                        <bdi className="font-semibold tabular-nums">
                          {outgoing ? '' : '+'}
                          {inventoryFormatScaled(row.quantityDeltaScaled, row.quantityScale)}
                        </bdi>{' '}
                        <span className="text-xs text-content-secondary">{unitName(row)}</span>
                      </td>

                      <td className="p-3">{localDate(row.postedAt)}</td>

                      <td className="p-3">
                        <button
                          type="button"
                          className={inventoryUiButton}
                          disabled={blocked}
                          aria-pressed={selectedId === row.id}
                          onClick={() => {
                            setSelectedId(row.id)
                            onSelect?.(row)
                          }}
                        >
                          {t('actions.view')}
                        </button>
                      </td>
                    </tr>
                  )
                })}

                {request && !state.loading && !state.error && state.items.length === 0 && (
                  <tr>
                    <td className="p-6 text-center" colSpan={7}>
                      {t('messages.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-xs text-content-secondary">{labels.help}</p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || page <= 1}
                onClick={() => {
                  setPage((value) => value - 1)
                  setSelectedId(null)
                }}
              >
                {t('actions.previous')}
              </button>

              <span>
                {page} / {pages}
              </span>

              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || page >= pages}
                onClick={() => {
                  setPage((value) => value + 1)
                  setSelectedId(null)
                }}
              >
                {t('actions.next')}
              </button>
            </div>
          </footer>

          {selected && !blocked && (
            <section className="space-y-3 rounded-xl border border-line bg-surface-secondary p-4">
              <header className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">{selected.display?.productName ?? '—'}</h3>

                <button
                  type="button"
                  className={inventoryUiButton}
                  onClick={() => setSelectedId(null)}
                >
                  {t('actions.close')}
                </button>
              </header>

              <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
                {[
                  [labels.variant, selected.display?.variantName ?? '—'],
                  [t('fields.type'), t(`movementTypes.${selected.movementType}`)],
                  [labels.source, t(`sourceTypes.${selected.sourceType}`)],
                  [
                    t('fields.quantity'),
                    `${inventoryFormatScaled(
                      selected.quantityDeltaScaled,
                      selected.quantityScale
                    )} ${unitName(selected)}`
                  ],
                  [labels.posted, localDate(selected.postedAt)],
                  [labels.occurred, localDate(selected.occurredAt)]
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-content-secondary">{label}</dt>
                    <dd>
                      <bdi>{value}</bdi>
                    </dd>
                  </div>
                ))}
              </dl>

              <details>
                <summary className="cursor-pointer text-sm">{labels.details}</summary>

                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  {[
                    [t('fields.identifier'), selected.id],
                    [t('fields.source'), selected.sourceDocumentId],
                    [t('fields.lineKey'), selected.sourceLineKey],
                    [t('fields.productId'), selected.productId],
                    [t('fields.variantId'), selected.productVariantId],
                    [t('fields.unitId'), selected.unitId]
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-content-secondary">{label}</dt>

                      <dd className="break-all font-mono" dir="ltr">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            </section>
          )}
        </>
      )}
    </section>
  )
}
