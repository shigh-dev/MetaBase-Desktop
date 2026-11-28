// src/renderer/src/features/inventory/components/InventoryCountsAdjustmentsPanel.tsx
import { useEffect, useRef, useState } from 'react'

import { useTranslation } from 'react-i18next'

import {
  STOCK_COUNT_STATUSES,
  STOCK_ADJUSTMENT_STATUSES,
  STOCK_COUNT_METHODS
} from '../../../../../shared/contracts/stock-adjustments-counts'

import type {
  StockCountRecord,
  StockCountListRequest,
  StockCountLineListRequest,
  StockAdjustmentRecord,
  StockAdjustmentListRequest
} from '../../../../../shared/contracts/stock-adjustments-counts'

import type { InventoryPagedResult } from '../../../../../shared/contracts/inventory-validation'

import { isMatchingCountLine } from '../../../../../shared/contracts/inventory-count-entry'

import type { CountDisplayLine } from '../../../../../shared/contracts/inventory-count-entry'

import {
  INVENTORY_OWNER_COUNT_METHODS,
  isMatchingOwnerCountPolicy,
  isOwnerCountPolicyRequest,
  isOwnerCountPostRequest
} from '../../../../../shared/contracts/inventory-owner-count'

import type {
  OwnerCountPolicy,
  OwnerCountPolicyRequest,
  OwnerCountPostRequest
} from '../../../../../shared/contracts/inventory-owner-count'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

import {
  inventoryApi,
  inventoryRpc,
  inventoryFormatScaled,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage,
  useInventoryMutation
} from '../hooks/useInventoryResources'

import type { InventoryPanelProps, InventoryPageState } from '../hooks/useInventoryResources'

import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryCountsAdjustmentsPanelProps extends InventoryPanelProps {
  readonly canManageCounts: boolean

  readonly onCreateCount?: () => void

  readonly onCountSelect?: (record: StockCountRecord) => void

  readonly onAdjustmentSelect?: (record: StockAdjustmentRecord) => void
}

function useStablePage<
  T extends {
    readonly id: string
  },
  Q extends {
    readonly page: number
    readonly pageSize: number
  }
>(
  identity: string,
  request: Q | null,

  fetcher: (q: Q) => Promise<InventoryPagedResult<T>>,

  verify: (row: T, q: Q) => boolean,

  revision: number
): InventoryPageState<T> {
  const data = useInventoryPage(identity, request, fetcher, verify, revision)

  const key = JSON.stringify([identity, request])

  const cache = useRef<{
    key: string
    items: readonly T[]
    total: number
  } | null>(null)

  useEffect(() => {
    if (request === null || data.error) {
      cache.current = null
    } else if (!data.loading) {
      cache.current = {
        key,
        items: data.items,
        total: data.total
      }
    }
  }, [key, data.loading, data.error, data.items, data.total, request])

  return request && data.loading && cache.current?.key === key
    ? {
        ...data,
        items: cache.current.items,
        total: cache.current.total
      }
    : data
}

