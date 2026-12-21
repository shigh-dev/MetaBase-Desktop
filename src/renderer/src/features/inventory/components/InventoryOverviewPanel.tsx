// src/renderer/src/features/inventory/components/InventoryOverviewPanel.tsx
import {
  Boxes,
  Trash2,
  Eye,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  PackagePlus,
  PackageMinus,
  RefreshCw,
  Search,
  X
} from 'lucide-react'
import { INVENTORY_OPENING_METHODS, parseOpeningQuantity } from '../../../../../shared/contracts/inventory-opening'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  INVENTORY_OVERVIEW_METHOD,
  isMatchingInventoryOverview
} from '../../../../../shared/contracts/inventory-overview'
import type {
  InventoryOverviewRequest,
  InventoryOverviewRow,
  OverviewFilter,
  OverviewScopeMode
} from '../../../../../shared/contracts/inventory-overview'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import {
  inventoryRpc,
  inventoryFormatScaled,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryOverviewPanelProps extends InventoryPanelProps {
  readonly canAddStock?: boolean
  readonly canDeleteStock?: boolean
  readonly onOpenStock?: (row: InventoryOverviewRow) => void
  readonly onCountProduct?: (row: InventoryOverviewRow) => void
}

const labels = {
  fa: {
    title: 'موجودی اجناس',
    search: 'نام یا کد جنس...',
    WAREHOUSE: 'گدام انتخابی',
    BRANCH: 'تمام گدام‌های شعبه',
    ALL: 'تمام اجناس قابل مشاهده',
    REGISTERED: 'دارای سابقه موجودی',
    UNREGISTERED: 'موجودی ثبت نشده',
    stocked: 'موجود',
    zero: 'ناموجود',
    held: 'غیرقابل استفاده',
    review: 'نیازمند بررسی',
    opening: 'ثبت موجودی',
    addStock: 'افزودن موجودی',
    count: 'شمارش',
    unit: 'واحد',
    damaged: 'آسیب‌دیده',
    quarantined: 'قرنطینه',
    inactive: 'غیرفعال',
    variants: 'مجموع انواع جنس',
    limited: 'فقط اجناس دارای سابقه موجودی نمایش داده می‌شوند.',
    branch: 'مجموع مانده‌های گدام‌های شعبه، شامل سوابق گدام‌های غیرفعال.',
    MISSING_PROJECTION: 'مانده موجودی ثبت نشده است.',
    LIMIT: 'جزئیات موجودی نیازمند بررسی است.',
    UNIT_MISMATCH: 'واحدهای موجودی متفاوت‌اند.',
    STALE: 'موجودی به‌روز نیست.',
    INCONSISTENT: 'مانده موجودی ناسازگار است.'
  },
  ps: {
    title: 'د توکو زېرمه',
    search: 'د جنس نوم یا کوډ...',
    WAREHOUSE: 'ټاکل شوی ګدام',
    BRANCH: 'د څانګې ټول ګدامونه',
    ALL: 'ټول د لیدلو وړ توکي',
    REGISTERED: 'د زېرمې سابقه لري',
    UNREGISTERED: 'زېرمه نه ده ثبت شوې',
    stocked: 'شته',
    zero: 'نشته',
    held: 'د کارولو وړ نه ده',
    review: 'کتنې ته اړتیا لري',
    opening: 'زېرمه ثبتول',
    addStock: 'زېرمه زیاتول',
    count: 'شمېرنه',
    unit: 'واحد',
    damaged: 'زیانمن',
    quarantined: 'قرنطین',
    inactive: 'غیرفعال',
    variants: 'د ډولونو مجموعه',
    limited: 'یوازې د زېرمې سابقه لرونکي توکي ښکاري.',
    branch: 'د څانګې د ګدامونو مجموعه، د غیرفعالو ګدامونو د سابقې په ګډون.',
    MISSING_PROJECTION: 'پاتې شونی نه دی ثبت شوی.',
    LIMIT: 'د زېرمې جزئیات کتنې ته اړتیا لري.',
    UNIT_MISMATCH: 'د زېرمې واحدونه توپیر لري.',
    STALE: 'زېرمه تازه نه ده.',
    INCONSISTENT: 'پاتې شونی ناسازګار دی.'
  },
  en: {
    title: 'Product inventory',
    search: 'Product name or code...',
    WAREHOUSE: 'Selected warehouse',
    BRANCH: 'All branch warehouses',
    ALL: 'All visible products',
    REGISTERED: 'With inventory history',
    UNREGISTERED: 'Stock not recorded',
    stocked: 'In stock',
    zero: 'Out of stock',
    held: 'Unavailable',
    review: 'Review needed',
    opening: 'Record stock',
    addStock: 'Add stock',
    count: 'Count',
    unit: 'Unit',
    damaged: 'Damaged',
    quarantined: 'Quarantined',
    inactive: 'Inactive',
    variants: 'Across variants',
    limited: 'Only products with stock history are shown.',
    branch: 'Branch warehouse balances, including inactive warehouse history.',
    MISSING_PROJECTION: 'Stock balance is missing.',
    LIMIT: 'Stock details require review.',
    UNIT_MISMATCH: 'Stock units differ.',
    STALE: 'Stock is not current.',
    INCONSISTENT: 'Stock balance is inconsistent.'
  }
} as const

function Content({
  identityKey,
  scope,
  canView,
  revision = 0,
  onOpenStock,
  canAddStock = false,
  canDeleteStock = false,
  onCountProduct
}: InventoryOverviewPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const lang = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const text = labels[lang]
  const resetText = {
    fa: ['حذف موجودی', 'تمام ورودی‌های اولیه مستقل این محصول در گدام انتخابی برای همیشه حذف شود؟', 'حذف انجام نشد. گردش، رزرو، دوره مالی و آخرین مانده را بررسی کنید.'],
    ps: ['زېرمه پاکول', 'په ټاکلي ګودام کې د دې توکي خپلواک لومړني ثبتونه د تل لپاره ړنګ شي؟', 'ثبت بدل شوی یا تړلی دی. زېرمه، رزرو او مالي دوره وګورئ.'],
    en: ['Reset stock', 'Permanently delete all isolated opening entries for this product in the selected warehouse?', 'No reset confirmed. Refresh and check movements, reservations and the accounting period.']
  }[lang]
  const reductionText = {
    fa: { title: 'کاهش موجودی', quantity: 'تعداد کسرشده', remaining: 'موجودی پس از کاهش', save: 'ثبت کاهش', error: 'کاهش تأیید نشد. مقدار و مانده را بررسی کنید؛ برای تکرار همان درخواست را ثبت کنید.' },
    ps: { title: 'زېرمه کمول', quantity: 'د کمولو شمېر', remaining: 'پاتې زېرمه', save: 'کمول ثبتول', error: 'کمول تایید نه شول. شمېر او زېرمه وګورئ؛ همدا غوښتنه بیا ثبت کړئ.' },
    en: { title: 'Reduce stock', quantity: 'Quantity to remove', remaining: 'Remaining stock', save: 'Confirm reduction', error: 'Reduction not confirmed. Check quantity and balance; retry the same request.' }
  }[lang]
  const [reduction, setReduction] = useState<{ row: InventoryOverviewRow; operationId: string; quantity: string } | null>(null)
  const [reductionError, setReductionError] = useState(false)
  const [reductionAttempted, setReductionAttempted] = useState(false)
  const lock = useRef(false)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState(false)
  const tenantId = identityKey.split(':')[0]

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

  const [detailId, setDetailId] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setQuery((old) =>
          old.search === search.trim()
            ? old
            : { ...old, search: search.trim(), page: 1 }
        ),
      250
    )

    return () => window.clearTimeout(timer)
  }, [search])

  const request: InventoryOverviewRequest | null =
    scope && canView ? { ...scope, ...query, pageSize: 25 } : null

  const state = useInventoryPage(
    identityKey,
    request,
    async (input) => {
      const value = await inventoryRpc<unknown>(
        INVENTORY_OVERVIEW_METHOD,
        input
      )

      if (!isMatchingInventoryOverview(value, input, tenantId)) {
        throw new Error('INVALID_RESPONSE')
      }

      return value
    },
    (row, input) =>
      row.tenantId === tenantId &&
      row.legalEntityId === input.legalEntityId &&
      row.branchId === input.branchId &&
      row.warehouseId ===
        (input.scopeMode === 'BRANCH' ? null : input.warehouseId),
    revision,
    true
  )

  const pages = Math.max(1, Math.ceil(state.total / 25))

  async function resetStock(row: InventoryOverviewRow) {
    if (!scope || !canDeleteStock || lock.current || scope.warehouseId !== row.warehouseId) return
    lock.current = true
    setResetting(true)
    setResetError(false)
    const request = { ...scope, productId: row.id }
    try {
      const preview = await inventoryRpc<{ productId: string; warehouseId: string; fingerprint: string;
        quantity: string; scale: number; performed: boolean }>(INVENTORY_OPENING_METHODS.RESET, { ...request, fingerprint: null })
      if (preview.performed !== false || preview.productId !== row.id || preview.warehouseId !== scope.warehouseId ||
        !/^[a-f0-9]{64}$/.test(preview.fingerprint) || (row.summary.state === 'CURRENT' &&
          (preview.quantity !== row.summary.onHand || preview.scale !== row.summary.scale))) throw new Error('STALE')
      const amount = inventoryFormatScaled(preview.quantity, preview.scale)
      if (!window.confirm(`${resetText[1]}\n${row.name} · ${row.code}\n${amount} ${row.unit?.name ?? ''}`)) return
      const result = await inventoryRpc<typeof preview>(INVENTORY_OPENING_METHODS.RESET, { ...request, fingerprint: preview.fingerprint })
      if (!result.performed || result.fingerprint !== preview.fingerprint) throw new Error('INVALID_RESPONSE')
      setDetailId(null)
    } catch { setResetError(true) }
    finally { lock.current = false; setResetting(false); state.refresh() }
  }

  const reductionSummary = reduction?.row.summary
  const reductionAmount = reduction && reductionSummary?.state === 'CURRENT'
    ? parseOpeningQuantity(reduction.quantity, reductionSummary.scale) : null
  const validReduction = reductionAmount !== null && reductionSummary?.state === 'CURRENT' &&
    BigInt(reductionAmount) <= BigInt(reductionSummary.available)
  async function reduceStock() {
    if (!scope || !canAddStock || !reduction || reductionSummary?.state !== 'CURRENT' || !validReduction ||
        lock.current || reduction.row.warehouseId !== scope.warehouseId) return
    lock.current = true
    setResetting(true)
    setReductionError(false)
    setReductionAttempted(true)
    try {
      const result = await inventoryRpc<{ performed: boolean; productId: string; operationId: string }>(
        INVENTORY_OPENING_METHODS.REDUCE, { ...scope, productId: reduction.row.id,
          operationId: reduction.operationId, quantity: reduction.quantity,
          expectedQuantity: reductionSummary.onHand, expectedScale: reductionSummary.scale })
      if (result.performed !== true || result.productId !== reduction.row.id || result.operationId !== reduction.operationId)
        throw new Error('INVALID_RESPONSE')
      setReduction(null)
      setReductionAttempted(false)
    } catch { setReductionError(true) }
    finally { lock.current = false; setResetting(false); state.refresh() }
  }

  const blocked =
    resetting || state.loading || !!state.error || query.search !== search.trim()

  const detail = state.items.find((row) => row.id === detailId)

  useEffect(() => {
    if (!state.loading && !state.error && query.page > pages) {
      setQuery((old) => ({ ...old, page: pages }))
    }
  }, [state.loading, state.error, query.page, pages])

  function change(next: Partial<typeof query>): void {
    setDetailId(null)
    setQuery((old) => ({ ...old, ...next }))
  }

  function amount(
    row: InventoryOverviewRow,
    key: 'onHand' | 'reserved' | 'available' | 'damaged' | 'quarantined'
  ): string {
    return row.summary.state === 'CURRENT'
      ? inventoryFormatScaled(row.summary[key], row.summary.scale)
      : '—'
  }

  function unit(row: InventoryOverviewRow): string {
    return row.unit
      ? (findPresetUnit(row.unit.code)?.names[lang] ?? row.unit.name)
      : '—'
  }

  function status(row: InventoryOverviewRow): string {
    return row.summary.state === 'UNREGISTERED'
      ? text.UNREGISTERED
      : row.summary.state !== 'CURRENT'
        ? text.review
        : row.summary.onHand === '0'
          ? text.zero
          : row.summary.available === '0'
            ? text.held
            : text.stocked
  }

  return (
    <section
      className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3 sm:p-4"
      aria-busy={state.loading}
    >
      {resetError && <p role="alert" className="text-sm text-danger">{resetText[2]}</p>}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
          <Boxes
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
          {reduction && reductionSummary?.state === 'CURRENT' && (
            <form className="rounded-app-md border border-line p-4 space-y-3" onSubmit={event => { event.preventDefault(); void reduceStock() }}>
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-semibold flex items-center gap-2"><PackageMinus size={18}/>{reductionText.title} · {reduction.row.name}</h3>
                <button type="button" className={inventoryUiButton} disabled={resetting} onClick={() => setReduction(null)}
                  aria-label={t('actions.close')}><X size={16}/></button>
              </header>
              <p className="text-sm">{t('fields.available')}: <bdi>{inventoryFormatScaled(reductionSummary.available, reductionSummary.scale)}</bdi></p>
              <label className="block text-sm">{reductionText.quantity}
                <input className={inventoryUiControl} value={reduction.quantity} inputMode="decimal" maxLength={48}
                  disabled={resetting || reductionAttempted} onChange={event => setReduction(old => old ? { ...old, quantity: event.target.value } : old)} />
              </label>
              {validReduction && reductionAmount !== null && <p className="text-sm">{reductionText.remaining}: <bdi>{
                inventoryFormatScaled((BigInt(reductionSummary.onHand) - BigInt(reductionAmount)).toString(), reductionSummary.scale)}</bdi></p>}
              {reductionError && <p role="alert" className="text-sm text-danger">{reductionText.error}</p>}
              <button type="submit" className={inventoryUiButton} disabled={resetting || !validReduction}>{reductionText.save}</button>
            </form>
          )}
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr]">
            <div className="relative">
              <Search
                aria-hidden="true"
                size={17}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-secondary"
              />
              <input
                type="search"
                className={`${inventoryUiControl} ps-9`}
                value={search}
                maxLength={120}
                aria-label={text.search}
                placeholder={text.search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setDetailId(null)
                }}
              />
            </div>

            <select
              className={inventoryUiControl}
              aria-label={text.title}
              value={query.scopeMode}
              onChange={(e) =>
                change({
                  scopeMode:
                    e.target.value === 'BRANCH' ? 'BRANCH' : 'WAREHOUSE',
                  page: 1
                })
              }
            >
              <option value="WAREHOUSE">{text.WAREHOUSE}</option>
              <option value="BRANCH">{text.BRANCH}</option>
            </select>

            <select
              className={inventoryUiControl}
              aria-label={t('filters.status')}
              value={query.filter}
              onChange={(e) => {
                const filter = (
                  ['ALL', 'REGISTERED', 'UNREGISTERED'] as const
                ).find((v) => v === e.target.value)

                if (filter) change({ filter, page: 1 })
              }}
            >
              {(['ALL', 'REGISTERED', 'UNREGISTERED'] as const).map((v) => (
                <option key={v} value={v}>
                  {text[v]}
                </option>
              ))}
            </select>
          </div>

          {query.scopeMode === 'BRANCH' && (
            <p className="text-xs text-content-secondary">{text.branch}</p>
          )}

          <div className="text-xs text-content-secondary" aria-live="polite">
            {state.loading && t('messages.loading')}
          </div>

          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {t(state.error)}
            </p>
          )}

          <div className="mb-table-scroll overflow-x-auto rounded-app-md border border-line">
            <table className="text-[13px] text-start w-full min-w-[720px]">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  {[
                    t('fields.product'),
                    text.unit,
                    t('fields.onHand'),
                    t('fields.reserved'),
                    t('fields.available'),
                    t('fields.status'),
                    ...(query.scopeMode === 'WAREHOUSE' &&
                    (onOpenStock || onCountProduct || canDeleteStock)
                      ? [t('fields.actions')]
                      : [])
                  ].map((v, i) => (
                    <th
                      key={i}
                      scope="col"
                      className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                    >
                      {v}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {state.items.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        disabled={blocked}
                        className="inline-flex items-center gap-2 text-start font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
                        aria-expanded={detailId === row.id}
                        onClick={() =>
                          setDetailId((old) => (old === row.id ? null : row.id))
                        }
                      >
                        <Eye size={15} aria-hidden="true" />
                        {row.name}
                      </button>
                      <bdi className="text-xs text-content-secondary">
                        {row.code}
                      </bdi>

                      {(row.hasVariants || row.productStatus !== 'ACTIVE') && (
                        <p className="text-xs text-content-secondary">
                          {[
                            row.hasVariants ? text.variants : '',
                            row.productStatus !== 'ACTIVE' ? text.inactive : ''
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-2">{unit(row)}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                      <bdi>{amount(row, 'onHand')}</bdi>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                      <bdi>{amount(row, 'reserved')}</bdi>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">
                      <bdi>{amount(row, 'available')}</bdi>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${row.summary.state === 'CURRENT' ? 'bg-brand-soft text-brand' : 'bg-surface-secondary text-content-secondary'}`}
                      >
                        {status(row)}
                      </span>
                    </td>

                    {query.scopeMode === 'WAREHOUSE' &&
                      (onOpenStock || onCountProduct || canDeleteStock) && (
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {canDeleteStock && row.warehouseId === scope.warehouseId && (
                              <button type="button" className={`${inventoryUiButton} text-danger`}
                                disabled={blocked}
                                title={resetText[0]} aria-label={`${resetText[0]} ${row.name}`}
                                onClick={() => void resetStock(row)}>
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            )}
                            {query.scopeMode === 'WAREHOUSE' &&
                              row.warehouseId === scope.warehouseId &&
                              row.productStatus === 'ACTIVE' &&
                              row.unit && (
                                <>
                                  {(row.summary.state === 'UNREGISTERED' ||
                                    (canAddStock && row.summary.state === 'CURRENT')) &&
                                    !row.hasVariants &&
                                    onOpenStock && (
                                      <button
                                        type="button"
                                        className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                                        disabled={blocked}
                                        onClick={() => onOpenStock(row)}
                                      >
                                        <PackagePlus
                                          size={16}
                                          aria-hidden="true"
                                        />
                                        {row.summary.state === 'CURRENT' ? text.addStock : text.opening}
                                      </button>
                                    )}

                                  {canAddStock && !row.hasVariants && row.summary.state === 'CURRENT' && row.summary.available !== '0' && (
                                    <button type="button" className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                                      disabled={blocked || reduction !== null} onClick={() => {
                                        setReductionError(false); setReductionAttempted(false)
                                        setReduction({ row, operationId: crypto.randomUUID(), quantity: '' })
                                      }}>
                                      <PackageMinus size={16} aria-hidden="true"/>{reductionText.title}
                                    </button>
                                  )}
                                  {row.summary.state === 'CURRENT' &&
                                    onCountProduct && (
                                      <button
                                        type="button"
                                        className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                                        disabled={blocked}
                                        onClick={() => onCountProduct(row)}
                                      >
                                        <ClipboardCheck
                                          size={16}
                                          aria-hidden="true"
                                        />
                                        {text.count}
                                      </button>
                                    )}
                                </>
                              )}
                          </div>
                        </td>
                      )}
                  </tr>
                ))}

                {!state.loading && !state.error && !state.items.length && (
                  <tr>
                    <td
                      colSpan={
                        query.scopeMode === 'WAREHOUSE' &&
                        (onOpenStock || onCountProduct || canDeleteStock)
                          ? 7
                          : 6
                      }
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
                disabled={blocked || query.page <= 1}
                onClick={() => change({ page: query.page - 1 })}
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
                {query.page}/{pages}
              </bdi>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={blocked || query.page >= pages}
                onClick={() => change({ page: query.page + 1 })}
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

          {detail && !blocked && (
            <section className="space-y-3 rounded-app-md border border-line p-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {detail.name} · <bdi>{detail.code}</bdi>
                </h3>

                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  onClick={() => setDetailId(null)}
                >
                  <X size={16} aria-hidden="true" />
                  {t('actions.close')}
                </button>
              </header>

              <p>
                {unit(detail)} · {status(detail)}
              </p>

              {detail.summary.state === 'CURRENT' && (
                <dl className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      [t('fields.onHand'), 'onHand'],
                      [t('fields.reserved'), 'reserved'],
                      [t('fields.available'), 'available'],
                      [text.damaged, 'damaged'],
                      [text.quarantined, 'quarantined']
                    ] as const
                  ).map(([label, key]) => (
                    <div key={key}>
                      <dt className="text-xs text-content-secondary">
                        {label}
                      </dt>
                      <dd className="font-medium">
                        <bdi>{amount(detail, key)}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {detail.summary.state === 'REVIEW' && detail.summary.reason && (
                <p role="status">{text[detail.summary.reason]}</p>
              )}
            </section>
          )}
        </>
      )}
    </section>
  )
}

export default function InventoryOverviewPanel(
  props: InventoryOverviewPanelProps
): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([props.identityKey, props.scope, props.canView])}
      {...props}
    />
  )
}
