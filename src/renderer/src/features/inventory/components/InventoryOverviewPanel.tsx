
// src/renderer/src/features/inventory/components/InventoryOverviewPanel.tsx
import { useEffect, useState } from 'react'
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
  onCountProduct
}: InventoryOverviewPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const lang = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const text = labels[lang]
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
        setQuery(old =>
          old.search === search.trim()
            ? old
            : { ...old, search: search.trim(), page: 1 }
        ),
      250
    )

    return () => window.clearTimeout(timer)
  }, [search])

  const request: InventoryOverviewRequest | null =
    scope && canView
      ? { ...scope, ...query, pageSize: 25 }
      : null

  const state = useInventoryPage(
    identityKey,
    request,
    async input => {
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
      row.warehouseId === (
        input.scopeMode === 'BRANCH'
          ? null
          : input.warehouseId
      ),
    revision,
    true
  )

  const pages = Math.max(1, Math.ceil(state.total / 25))

  const blocked =
    state.loading ||
    !!state.error ||
    query.search !== search.trim()

  const detail = state.items.find(row => row.id === detailId)

  useEffect(() => {
    if (!state.loading && !state.error && query.page > pages) {
      setQuery(old => ({ ...old, page: pages }))
    }
  }, [state.loading, state.error, query.page, pages])

  function change(next: Partial<typeof query>): void {
    setDetailId(null)
    setQuery(old => ({ ...old, ...next }))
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
      ? findPresetUnit(row.unit.code)?.names[lang] ?? row.unit.name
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
      className="space-y-4 rounded-2xl border border-line bg-surface p-4"
      aria-busy={state.loading}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{text.title}</h2>

        <button
          type="button"
          className={inventoryUiButton}
          disabled={!request || state.loading}
          onClick={state.refresh}
        >
          {t('actions.refresh')}
        </button>
      </header>

      {!canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : !scope ? (
        <p>{t('messages.selectWarehouse')}</p>
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr]">
            <input
              type="search"
              className={inventoryUiControl}
              value={search}
              maxLength={120}
              aria-label={text.search}
              placeholder={text.search}
              onChange={e => {
                setSearch(e.target.value)
                setDetailId(null)
              }}
            />

            <select
              className={inventoryUiControl}
              aria-label={text.title}
              value={query.scopeMode}
              onChange={e =>
                change({
                  scopeMode:
                    e.target.value === 'BRANCH'
                      ? 'BRANCH'
                      : 'WAREHOUSE',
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
              onChange={e => {
                const filter = (
                  ['ALL', 'REGISTERED', 'UNREGISTERED'] as const
                ).find(v => v === e.target.value)

                if (filter) change({ filter, page: 1 })
              }}
            >
              {(['ALL', 'REGISTERED', 'UNREGISTERED'] as const).map(v => (
                <option key={v} value={v}>{text[v]}</option>
              ))}
            </select>
          </div>

          {query.scopeMode === 'BRANCH' && (
            <p className="text-xs text-content-secondary">
              {text.branch}
            </p>
          )}

          <div
            className="min-h-5 text-xs text-content-secondary"
            aria-live="polite"
          >
            {state.loading && t('messages.loading')}
          </div>

          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {t(state.error)}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-surface-secondary">
                <tr>
                  {[
                    t('fields.product'),
                    text.unit,
                    t('fields.onHand'),
                    t('fields.reserved'),
                    t('fields.available'),
                    t('fields.status'),
                    t('fields.actions')
                  ].map((v, i) => (
                    <th key={i} scope="col" className="p-3 text-start">
                      {v}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {state.items.map(row => (
                  <tr key={row.id} className="align-top">
                    <td className="p-3">
                      <p className="font-medium">{row.name}</p>
                      <bdi className="text-xs text-content-secondary">
                        {row.code}
                      </bdi>

                      {(row.hasVariants ||
                        row.productStatus !== 'ACTIVE') && (
                        <p className="text-xs text-content-secondary">
                          {[
                            row.hasVariants ? text.variants : '',
                            row.productStatus !== 'ACTIVE'
                              ? text.inactive
                              : ''
                          ].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>

                    <td className="p-3">{unit(row)}</td>
                    <td className="p-3"><bdi>{amount(row, 'onHand')}</bdi></td>
                    <td className="p-3"><bdi>{amount(row, 'reserved')}</bdi></td>
                    <td className="p-3 font-semibold">
                      <bdi>{amount(row, 'available')}</bdi>
                    </td>
                    <td className="p-3">{status(row)}</td>

                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          className={inventoryUiButton}
                          disabled={blocked}
                          aria-expanded={detailId === row.id}
                          onClick={() =>
                            setDetailId(old => old === row.id ? null : row.id)
                          }
                        >
                          {t('actions.view')}
                        </button>

                        {query.scopeMode === 'WAREHOUSE' &&
                          row.warehouseId === scope.warehouseId &&
                          row.productStatus === 'ACTIVE' &&
                          row.unit && (
                            <>
                              {row.summary.state === 'UNREGISTERED' &&
                                !row.hasVariants &&
                                onOpenStock && (
                                  <button
                                    type="button"
                                    className={inventoryUiButton}
                                    disabled={blocked}
                                    onClick={() => onOpenStock(row)}
                                  >
                                    {text.opening}
                                  </button>
                                )}

                              {row.summary.state === 'CURRENT' &&
                                onCountProduct && (
                                  <button
                                    type="button"
                                    className={inventoryUiButton}
                                    disabled={blocked}
                                    onClick={() => onCountProduct(row)}
                                  >
                                    {text.count}
                                  </button>
                                )}
                            </>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}

                {!state.loading && !state.error && !state.items.length && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center">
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
                className={inventoryUiButton}
                disabled={blocked || query.page <= 1}
                onClick={() => change({ page: query.page - 1 })}
              >
                {t('actions.previous')}
              </button>

              <bdi>{query.page}/{pages}</bdi>

              <button
                type="button"
                className={inventoryUiButton}
                disabled={blocked || query.page >= pages}
                onClick={() => change({ page: query.page + 1 })}
              >
                {t('actions.next')}
              </button>
            </div>
          </footer>

          {detail && !blocked && (
            <section className="space-y-3 rounded-xl border border-line p-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {detail.name} · <bdi>{detail.code}</bdi>
                </h3>

                <button
                  type="button"
                  className={inventoryUiButton}
                  onClick={() => setDetailId(null)}
                >
                  {t('actions.close')}
                </button>
              </header>

              <p>{unit(detail)} · {status(detail)}</p>

              {detail.summary.state === 'CURRENT' && (
                <dl className="grid gap-3 sm:grid-cols-3">
                  {([
                    [t('fields.onHand'), 'onHand'],
                    [t('fields.reserved'), 'reserved'],
                    [t('fields.available'), 'available'],
                    [text.damaged, 'damaged'],
                    [text.quarantined, 'quarantined']
                  ] as const).map(([label, key]) => (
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

              {detail.summary.state === 'REVIEW' &&
                detail.summary.reason && (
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