function OwnerActions({
  count,
  disabled,
  onPosted
}: {
  count: StockCountRecord
  disabled: boolean

  onPosted: (record: StockCountRecord) => void
}): React.JSX.Element {
  const { i18n } = useTranslation('inventory')

  const labels = i18n.language.startsWith('ps')
    ? {
        title: 'د مالک له خوا وروستی ثبت',
        check: 'د ثبت اجازه وڅېړئ',
        strict: 'خپلواک تایید اړین دی',
        enabled: 'د یوازیني مالک ثبت فعال دی',
        multi: 'څو غړي شته؛ خپلواک تایید اړین دی.',
        enable: 'د مالک ثبت فعالول',
        restore: 'خپلواک تایید بیا اړین کړئ',
        policyPrompt: 'دا د شرکت د زېرمې د سمون تګلاره بدلوي. ادامه ورکړئ؟',
        reason: 'د شمېرنې او سمون دلیل',
        confirm: 'ټول واقعي مقدارونه مې کتلي او وروستی ثبت تاییدوم.',
        post: 'وروستی ثبت',
        incomplete: 'لومړی ټولې کرښې وشمېرئ.',
        help: 'یوازې د یوازیني مالک عادي، غیرپټه شمېرنه. د ثبت وروسته سمون نه شي بدلېدای.'
      }
    : i18n.language.startsWith('en')
      ? {
          title: 'Final posting by owner',
          check: 'Check posting policy',
          strict: 'Independent approval required',
          enabled: 'Sole-owner posting enabled',
          multi: 'Multiple members: independent approval is required.',
          enable: 'Enable owner posting',
          restore: 'Require independent approval again',
          policyPrompt: 'This changes the company stock-adjustment policy. Continue?',
          reason: 'Reason for count and adjustment',
          confirm: 'I checked all actual quantities and confirm final posting.',
          post: 'Post inventory count',
          incomplete: 'Count every line first.',
          help: 'Only ordinary, non-blind counts by a sole owner. Posting is final.'
        }
      : {
          title: 'ثبت نهایی توسط مالک',
          check: 'بررسی مجوز ثبت مالک',
          strict: 'تأیید مستقل الزامی است',
          enabled: 'ثبت مالک یگانه فعال است',
          multi: 'کسب‌وکار چند عضو دارد؛ تأیید مستقل ضروری است.',
          enable: 'فعال‌کردن ثبت مالک',
          restore: 'فعال‌کردن مجدد تأیید مستقل',
          policyPrompt: 'این عملیات سیاست تأیید اصلاح موجودی شرکت را تغییر می‌دهد. ادامه می‌دهید؟',
          reason: 'دلیل شمارش و اصلاح موجودی',
          confirm: 'تمام مقادیر واقعی را بررسی کردم و ثبت نهایی را تأیید می‌کنم.',
          post: 'ثبت نهایی موجودی',
          incomplete: 'ابتدا تمام اقلام را شمارش کنید.',
          help: 'فقط شمارش عادی غیرکور توسط مالک یگانه؛ سند ثبت‌شده قابل تغییر نیست.'
        }

  const [policy, setPolicy] = useState<OwnerCountPolicy | null>(null)

  const [reason, setReason] = useState('')

  const [confirmed, setConfirmed] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const mutation = useInventoryMutation()
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const canPost =
    count.status === 'IN_PROGRESS' &&
    count.requiresApproval &&
    count.approvalReference === null &&
    !count.isBlindCount

  const complete = count.expectedLineCount > 0 && count.countedLineCount === count.expectedLineCount

  const busy = disabled || mutation.saving

  async function load(input: OwnerCountPolicyRequest): Promise<void> {
    if (busy || !isOwnerCountPolicyRequest(input)) return

    setError(null)
    setConfirmed(false)
    setPolicy(null)

    try {
      const result = await mutation.execute(() =>
        inventoryRpc<unknown>(INVENTORY_OWNER_COUNT_METHODS.POLICY, input)
      )

      if (
        !isMatchingOwnerCountPolicy(result, count) ||
        (input.action === 'SET' &&
          (result.requireApproval !== input.requireApproval ||
            result.settingsVersion < input.settingsVersion ||
            result.settingsVersion > input.settingsVersion + 1))
      ) {
        throw new Error('INVALID_RESPONSE')
      }

      if (mounted.current) {
        setPolicy(result)
      }
    } catch (e: unknown) {
      if (mounted.current && e instanceof Error && e.message === 'INVALID_RESPONSE') {
        setError('errors.invalidResponse')
      }
    }
  }

  function changePolicy(requireApproval: boolean): void {
    if (
      !policy ||
      busy ||
      (!requireApproval && !policy.soleOwner) ||
      !window.confirm(labels.policyPrompt)
    )
      return

    void load({
      action: 'SET',
      countId: count.id,
      version: count.version,

      settingsVersion: policy.settingsVersion,

      requireApproval,
      confirmed: true
    })
  }

  async function post(): Promise<void> {
    if (
      !canPost ||
      !policy ||
      policy.requireApproval ||
      !policy.soleOwner ||
      !complete ||
      busy ||
      !confirmed
    )
      return

    const input: OwnerCountPostRequest = {
      countId: count.id,
      version: count.version,

      settingsVersion: policy.settingsVersion,

      reason: reason.trim(),
      confirmed: true
    }

    if (!isOwnerCountPostRequest(input)) {
      setError('errors.invalidForm')
      return
    }

    setError(null)

    try {
      const result = await mutation.execute(() =>
        inventoryRpc<StockCountRecord>(INVENTORY_OWNER_COUNT_METHODS.POST, input)
      )

      if (
        !result ||
        result.id !== count.id ||
        result.tenantId !== count.tenantId ||
        result.legalEntityId !== count.legalEntityId ||
        result.branchId !== count.branchId ||
        result.warehouseId !== count.warehouseId ||
        result.countCode !== count.countCode ||
        result.type !== count.type ||
        result.status !== 'POSTED' ||
        result.requiresApproval !== false ||
        result.approvalReference !== null ||
        result.version !== count.version + 1
      ) {
        throw new Error('INVALID_RESPONSE')
      }

      if (mounted.current) {
        onPosted(result)
      }
    } catch (e: unknown) {
      if (mounted.current && e instanceof Error && e.message === 'INVALID_RESPONSE') {
        setError('errors.invalidResponse')
      }
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line p-4">
      <h4 className="font-semibold">{labels.title}</h4>

      <p className="text-xs text-content-secondary">{labels.help}</p>

      <button
        type="button"
        className={inventoryUiButton}
        disabled={busy}
        onClick={() =>
          void load({
            action: 'READ',
            countId: count.id,
            version: count.version
          })
        }
      >
        {labels.check}
      </button>

      {policy && (
        <>
          <p className="text-sm font-medium">
            {policy.requireApproval
              ? labels.strict
              : policy.soleOwner
                ? labels.enabled
                : labels.multi}
          </p>

          {!policy.soleOwner && <p className="text-xs">{labels.multi}</p>}

          {policy.requireApproval && policy.soleOwner && (
            <button
              type="button"
              className={inventoryUiButton}
              disabled={busy}
              onClick={() => changePolicy(false)}
            >
              {labels.enable}
            </button>
          )}

          {!policy.requireApproval && (
            <button
              type="button"
              className={inventoryUiButton}
              disabled={busy}
              onClick={() => changePolicy(true)}
            >
              {labels.restore}
            </button>
          )}

          {canPost && !policy.requireApproval && policy.soleOwner && (
            <>
              {!complete && <p className="text-xs text-content-secondary">{labels.incomplete}</p>}

              <fieldset disabled={busy || !complete} className="space-y-3">
                <label className="block text-sm">
                  {labels.reason}

                  <input
                    className={inventoryUiControl}
                    maxLength={500}
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value)
                      setConfirmed(false)
                    }}
                  />
                </label>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                  />

                  {labels.confirm}
                </label>

                <button
                  type="button"
                  className={inventoryUiButton}
                  disabled={busy || !complete || !confirmed || !reason.trim()}
                  onClick={() => void post()}
                >
                  {labels.post}
                </button>
              </fieldset>
            </>
          )}
        </>
      )}

      <InventoryWorkflowFeedback saving={mutation.saving} error={error ?? mutation.error} />
    </section>
  )
}

