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
  OverviewFilter
} from '../../../../../shared/contracts/inventory-overview'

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

interface Snapshot {
  readonly key: string
  readonly loadKey: string
  readonly result: InventoryOverviewResult | null
  readonly error: string | null
}

export default function InventoryOverviewPanel({
  identityKey,
  scope,
  canView,
  revision = 0
}: InventoryPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const labels = {
    fa: {
      title: 'موجودی اجناس',
      search: 'جستجوی نام یا کد جنس...',
      unit: 'واحد',

      ALL: 'تمام اجناس',
      REGISTERED: 'دارای سابقه موجودی',
      UNREGISTERED: 'موجودی ثبت‌نشده',

      available: 'قابل تخصیص (ثبت‌شده)',
      missing: 'ثبت‌نشده',
      zero: 'ناموجود',
      held: 'غیرقابل تخصیص',
      stocked: 'موجود',
      review: 'نیازمند بررسی',

      variants: 'جمع انواع جنس',
      inactive: 'جنس غیرفعال',

      pageRows: 'وضعیت ردیف‌های این صفحه',
      total: 'تعداد اجناس مطابق فیلتر',
      detail: 'جزئیات فنی مانده‌ها',

      help: 'اعداد، جمع مانده‌های ثبت‌شده در گدام انتخابی هستند؛ تضمین فروش یا جایگزین بررسی دفتر گردش نیستند.',

      limited:
        'مجوز مشاهده فهرست اجناس ندارید؛ فقط اجناس دارای سابقه در این گدام نمایش داده می‌شوند.',

      refreshing: 'در حال تازه‌سازی...',

      MISSING_PROJECTION: 'گردش ثبت شده اما مانده وجود ندارد.',

      LIMIT: 'تعداد ردیف‌های مانده زیاد است؛ جزئیات را بررسی کنید.',

      UNIT_MISMATCH: 'واحدهای متفاوت؛ جمع‌زدن بدون تبدیل معتبر مجاز نیست.',

      STALE: 'مانده‌ها به‌روز نیستند.',

      INCONSISTENT: 'مانده یا شمار گردش ناسازگار است.'
    },

    ps: {
      title: 'د توکو زېرمه',
      search: 'د جنس نوم یا کوډ ولټوئ...',
      unit: 'واحد',

      ALL: 'ټول توکي',
      REGISTERED: 'د زېرمې سابقه لري',
      UNREGISTERED: 'زېرمه نه ده ثبت شوې',

      available: 'د تخصیص وړ (ثبت شوې)',
      missing: 'نه ده ثبت شوې',
      zero: 'نشته',
      held: 'د تخصیص وړ نه ده',
      stocked: 'شته',
      review: 'کتنې ته اړتیا لري',

      variants: 'د ډولونو مجموعه',
      inactive: 'غیرفعال جنس',

      pageRows: 'د دې پاڼې د کرښو حالت',
      total: 'له فلټر سره برابر توکي',
      detail: 'د پاتې شونو تخنیکي جزئیات',

      help: 'شمېرې د ټاکلي ګدام ثبت شوې پاتې شونې دي؛ د پلور تضمین یا د حرکتونو د پلټنې بدیل نه دي.',

      limited: 'د توکو د لېست اجازه نشته؛ یوازې د دې ګدام سابقه لرونکي توکي ښکاري.',

      refreshing: 'تازه کېږي...',

      MISSING_PROJECTION: 'حرکت ثبت شوی خو پاتې شونی نشته.',

      LIMIT: 'د پاتې شونو کرښې ډېرې دي؛ جزئیات وګورئ.',

      UNIT_MISMATCH: 'بېلابېل واحدونه؛ له معتبر بدلون پرته جمع نه شي کېدای.',

      STALE: 'پاتې شوني تازه نه دي.',

      INCONSISTENT: 'پاتې شوني یا د حرکتونو شمېر ناسازګار دی.'
    },

    en: {
      title: 'Product inventory',
      search: 'Search by product name or code...',
      unit: 'Unit',

      ALL: 'All products',
      REGISTERED: 'With inventory history',
      UNREGISTERED: 'Inventory not recorded',

      available: 'Recorded available',
      missing: 'Not recorded',
      zero: 'Out of stock',
      held: 'Unavailable',
      stocked: 'In stock',
      review: 'Review needed',

      variants: 'Across variants',
      inactive: 'Inactive product',

      pageRows: 'Rows on this page',
      total: 'Matching products',
      detail: 'Technical balance details',

      help: 'Quantities summarize recorded balances for this warehouse. They are not a sale authorization or a full ledger audit.',

      limited:
        'Catalog viewing is not permitted; only products with history in this warehouse are shown.',

      refreshing: 'Refreshing...',

      MISSING_PROJECTION: 'Movements exist but no balance is recorded.',

      LIMIT: 'Too many balance rows; inspect details.',

      UNIT_MISMATCH: 'Different units cannot be added without a valid conversion.',

      STALE: 'Balances are not current.',

      INCONSISTENT: 'Balance values or movement counts are inconsistent.'
    }
  }[language]

  const [search, setSearch] = useState('')

  const [query, setQuery] = useState<{
    search: string
    page: number
    filter: OverviewFilter
  }>({
    search: '',
    page: 1,
    filter: 'ALL'
  })

  const [generation, setGeneration] = useState(0)

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)

  const [details, setDetails] = useState(false)

  const tenantId = identityKey.split(':')[0]

  const request: InventoryOverviewRequest | null =
    canView && scope
      ? {
          ...scope,
          ...query,
          pageSize: 25
        }
      : null

  const payload = request ? JSON.stringify(request) : null

  const key = JSON.stringify([identityKey, payload])

  const loadKey = JSON.stringify([key, revision, generation])

  const current = useRef(loadKey)
  current.current = loadKey

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setQuery((old) =>
          old.search === search.trim()
            ? old
            : {
                ...old,
                search: search.trim(),
                page: 1
              }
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
      .then((value) => {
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
          setQuery((old) => ({
            ...old,
            page: last
          }))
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

  const error = pending ? null : (state?.error ?? null)

  const rows = result?.items ?? []

  const pages = Math.max(1, result?.totalPages ?? 1)

  const blocked = pending || !!error || query.search !== search.trim()

  function status(row: InventoryOverviewRow): string {
    const summary = row.summary

    if (summary.state === 'UNREGISTERED') {
      return labels.missing
    }

    if (summary.state === 'REVIEW') {
      return labels.review
    }

    return summary.onHand === '0'
      ? labels.zero
      : summary.available === '0'
        ? labels.held
        : labels.stocked
  }

  function amount(row: InventoryOverviewRow, field: 'onHand' | 'reserved' | 'available'): string {
    return row.summary.state === 'CURRENT'
      ? inventoryFormatScaled(row.summary[field], row.summary.scale)
      : '—'
  }

  function refresh(): void {
    setGeneration((old) => old + 1)
  }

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
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1">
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
                aria-label={labels.search}
                placeholder={labels.search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <select
              className={`${inventoryUiControl} max-w-64`}
              aria-label={t('filters.status')}
              value={query.filter}
              onChange={(event) => {
                const filter = OVERVIEW_FILTERS.find((item) => item === event.target.value)

                if (filter) {
                  setQuery((old) => ({
                    ...old,
                    filter,
                    page: 1
                  }))
                }
              }}
            >
              {OVERVIEW_FILTERS.map((filter) => (
                <option key={filter} value={filter}>
                  {labels[filter]}
                </option>
              ))}
            </select>
          </div>

          {result && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line p-3">
                <p className="text-xs text-content-secondary">{labels.total}</p>

                <p className="mt-1 text-2xl font-semibold tabular-nums">{result.total}</p>
              </div>

              <div className="rounded-xl border border-line p-3">
                <p className="text-xs text-content-secondary">
                  {labels.missing} · {labels.pageRows}
                </p>

                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  {rows.filter((row) => row.summary.state === 'UNREGISTERED').length}
                </p>
              </div>

              <div className="rounded-xl border border-line p-3">
                <p className="text-xs text-content-secondary">
                  {labels.review} · {labels.pageRows}
                </p>

                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  {rows.filter((row) => row.summary.state === 'REVIEW').length}
                </p>
              </div>
            </div>
          )}

          {result && !result.catalogIncluded && (
            <p className="text-xs text-content-secondary">{labels.limited}</p>
          )}

          <div className="min-h-5 text-xs text-content-secondary" aria-live="polite">
            {pending && (result ? labels.refreshing : t('messages.loading'))}
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm text-danger"
            >
              {t(error, {
                defaultValue: t('errors.INTERNAL_ERROR')
              })}

              <button type="button" className={inventoryUiButton} onClick={refresh}>
                {t('actions.refresh')}
              </button>
            </div>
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
                    t('fields.status')
                  ].map((name, index) => (
                    <th key={index} scope="col" className="p-3 text-start">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-surface-secondary/40">
                    <td className="min-w-40 p-3">
                      <p className="font-semibold">{row.name}</p>

                      <bdi className="block text-xs text-content-secondary">{row.code}</bdi>

                      {row.hasVariants && (
                        <p className="mt-1 text-xs text-content-secondary">{labels.variants}</p>
                      )}

                      {row.productStatus !== 'ACTIVE' && (
                        <p className="mt-1 text-xs text-content-secondary">{labels.inactive}</p>
                      )}
                    </td>

                    <td className="p-3">
                      {row.unit
                        ? (findPresetUnit(row.unit.code)?.names[language] ?? row.unit.name)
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
                        className={`rounded-full px-2 py-1 text-xs ${
                          row.summary.state === 'REVIEW'
                            ? 'text-danger bg-surface-secondary'
                            : 'bg-surface-secondary text-content'
                        }`}
                      >
                        {status(row)}
                      </span>

                      {row.summary.state === 'REVIEW' && row.summary.reason && (
                        <p className="mt-2 max-w-52 text-xs leading-5 text-content-secondary">
                          {labels[row.summary.reason]}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}

                {!pending && !error && rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-content-secondary">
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
                ? t('pagination.total', {
                    total: result.total
                  })
                : '—'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || query.page <= 1}
                onClick={() =>
                  setQuery((old) => ({
                    ...old,
                    page: old.page - 1
                  }))
                }
              >
                {t('actions.previous')}
              </button>

              <span>
                {query.page} / {pages}
              </span>

              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || query.page >= pages}
                onClick={() =>
                  setQuery((old) => ({
                    ...old,
                    page: old.page + 1
                  }))
                }
              >
                {t('actions.next')}
              </button>
            </div>
          </footer>

          <p className="text-xs leading-6 text-content-secondary">{labels.help}</p>

          <button
            type="button"
            className={inventoryUiButton}
            aria-expanded={details}
            onClick={() => setDetails((old) => !old)}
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
    </section>
  )
}
