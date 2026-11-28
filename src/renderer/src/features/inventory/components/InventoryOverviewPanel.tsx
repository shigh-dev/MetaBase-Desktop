
// src/renderer/src/features/inventory/components/InventoryOverviewPanel.tsx
import { useEffect, useRef, useState } from 'react'
import { Boxes, RefreshCw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  INVENTORY_OVERVIEW_METHOD,
  OVERVIEW_FILTERS,
  isMatchingInventoryOverview
} from '../../../../../shared/contracts/inventory-overview'
import type {
  InventoryOverviewRequest,
  InventoryOverviewResult,
  InventoryOverviewRow,
  OverviewFilter,
  OverviewScopeMode
} from '../../../../../shared/contracts/inventory-overview'
import { normalizeMoneyDigits } from '../../../../../shared/contracts/money-input'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import {
  inventoryRpc,
  inventoryErrorKey,
  inventoryFormatScaled,
  inventoryUiButton,
  inventoryUiControl
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'
import InventoryBalancesPanel from './InventoryBalancesPanel'

type PageStatus =
  | 'ALL'
  | 'STOCKED'
  | 'ZERO'
  | 'HELD'
  | 'LOW'
  | 'UNREGISTERED'
  | 'REVIEW'

const pageStatuses: readonly PageStatus[] = [
  'ALL',
  'STOCKED',
  'ZERO',
  'HELD',
  'LOW',
  'UNREGISTERED',
  'REVIEW'
]

type Threshold = {
  amount: bigint
  scale: number
}

function parseThreshold(raw: string): Threshold | null {
  const text = normalizeMoneyDigits(raw.trim()).replace(/٫/g, '.')

  if (!/^\d{1,19}(?:\.\d{1,18})?$/.test(text)) return null

  const [whole, fraction = ''] = text.split('.')
  const amount = BigInt(whole + fraction)

  return amount > 0n
    ? { amount, scale: fraction.length }
    : null
}

function classify(
  row: InventoryOverviewRow,
  unitId: string,
  threshold: Threshold | null
): Exclude<PageStatus, 'ALL'> {
  const summary = row.summary

  if (summary.state === 'UNREGISTERED') return 'UNREGISTERED'
  if (summary.state === 'REVIEW') return 'REVIEW'
  if (summary.state !== 'CURRENT') return 'REVIEW'
  if (summary.onHand === '0') return 'ZERO'
  if (summary.available === '0') return 'HELD'

  if (threshold && row.unit?.id === unitId) {
    const scale = Math.max(summary.scale, threshold.scale)

    const available =
      BigInt(summary.available) *
      10n ** BigInt(scale - summary.scale)

    const limit =
      threshold.amount *
      10n ** BigInt(scale - threshold.scale)

    if (available <= limit) return 'LOW'
  }

  return 'STOCKED'
}

interface Snapshot {
  readonly key: string
  readonly loadKey: string
  readonly result: InventoryOverviewResult | null
  readonly error: string | null
}

export interface InventoryOverviewPanelProps extends InventoryPanelProps {
  readonly onOpenStock?: (row: InventoryOverviewRow) => void
  readonly onCountProduct?: (row: InventoryOverviewRow) => void
}

const copy = {
  fa: {
    title: 'موجودی اجناس',
    opening: 'ثبت موجودی',
    count: 'شمارش',
    search: 'جستجوی نام یا کد جنس...',
    unit: 'واحد',
    scope: 'محدوده موجودی',
    WAREHOUSE: 'گدام انتخابی',
    BRANCH: 'تمام گدام‌های این شعبه',
    ALL: 'تمام اجناس',
    REGISTERED: 'دارای سابقه موجودی',
    UNREGISTERED: 'ثبت‌نشده',
    STOCKED: 'موجود',
    ZERO: 'ناموجود',
    HELD: 'غیرقابل تخصیص',
    LOW: 'کمتر یا برابر حد مقایسه',
    REVIEW: 'نیازمند بررسی',
    pageFilter: 'فیلتر وضعیت همین صفحه',
    pageRows: 'وضعیت همین صفحه',
    total: 'تعداد اجناس مطابق جستجو',
    threshold: 'حد مقایسه موجودی قابل استفاده (اختیاری)',
    chooseUnit: 'انتخاب واحد مقایسه',
    thresholdHint:
      'حد مقایسه فقط برای همین صفحه و واحد انتخابی است؛ حد سفارش مجدد ذخیره نمی‌شود.',
    available: 'قابل استفاده ثبت‌شده',
    variants: 'جمع انواع جنس',
    inactive: 'جنس غیرفعال',
    detail: 'جزئیات فنی مانده‌ها',
    help:
      'اعداد، مانده‌های ثبت‌شده هستند؛ تضمین فروش یا جایگزین بررسی دفتر گردش نیستند.',
    branchHelp:
      'جمع مانده‌های تمام گدام‌های این شعبه، شامل سوابق گدام‌های غیرفعال است. ثبت و شمارش در این نما مجاز نیست.',
    limited:
      'بدون مجوز فهرست اجناس، فقط اجناس دارای سابقه در محدوده انتخابی نمایش داده می‌شوند.',
    refreshing: 'در حال تازه‌سازی...',
    MISSING_PROJECTION: 'گردش ثبت شده اما مانده وجود ندارد.',
    LIMIT: 'تعداد ردیف‌های مانده زیاد است؛ جزئیات را بررسی کنید.',
    UNIT_MISMATCH: 'واحدهای متفاوت؛ جمع‌زدن بدون تبدیل معتبر مجاز نیست.',
    STALE: 'مانده‌ها به‌روز نیستند.',
    INCONSISTENT: 'مانده یا شمار گردش ناسازگار است.'
  },

  ps: {
    title: 'د توکو زېرمه',
    opening: 'زېرمه ثبتول',
    count: 'شمېرنه',
    search: 'د جنس نوم یا کوډ ولټوئ...',
    unit: 'واحد',
    scope: 'د زېرمې محدوده',
    WAREHOUSE: 'ټاکل شوی ګدام',
    BRANCH: 'د دې څانګې ټول ګدامونه',
    ALL: 'ټول توکي',
    REGISTERED: 'د زېرمې سابقه لري',
    UNREGISTERED: 'نه ده ثبت شوې',
    STOCKED: 'شته',
    ZERO: 'نشته',
    HELD: 'د تخصیص وړ نه ده',
    LOW: 'د پرتله کولو له حد سره برابر یا کم',
    REVIEW: 'کتنې ته اړتیا لري',
    pageFilter: 'د همدې پاڼې د حالت فلټر',
    pageRows: 'د همدې پاڼې حالت',
    total: 'له لټون سره برابر توکي',
    threshold: 'د کارېدونکې زېرمې د پرتله کولو حد (اختیاري)',
    chooseUnit: 'د پرتله کولو واحد وټاکئ',
    thresholdHint:
      'حد یوازې د همدې پاڼې او ټاکلي واحد لپاره دی؛ د بیا فرمایش حد نه ثبتېږي.',
    available: 'ثبت شوې کارېدونکې زېرمه',
    variants: 'د ډولونو مجموعه',
    inactive: 'غیرفعال جنس',
    detail: 'د پاتې شونو تخنیکي جزئیات',
    help:
      'شمېرې ثبت شوې پاتې شونې دي؛ د پلور تضمین یا د حرکتونو د پلټنې بدیل نه دي.',
    branchHelp:
      'د دې څانګې د ټولو ګدامونو پاتې شونې، د غیرفعالو ګدامونو د سابقې په ګډون؛ دلته ثبت او شمېرنه نشي کېدای.',
    limited:
      'د توکو د لېست له اجازې پرته یوازې د ټاکلې محدودې سابقه لرونکي توکي ښکاري.',
    refreshing: 'تازه کېږي...',
    MISSING_PROJECTION: 'حرکت ثبت شوی خو پاتې شونی نشته.',
    LIMIT: 'د پاتې شونو کرښې ډېرې دي؛ جزئیات وګورئ.',
    UNIT_MISMATCH: 'بېلابېل واحدونه؛ له معتبر بدلون پرته جمع نه شي کېدای.',
    STALE: 'پاتې شوني تازه نه دي.',
    INCONSISTENT: 'پاتې شوني یا د حرکتونو شمېر ناسازګار دی.'
  },

  en: {
    title: 'Product inventory',
    opening: 'Record stock',
    count: 'Count',
    search: 'Search by product name or code...',
    unit: 'Unit',
    scope: 'Inventory scope',
    WAREHOUSE: 'Selected warehouse',
    BRANCH: 'All warehouses in this branch',
    ALL: 'All products',
    REGISTERED: 'With inventory history',
    UNREGISTERED: 'Not recorded',
    STOCKED: 'In stock',
    ZERO: 'Out of stock',
    HELD: 'Unavailable',
    LOW: 'At or below comparison limit',
    REVIEW: 'Review needed',
    pageFilter: 'Status filter on this page',
    pageRows: 'Status on this page',
    total: 'Matching products',
    threshold: 'Available-stock comparison limit (optional)',
    chooseUnit: 'Select comparison unit',
    thresholdHint:
      'The comparison applies only to this page and selected unit; it does not save a reorder level.',
    available: 'Recorded available',
    variants: 'Across variants',
    inactive: 'Inactive product',
    detail: 'Technical balance details',
    help:
      'Quantities summarize recorded balances. They are not a sale authorization or full ledger audit.',
    branchHelp:
      'Recorded balances across this branch, including inactive warehouses with history. Stock entry and counting are disabled in this view.',
    limited:
      'Without catalog viewing permission, only products with history in the selected scope are shown.',
    refreshing: 'Refreshing...',
    MISSING_PROJECTION: 'Movements exist but no balance is recorded.',
    LIMIT: 'Too many balance rows; inspect details.',
    UNIT_MISMATCH: 'Different units cannot be added without a valid conversion.',
    STALE: 'Balances are not current.',
    INCONSISTENT: 'Balance values or movement counts are inconsistent.'
  }
} as const

export default function InventoryOverviewPanel({
  identityKey,
  scope,
  canView,
  revision = 0,
  onOpenStock,
  onCountProduct
}: InventoryOverviewPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const labels = copy[language]

  const [search, setSearch] = useState('')

  const [query, setQuery] = useState<{
    search: string
    page: number
    filter: OverviewFilter
    scopeMode: OverviewScopeMode
  }>({
    search: '',
    page: 1,
    filter: 'ALL',
    scopeMode: 'WAREHOUSE'
  })

  const [generation, setGeneration] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [details, setDetails] = useState(false)
  const [statusFilter, setStatusFilter] = useState<PageStatus>('ALL')
  const [unitId, setUnitId] = useState('')
  const [rawThreshold, setRawThreshold] = useState('')

  const tenantId = identityKey.split(':')[0]

  const request: InventoryOverviewRequest | null =
    canView && scope
      ? { ...scope, ...query, pageSize: 25 }
      : null

  const payload = request ? JSON.stringify(request) : null
  const key = JSON.stringify([identityKey, payload])
  const loadKey = JSON.stringify([key, revision, generation])

  const current = useRef(loadKey)
  current.current = loadKey

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setQuery(old =>
          old.search === search.trim()
            ? old
            : { ...old, search: search.trim(), page: 1 }
        ),
      250
    )

    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (payload === null) return

    let cancelled = false

    const input = JSON.parse(payload) as InventoryOverviewRequest

    void inventoryRpc<unknown>(INVENTORY_OVERVIEW_METHOD, input)
      .then(value => {
        if (cancelled || current.current !== loadKey) return

        if (!isMatchingInventoryOverview(value, input, tenantId)) {
          throw new Error('INVALID_RESPONSE')
        }

        setSnapshot({
          key,
          loadKey,
          result: value,
          error: null
        })

        const last = Math.max(1, value.totalPages)

        if (input.page > last) {
          setQuery(old => ({ ...old, page: last }))
        }
      })
      .catch((error: unknown) => {
        if (!cancelled && current.current === loadKey) {
          setSnapshot({
            key,
            loadKey,
            result: null,
            error: inventoryErrorKey(error)
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [key, loadKey, payload, tenantId])

  const state = request && snapshot?.key === key ? snapshot : null
  const result = state?.result ?? null
  const pending = request !== null && state?.loadKey !== loadKey
  const error = pending ? null : state?.error ?? null
  const rows = result?.items ?? []
  const pages = Math.max(1, result?.totalPages ?? 1)

  const blocked = pending || !!error || query.search !== search.trim()
  const branchMode = query.scopeMode === 'BRANCH'
  const actions = !branchMode && !!(onOpenStock || onCountProduct)

  const units = new Map<
    string,
    { id: string; code: string; name: string }
  >()

  for (const row of rows) {
    if (row.unit) units.set(row.unit.id, row.unit)
  }

  const activeUnit = units.has(unitId) ? unitId : ''
  const threshold = activeUnit ? parseThreshold(rawThreshold) : null

  const tagged = rows.map(row => ({
    row,
    status: classify(row, activeUnit, threshold)
  }))

  const shown = tagged.filter(
    item => statusFilter === 'ALL' || item.status === statusFilter
  )

  const refresh = () => setGeneration(old => old + 1)

  const amount = (
    row: InventoryOverviewRow,
    field: 'onHand' | 'reserved' | 'available'
  ) =>
    row.summary.state === 'CURRENT'
      ? inventoryFormatScaled(row.summary[field], row.summary.scale)
      : '—'

  return (
    <section
      className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5"
      aria-busy={pending}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Boxes size={21} aria-hidden="true" />
          {labels.title}
        </h2>

        <button
          type="button"
          className={inventoryUiButton}
          disabled={!request || pending}
          onClick={refresh}
        >
          <RefreshCw
            size={15}
            className={`me-2 inline ${pending ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {t('actions.refresh')}
        </button>
      </header>

      {!canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : !scope ? (
        <p role="status">{t('messages.selectWarehouse')}</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-sm">
              {labels.scope}
              <select
                className={inventoryUiControl}
                value={query.scopeMode}
                onChange={event => {
                  const mode = event.target.value

                  if (mode !== 'WAREHOUSE' && mode !== 'BRANCH') return

                  setQuery(old => ({
                    ...old,
                    scopeMode: mode,
                    page: 1
                  }))

                  setDetails(false)
                  setStatusFilter('ALL')
                }}
              >
                <option value="WAREHOUSE">{labels.WAREHOUSE}</option>
                <option value="BRANCH">{labels.BRANCH}</option>
              </select>
            </label>

            <label className="text-sm">
              {labels.search}
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute start-3 top-3 text-content-secondary"
                  aria-hidden="true"
                />

                <input
                  type="search"
                  className={`${inventoryUiControl} ps-10`}
                  maxLength={120}
                  value={search}
                  placeholder={labels.search}
                  onChange={event => {
                    setSearch(event.target.value)
                    setStatusFilter('ALL')
                  }}
                />
              </div>
            </label>

            <label className="text-sm">
              {t('filters.status')}

              <select
                className={inventoryUiControl}
                value={query.filter}
                onChange={event => {
                  const filter = OVERVIEW_FILTERS.find(
                    item => item === event.target.value
                  )

                  if (filter) {
                    setQuery(old => ({ ...old, filter, page: 1 }))
                    setStatusFilter('ALL')
                  }
                }}
              >
                {OVERVIEW_FILTERS.map(filter => (
                  <option key={filter} value={filter}>
                    {labels[filter]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {branchMode && (
            <p className="text-xs leading-6 text-content-secondary">
              {labels.branchHelp}
            </p>
          )}

          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-sm">
              {labels.pageFilter}

              <select
                className={inventoryUiControl}
                value={statusFilter}
                onChange={event => {
                  const value = pageStatuses.find(
                    item => item === event.target.value
                  )

                  if (value) setStatusFilter(value)
                }}
              >
                {pageStatuses.map(value => (
                  <option
                    key={value}
                    value={value}
                    disabled={value === 'LOW' && !threshold}
                  >
                    {labels[value]}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm">
              {labels.chooseUnit}

              <select
                className={inventoryUiControl}
                value={activeUnit}
                onChange={event => {
                  setUnitId(event.target.value)

                  if (statusFilter === 'LOW') {
                    setStatusFilter('ALL')
                  }
                }}
              >
                <option value="">—</option>

                {[...units.values()].map(unit => (
                  <option key={unit.id} value={unit.id}>
                    {findPresetUnit(unit.code)?.names[language] ?? unit.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm">
              {labels.threshold}

              <input
                className={inventoryUiControl}
                inputMode="decimal"
                maxLength={38}
                dir="ltr"
                disabled={!activeUnit}
                value={rawThreshold}
                aria-invalid={
                  !!activeUnit && !!rawThreshold.trim() && !threshold
                }
                onChange={event => {
                  setRawThreshold(event.target.value)

                  if (statusFilter === 'LOW') {
                    setStatusFilter('ALL')
                  }
                }}
              />
            </label>
          </div>

          <p className="text-xs text-content-secondary">
            {labels.thresholdHint}
          </p>

          {result && (
            <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg bg-surface-secondary/40 p-3 text-sm">
              <span>
                {labels.total}:{' '}
                <bdi className="font-semibold">{result.total}</bdi>
              </span>

              <span>{labels.pageRows}:</span>

              {pageStatuses
                .filter(
                  value => value !== 'ALL' && (value !== 'LOW' || threshold)
                )
                .map(value => (
                  <span key={value}>
                    {labels[value]}{' '}
                    <bdi className="font-semibold">
                      {tagged.filter(item => item.status === value).length}
                    </bdi>
                  </span>
                ))}
            </div>
          )}

          {result && !result.catalogIncluded && (
            <p className="text-xs text-content-secondary">
              {labels.limited}
            </p>
          )}

          <div
            className="min-h-5 text-xs text-content-secondary"
            aria-live="polite"
          >
            {pending &&
              (result ? labels.refreshing : t('messages.loading'))}
          </div>

          {error && (
            <p role="alert" className="text-danger text-sm">
              {t(error, { defaultValue: t('errors.INTERNAL_ERROR') })}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-surface-secondary text-xs text-content-secondary">
                <tr>
                  {[
                    t('fields.product'),
                    labels.unit,
                    t('fields.onHand'),
                    t('fields.reserved'),
                    labels.available,
                    t('fields.status'),
                    ...(actions ? [t('fields.actions')] : [])
                  ].map((name, index) => (
                    <th key={index} scope="col" className="p-3 text-start">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {shown.map(({ row, status }) => (
                  <tr
                    key={row.id}
                    className="align-top hover:bg-surface-secondary/40"
                  >
                    <td className="min-w-40 p-3">
                      <p className="font-semibold">{row.name}</p>

                      <bdi className="block text-xs text-content-secondary">
                        {row.code}
                      </bdi>

                      {row.hasVariants && (
                        <p className="mt-1 text-xs text-content-secondary">
                          {labels.variants}
                        </p>
                      )}

                      {row.productStatus !== 'ACTIVE' && (
                        <p className="mt-1 text-xs text-content-secondary">
                          {labels.inactive}
                        </p>
                      )}
                    </td>

                    <td className="p-3">
                      {row.unit
                        ? findPresetUnit(row.unit.code)?.names[language] ??
                          row.unit.name
                        : '—'}
                    </td>

                    <td className="p-3 tabular-nums">
                      <bdi>{amount(row, 'onHand')}</bdi>
                    </td>

                    <td className="p-3 tabular-nums">
                      <bdi>{amount(row, 'reserved')}</bdi>
                    </td>

                    <td className="p-3 font-semibold tabular-nums">
                      <bdi>{amount(row, 'available')}</bdi>
                    </td>

                    <td className="p-3">
                      <span
                        className={`rounded-full bg-surface-secondary px-2 py-1 text-xs ${
                          status === 'REVIEW' ||
                          status === 'ZERO' ||
                          status === 'LOW'
                            ? 'text-danger'
                            : 'text-content'
                        }`}
                      >
                        {labels[status]}
                      </span>

                      {row.summary.state === 'REVIEW' &&
                        row.summary.reason && (
                          <p className="mt-2 max-w-52 text-xs leading-5 text-content-secondary">
                            {labels[row.summary.reason]}
                          </p>
                        )}
                    </td>

                    {actions && (
                      <td className="p-3">
                        {row.warehouseId === scope.warehouseId &&
                          row.productStatus === 'ACTIVE' &&
                          row.unit &&
                          !row.hasVariants &&
                          row.summary.state === 'UNREGISTERED' &&
                          onOpenStock && (
                            <button
                              type="button"
                              className={inventoryUiButton}
                              disabled={blocked}
                              onClick={() => onOpenStock(row)}
                            >
                              {labels.opening}
                            </button>
                          )}

                        {row.warehouseId === scope.warehouseId &&
                          row.productStatus === 'ACTIVE' &&
                          row.summary.state === 'CURRENT' &&
                          onCountProduct && (
                            <button
                              type="button"
                              className={inventoryUiButton}
                              disabled={blocked}
                              onClick={() => onCountProduct(row)}
                            >
                              {labels.count}
                            </button>
                          )}
                      </td>
                    )}
                  </tr>
                ))}

                {!pending && !error && shown.length === 0 && (
                  <tr>
                    <td
                      colSpan={actions ? 7 : 6}
                      className="p-8 text-center text-content-secondary"
                    >
                      {t('messages.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-content-secondary">
            <span>
              {result
                ? t('pagination.total', { total: result.total })
                : '—'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || query.page <= 1}
                onClick={() => {
                  setQuery(old => ({ ...old, page: old.page - 1 }))
                  setStatusFilter('ALL')
                }}
              >
                {t('actions.previous')}
              </button>

              <span>{query.page} / {pages}</span>

              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || query.page >= pages}
                onClick={() => {
                  setQuery(old => ({ ...old, page: old.page + 1 }))
                  setStatusFilter('ALL')
                }}
              >
                {t('actions.next')}
              </button>
            </div>
          </footer>

          <p className="text-xs leading-6 text-content-secondary">
            {labels.help}
          </p>

          {!branchMode && (
            <>
              <button
                type="button"
                className={inventoryUiButton}
                aria-expanded={details}
                onClick={() => setDetails(old => !old)}
              >
                {labels.detail}
              </button>

              {details && (
                <InventoryBalancesPanel
                  identityKey={identityKey}
                  scope={scope}
                  canView={canView}
                  revision={revision + generation}
                />
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