function Content({
  identityKey,
  scope,
  canView,
  revision = 0,
  canManageCounts,
  onCreateCount,
  onCountSelect,
  onAdjustmentSelect
}: InventoryCountsAdjustmentsPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const [tab, setTab] = useState<'counts' | 'adjustments'>('counts')

  const [page, setPage] = useState(1)

  const [filter, setFilter] = useState('ALL')

  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [linePage, setLinePage] = useState(1)

  const tenantId = identityKey.split(':')[0]

  const countStatus = STOCK_COUNT_STATUSES.find((status) => status === filter)

  const adjustmentStatus = STOCK_ADJUSTMENT_STATUSES.find((status) => status === filter)

  const cq: StockCountListRequest | null =
    scope && canView && tab === 'counts'
      ? {
          ...scope,
          page,
          pageSize: 25,

          ...(countStatus
            ? {
                status: countStatus
              }
            : {})
        }
      : null

  const aq: StockAdjustmentListRequest | null =
    scope && canView && tab === 'adjustments'
      ? {
          ...scope,
          page,
          pageSize: 25,

          ...(adjustmentStatus
            ? {
                status: adjustmentStatus
              }
            : {})
        }
      : null

  const counts = useStablePage(
    identityKey,
    cq,
    inventoryApi.counts,

    (row, q) =>
      row.tenantId === tenantId &&
      row.legalEntityId === q.legalEntityId &&
      row.branchId === q.branchId &&
      row.warehouseId === q.warehouseId,

    revision
  )

  const adjustments = useStablePage(
    identityKey,
    aq,
    inventoryApi.adjustments,

    (row, q) =>
      row.tenantId === tenantId &&
      row.legalEntityId === q.legalEntityId &&
      row.branchId === q.branchId &&
      row.warehouseId === q.warehouseId,

    revision
  )

  const selected =
    !counts.loading && !counts.error
      ? (counts.items.find((row) => row.id === selectedId) ?? null)
      : null

  const lq: StockCountLineListRequest | null = selected
    ? {
        stockCountId: selected.id,
        page: linePage,
        pageSize: 25
      }
    : null

  const lines = useStablePage<CountDisplayLine, StockCountLineListRequest>(
    `${identityKey}:${selected?.id ?? ''}:${selected?.version ?? 0}`,

    lq,

    (q) => inventoryRpc<InventoryPagedResult<CountDisplayLine>>(STOCK_COUNT_METHODS.LINES, q),

    (row) => selected !== null && isMatchingCountLine(row, selected),

    revision
  )

  const data = tab === 'counts' ? counts : adjustments

  const pages = Math.max(1, Math.ceil(data.total / 25))

  const blind =
    selected?.isBlindCount && !['SUBMITTED', 'APPROVED', 'POSTED'].includes(selected.status)

  function changePage(n: number): void {
    setPage(n)
    setSelectedId(null)
    setLinePage(1)
  }

  function select(row: StockCountRecord): void {
    if (counts.loading || counts.error) return

    setSelectedId(row.id)
    setLinePage(1)

    onCountSelect?.(row)
  }

  function posted(row: StockCountRecord): void {
    setSelectedId(row.id)
    setLinePage(1)

    counts.refresh()

    onCountSelect?.(row)
  }

  return (
    <section
      className="space-y-4 rounded-2xl border border-line bg-surface p-4"
      aria-label={t('sections.counts')}
    >
      <header className="flex flex-wrap justify-between gap-3">
        <h2 className="text-lg font-bold">{t('sections.countsAndAdjustments')}</h2>

        <div className="flex gap-2">
          {canManageCounts && canView && scope && onCreateCount && tab === 'counts' && (
            <button type="button" className={inventoryUiButton} onClick={onCreateCount}>
              {t('actions.createCount')}
            </button>
          )}

          <button
            type="button"
            className={inventoryUiButton}
            disabled={data.loading || !scope || !canView}
            onClick={data.refresh}
          >
            {t('actions.refresh')}
          </button>
        </div>
      </header>

      {!scope ? (
        <p role="status">{t('messages.selectWarehouse')}</p>
      ) : !canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : (
        <>
          <div
            role="tablist"
            aria-label={t('sections.countsAndAdjustments')}
            className="flex gap-2"
          >
            {(['counts', 'adjustments'] as const).map((name) => (
              <button
                type="button"
                role="tab"
                aria-selected={name === tab}
                className={inventoryUiButton}
                key={name}
                onClick={() => {
                  setTab(name)
                  setFilter('ALL')
                  changePage(1)
                }}
              >
                {t(`sections.${name}`)}
              </button>
            ))}
          </div>

          <label className="block max-w-sm text-sm">
            {t('fields.status')}

            <select
              className={inventoryUiControl}
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value)
                changePage(1)
              }}
            >
              <option value="ALL">{t('values.all')}</option>

              {(tab === 'counts' ? STOCK_COUNT_STATUSES : STOCK_ADJUSTMENT_STATUSES).map(
                (value) => (
                  <option key={value} value={value}>
                    {t(`${tab === 'counts' ? 'countStatuses' : 'adjustmentStatuses'}.${value}`)}
                  </option>
                )
              )}
            </select>
          </label>

          <div className="overflow-x-auto rounded-xl border border-line" aria-busy={data.loading}>
            <table className="w-full min-w-[700px] text-sm">
              <thead className="bg-surface-secondary">
                <tr>
                  {(['code', 'type', 'status', 'lines', 'actions'] as const).map((field) => (
                    <th key={field} scope="col" className="p-3 text-start">
                      {t(`fields.${field}`)}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {tab === 'counts'
                  ? counts.items.map((row) => (
                      <tr key={row.id}>
                        <td dir="ltr" className="p-3">
                          {row.countCode}
                        </td>

                        <td className="p-3">{t(`countTypes.${row.type}`)}</td>

                        <td className="p-3">{t(`countStatuses.${row.status}`)}</td>

                        <td className="p-3">
                          {row.countedLineCount}
                          {' / '}
                          {row.expectedLineCount}
                        </td>

                        <td className="p-3">
                          <button
                            type="button"
                            className={inventoryUiButton}
                            disabled={counts.loading || !!counts.error}
                            onClick={() => select(row)}
                          >
                            {t('actions.viewLines')}
                          </button>
                        </td>
                      </tr>
                    ))
                  : adjustments.items.map((row) => (
                      <tr key={row.id}>
                        <td dir="ltr" className="p-3">
                          {row.adjustmentCode}
                        </td>

                        <td className="p-3">{t(`adjustmentReasons.${row.reason}`)}</td>

                        <td className="p-3">{t(`adjustmentStatuses.${row.status}`)}</td>

                        <td className="p-3">
                          {row.postedMovementCount}
                          {' / '}
                          {row.expectedMovementCount}
                        </td>

                        <td className="p-3">
                          {onAdjustmentSelect && (
                            <button
                              type="button"
                              className={inventoryUiButton}
                              disabled={adjustments.loading || !!adjustments.error}
                              onClick={() => onAdjustmentSelect(row)}
                            >
                              {t('actions.view')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}

                {!data.loading && !data.error && data.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-5 text-center">
                      {t('messages.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="min-h-5 text-xs text-content-secondary" aria-live="polite">
            {data.loading && t('messages.loading')}
          </div>

          {data.error && (
            <p role="alert" className="text-danger">
              {t(data.error)}
            </p>
          )}

          <footer className="flex justify-between text-sm">
            <span>
              {t('pagination.total', {
                total: data.total
              })}
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                className={inventoryUiButton}
                disabled={page <= 1 || data.loading}
                onClick={() => changePage(page - 1)}
              >
                {t('actions.previous')}
              </button>

              <span>
                {page} / {pages}
              </span>

              <button
                type="button"
                className={inventoryUiButton}
                disabled={page >= pages || data.loading || !!data.error}
                onClick={() => changePage(page + 1)}
              >
                {t('actions.next')}
              </button>
            </div>
          </footer>

          {selected && tab === 'counts' && (
            <section
              className="space-y-3 border-t border-line pt-4"
              aria-label={t('sections.countLines')}
            >
              <h3 className="font-semibold">
                {t('sections.countLines')}
                {': '}
                <bdi>{selected.countCode}</bdi>
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr>
                      <th className="p-2 text-start">{t('fields.product')}</th>

                      {!blind && <th className="p-2 text-start">{t('fields.expected')}</th>}

                      <th className="p-2 text-start">{t('fields.counted')}</th>

                      {!blind && <th className="p-2 text-start">{t('fields.variance')}</th>}

                      <th className="p-2 text-start">{t('fields.status')}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {lines.items.map((row) => (
                      <tr key={row.id} className="border-t border-line">
                        <td className="p-2">
                          <p className="font-medium">{row.productName}</p>

                          <bdi className="text-xs">{row.productCode}</bdi>

                          <p className="text-xs text-content-secondary">
                            {[
                              row.variantLabel,

                              findPresetUnit(row.unitCode)?.names[language] ?? row.unitName,

                              row.locationLabel,
                              row.binLabel,
                              row.lotLabel,
                              row.serialLabel
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </td>

                        {!blind && (
                          <td dir="ltr" className="p-2">
                            {inventoryFormatScaled(row.expectedQuantityScaled, row.quantityScale)}
                          </td>
                        )}

                        <td dir="ltr" className="p-2">
                          {inventoryFormatScaled(row.countedQuantityScaled, row.quantityScale)}
                        </td>

                        {!blind && (
                          <td dir="ltr" className="p-2">
                            {inventoryFormatScaled(row.varianceQuantityScaled, row.quantityScale)}
                          </td>
                        )}

                        <td className="p-2">{t(`countLineStatuses.${row.status}`)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {lines.loading && <p role="status">{t('messages.loading')}</p>}

              {lines.error && <p role="alert">{t(lines.error)}</p>}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className={inventoryUiButton}
                  disabled={linePage <= 1 || lines.loading}
                  onClick={() => setLinePage((n) => n - 1)}
                >
                  {t('actions.previous')}
                </button>

                <span>
                  {linePage}
                  {' / '}
                  {Math.max(1, Math.ceil(lines.total / 25))}
                </span>

                <button
                  type="button"
                  className={inventoryUiButton}
                  disabled={linePage * 25 >= lines.total || lines.loading || !!lines.error}
                  onClick={() => setLinePage((n) => n + 1)}
                >
                  {t('actions.next')}
                </button>
              </div>

              {canManageCounts &&
                selected.type !== 'OPENING' &&
                !selected.isBlindCount &&
                ['IN_PROGRESS', 'POSTED'].includes(selected.status) && (
                  <OwnerActions
                    key={`${selected.id}:${selected.version}`}
                    count={selected}
                    disabled={lines.loading || !!lines.error}
                    onPosted={posted}
                  />
                )}
            </section>
          )}
        </>
      )}
    </section>
  )
}

export default function InventoryCountsAdjustmentsPanel(
  props: InventoryCountsAdjustmentsPanelProps
): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([props.identityKey, props.scope, props.canView, props.canManageCounts])}
      {...props}
    />
  )
}
