// src/renderer/src/features/inventory/components/InventoryCountsAdjustmentsPanel.tsx
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Unlock
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  STOCK_COUNT_STATUSES,
  STOCK_ADJUSTMENT_STATUSES
} from '../../../../../shared/contracts/stock-adjustments-counts'
import type {
  StockCountRecord,
  StockCountListRequest,
  StockAdjustmentRecord,
  StockAdjustmentListRequest
} from '../../../../../shared/contracts/stock-adjustments-counts'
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
import {
  inventoryApi,
  inventoryRpc,
  inventoryErrorKey,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage,
  useInventoryMutation
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'
import InventoryWorkflowFeedback, {
  InventoryExplicitConfirmation
} from './InventoryWorkflowFeedback'
import InventoryCountWorkflowForm from './InventoryCountWorkflowForm'

export interface InventoryCountsAdjustmentsPanelProps extends InventoryPanelProps {
  readonly canManageCounts: boolean
  readonly onCreateCount?: () => void
  readonly onCreateOpening?: () => void
  readonly onCountSelect?: (record: StockCountRecord) => void
  readonly onAdjustmentSelect?: (record: StockAdjustmentRecord) => void
}

const ownerLabels = {
  fa: {
    title: 'ثبت نهایی شمارش',
    reason: 'دلیل اصلاح موجودی',
    post: 'ثبت نهایی',
    settings: 'تنظیمات تأیید اصلاح موجودی',
    required: 'تأیید مستقل لازم است.',
    enabled: 'ثبت مستقیم مجاز است.',
    enable: 'اجازه ثبت مستقیم',
    restore: 'الزام تأیید مستقل',
    prompt:
      'این تغییر روی سیاست اصلاح موجودی کل واحد تجاری اثر می‌گذارد. ادامه می‌دهید؟',
    incomplete: 'ابتدا تمام اقلام را شمارش کنید.'
  },
  ps: {
    title: 'د شمېرنې وروستی ثبت',
    reason: 'د زېرمې د سمون دلیل',
    post: 'وروستی ثبت',
    settings: 'د زېرمې د سمون د تایید امستنې',
    required: 'خپلواک تایید اړین دی.',
    enabled: 'مستقیم ثبت مجاز دی.',
    enable: 'مستقیم ثبت ته اجازه',
    restore: 'خپلواک تایید اړینول',
    prompt:
      'دا بدلون د ټول سوداګریز واحد د زېرمې د سمون پر تګلارې اغېز کوي. ادامه ورکړئ؟',
    incomplete: 'لومړی ټول توکي وشمېرئ.'
  },
  en: {
    title: 'Finalize count',
    reason: 'Reason for stock adjustment',
    post: 'Post count',
    settings: 'Stock adjustment approval settings',
    required: 'Independent approval is required.',
    enabled: 'Direct posting is allowed.',
    enable: 'Allow direct posting',
    restore: 'Require independent approval',
    prompt:
      'This changes the stock adjustment policy for the entire legal entity. Continue?',
    incomplete: 'Count every item first.'
  }
} as const

type OwnerProps = {
  count: StockCountRecord
  disabled: boolean
  onPosted: (record: StockCountRecord) => void
}

function OwnerContent({
  count,
  disabled,
  onPosted
}: OwnerProps): React.JSX.Element | null {
  const { t, i18n } = useTranslation('inventory')

  const text =
    ownerLabels[
      i18n.language.startsWith('ps')
        ? 'ps'
        : i18n.language.startsWith('en')
          ? 'en'
          : 'fa'
    ]

  const [policy, setPolicy] = useState<OwnerCountPolicy | null>(null)
  const [loading, setLoading] = useState(true)
  const [readError, setReadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)

  const mutation = useInventoryMutation()
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let active = true

    const input: OwnerCountPolicyRequest = {
      action: 'READ',
      countId: count.id,
      version: count.version
    }

    setLoading(true)
    setPolicy(null)
    setReadError(null)
    setConfirmed(false)

    if (!isOwnerCountPolicyRequest(input)) {
      setReadError('errors.invalidForm')
      setLoading(false)
      return
    }

    void inventoryRpc<unknown>(INVENTORY_OWNER_COUNT_METHODS.POLICY, input)
      .then((result) => {
        if (!active) return

        if (!isMatchingOwnerCountPolicy(result, count)) {
          throw new Error('INVALID_RESPONSE')
        }

        setPolicy(result)
      })
      .catch((error) => {
        if (active) setReadError(inventoryErrorKey(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [count.id, count.version, count.tenantId, count.legalEntityId, reload])

  const busy = disabled || loading || mutation.saving

  const complete =
    count.expectedLineCount > 0 &&
    count.countedLineCount === count.expectedLineCount

  const canPost =
    count.status === 'IN_PROGRESS' &&
    count.requiresApproval &&
    count.approvalReference === null &&
    !count.isBlindCount

  async function changePolicy(requireApproval: boolean): Promise<void> {
    if (
      !policy ||
      busy ||
      (!requireApproval && !policy.soleOwner) ||
      !window.confirm(text.prompt)
    )
      return

    const input: OwnerCountPolicyRequest = {
      action: 'SET',
      countId: count.id,
      version: count.version,
      settingsVersion: policy.settingsVersion,
      requireApproval,
      confirmed: true
    }

    if (!isOwnerCountPolicyRequest(input)) return

    try {
      const result = await mutation.execute(async () => {
        const value = await inventoryRpc<unknown>(
          INVENTORY_OWNER_COUNT_METHODS.POLICY,
          input
        )

        if (
          !isMatchingOwnerCountPolicy(value, count) ||
          value.requireApproval !== requireApproval ||
          value.settingsVersion < input.settingsVersion ||
          value.settingsVersion > input.settingsVersion + 1
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        return value
      })

      if (mounted.current) {
        setPolicy(result)
        setConfirmed(false)
      }
    } catch (error) {
      if (mounted.current) {
        setPolicy(null)
        setReadError(inventoryErrorKey(error))
      }
    }
  }

  async function post(): Promise<void> {
    if (
      !canPost ||
      !complete ||
      busy ||
      !policy ||
      policy.requireApproval ||
      !policy.soleOwner ||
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

    if (!isOwnerCountPostRequest(input)) return

    try {
      const result = await mutation.execute(async () => {
        const row = await inventoryRpc<StockCountRecord>(
          INVENTORY_OWNER_COUNT_METHODS.POST,
          input
        )

        if (
          !row ||
          row.id !== count.id ||
          row.tenantId !== count.tenantId ||
          row.legalEntityId !== count.legalEntityId ||
          row.branchId !== count.branchId ||
          row.warehouseId !== count.warehouseId ||
          row.countCode !== count.countCode ||
          row.type !== count.type ||
          row.status !== 'POSTED' ||
          row.requiresApproval !== false ||
          row.approvalReference !== null ||
          row.version !== count.version + 1
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        return row
      })

      if (mounted.current) onPosted(result)
    } catch {
      if (mounted.current) setConfirmed(false)
    }
  }

  if (readError === 'errors.ACCESS_DENIED') return null

  return (
    <section className="space-y-3 rounded-app-md border border-line p-4">
      {loading && (
        <p role="status" className="text-sm">
          {t('messages.loading')}
        </p>
      )}

      {readError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-danger text-sm">
            {t(readError)}
          </p>

          <button
            type="button"
            className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
            disabled={busy}
            onClick={() => {
              mutation.clearError()
              setReload((n) => n + 1)
            }}
            aria-label={t('actions.refresh')}
            title={t('actions.refresh')}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {policy && (
        <>
          {canPost && policy.soleOwner && !policy.requireApproval && (
            <>
              <h3 className="font-semibold">{text.title}</h3>

              {!complete ? (
                <p className="text-sm">{text.incomplete}</p>
              ) : (
                <fieldset disabled={busy} className="space-y-3">
                  <label className="block text-sm">
                    {text.reason}

                    <input
                      className={inventoryUiControl}
                      value={reason}
                      maxLength={500}
                      onChange={(e) => {
                        setReason(e.target.value)
                        setConfirmed(false)
                      }}
                    />
                  </label>

                  <InventoryExplicitConfirmation
                    checked={confirmed}
                    onChange={setConfirmed}
                    disabled={busy}
                  />

                  <button
                    type="button"
                    className={`${inventoryUiButton} bg-brand text-white inline-flex items-center justify-center gap-2`}
                    disabled={busy || !confirmed || !reason.trim()}
                    onClick={() => void post()}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    {text.post}
                  </button>
                </fieldset>
              )}
            </>
          )}

          <details className="rounded-app-sm border border-line p-3">
            <summary className="cursor-pointer text-sm">
              {text.settings}
            </summary>

            <div className="mt-3 space-y-2">
              <p className="text-sm">
                {policy.requireApproval || !policy.soleOwner
                  ? text.required
                  : text.enabled}
              </p>

              {policy.requireApproval && policy.soleOwner && (
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  disabled={busy}
                  onClick={() => void changePolicy(false)}
                >
                  <Unlock size={16} aria-hidden="true" />
                  {text.enable}
                </button>
              )}

              {!policy.requireApproval && (
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  disabled={busy}
                  onClick={() => void changePolicy(true)}
                >
                  <RotateCcw size={16} aria-hidden="true" />
                  {text.restore}
                </button>
              )}
            </div>
          </details>
        </>
      )}

      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={mutation.error}
      />
    </section>
  )
}

export function OwnerActions(props: OwnerProps): React.JSX.Element | null {
  return (
    <OwnerContent
      key={JSON.stringify([
        props.count.id,
        props.count.version,
        props.count.tenantId,
        props.count.legalEntityId
      ])}
      {...props}
    />
  )
}

function Content({
  identityKey,
  scope,
  canView,
  revision = 0,
  canManageCounts,
  onCreateCount,
  onCreateOpening,
  onCountSelect,
  onAdjustmentSelect
}: InventoryCountsAdjustmentsPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')

  const [tab, setTab] = useState<'counts' | 'adjustments'>('counts')
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('ALL')
  const [selected, setSelected] = useState<StockCountRecord | null>(null)

  const tenantId = identityKey.split(':')[0]

  const countStatus = STOCK_COUNT_STATUSES.find((v) => v === filter)
  const adjustmentStatus = STOCK_ADJUSTMENT_STATUSES.find((v) => v === filter)

  const cq: StockCountListRequest | null =
    scope && canView && tab === 'counts'
      ? {
          ...scope,
          page,
          pageSize: 25,
          ...(countStatus ? { status: countStatus } : {})
        }
      : null

  const aq: StockAdjustmentListRequest | null =
    scope && canView && tab === 'adjustments'
      ? {
          ...scope,
          page,
          pageSize: 25,
          ...(adjustmentStatus ? { status: adjustmentStatus } : {})
        }
      : null

  const counts = useInventoryPage(
    identityKey,
    cq,
    inventoryApi.counts,
    (row, q) =>
      row.tenantId === tenantId &&
      row.legalEntityId === q.legalEntityId &&
      row.branchId === q.branchId &&
      row.warehouseId === q.warehouseId,
    revision,
    true
  )

  const adjustments = useInventoryPage(
    identityKey,
    aq,
    inventoryApi.adjustments,
    (row, q) =>
      row.tenantId === tenantId &&
      row.legalEntityId === q.legalEntityId &&
      row.branchId === q.branchId &&
      row.warehouseId === q.warehouseId,
    revision,
    true
  )

  const data = tab === 'counts' ? counts : adjustments
  const pages = Math.max(1, Math.ceil(data.total / 25))

  function changePage(value: number): void {
    setSelected(null)
    setPage(value)
  }

  useEffect(() => {
    if (!data.loading && !data.error && page > pages) {
      changePage(pages)
    }
  }, [data.loading, data.error, page, pages])

  const visibleSelected =
    selected &&
    counts.items.find(
      (row) => row.id === selected.id && row.version === selected.version
    )

  return (
    <section
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
      aria-busy={data.loading}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
          <ClipboardList
            size={20}
            aria-hidden="true"
            className="text-content-secondary"
          />
          {t('sections.countsAndAdjustments')}
        </h2>

        <div className="flex flex-wrap gap-2">
          {scope && canView && canManageCounts && tab === 'counts' && (
            <>
              {onCreateOpening && (
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  onClick={onCreateOpening}
                >
                  <PackagePlus size={16} aria-hidden="true" />
                  {t('countTypes.OPENING')}
                </button>
              )}

              {onCreateCount && (
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  onClick={onCreateCount}
                >
                  <Plus size={16} aria-hidden="true" />
                  {t('actions.createCount')}
                </button>
              )}
            </>
          )}

          <button
            type="button"
            className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
            disabled={data.loading || !scope || !canView}
            onClick={() => {
              setSelected(null)
              data.refresh()
            }}
            aria-label={t('actions.refresh')}
            title={t('actions.refresh')}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {!scope ? (
        <p>{t('messages.selectWarehouse')}</p>
      ) : !canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" className="flex gap-2">
              {(['counts', 'adjustments'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={v === tab}
                  className={`${inventoryUiButton} ${
                    v === tab ? 'bg-brand-soft text-brand' : ''
                  }`}
                  onClick={() => {
                    setTab(v)
                    setFilter('ALL')
                    changePage(1)
                  }}
                >
                  {t(`sections.${v}`)}
                </button>
              ))}
            </div>

            <select
              aria-label={t('fields.status')}
              className={`${inventoryUiControl} max-w-52`}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                changePage(1)
              }}
            >
              <option value="ALL">{t('values.all')}</option>

              {(tab === 'counts'
                ? STOCK_COUNT_STATUSES
                : STOCK_ADJUSTMENT_STATUSES
              ).map((v) => (
                <option key={v} value={v}>
                  {t(
                    `${
                      tab === 'counts' ? 'countStatuses' : 'adjustmentStatuses'
                    }.${v}`
                  )}
                </option>
              ))}
            </select>
          </div>

          <div
            className="min-h-5 text-xs text-content-secondary"
            aria-live="polite"
          >
            {data.loading && t('messages.loading')}
          </div>

          {data.error && (
            <p role="alert" className="text-danger">
              {t(data.error)}
            </p>
          )}

          <div className="mb-pro-table-scroll rounded-app-md border border-line">
            <table className="mb-pro-table text-start w-full min-w-[560px]" data-density="compact">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  {['code', 'type', 'status', 'lines', 'actions'].map((v) => (
                    <th
                      key={v}
                      scope="col"
                      className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                    >
                      {t(`fields.${v}`)}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {tab === 'counts'
                  ? counts.items.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2">
                          <bdi>{row.countCode}</bdi>
                        </td>
                        <td className="px-3 py-2">{t(`countTypes.${row.type}`)}</td>
                        <td className="px-3 py-2">
                          {t(`countStatuses.${row.status}`)}
                        </td>
                        <td className="px-3 py-2">
                          <bdi>
                            {row.countedLineCount}/{row.expectedLineCount}
                          </bdi>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                            disabled={counts.loading || !!counts.error}
                            onClick={() => {
                              if (onCountSelect) onCountSelect(row)
                              else setSelected(row)
                            }}
                            aria-label={t('actions.view')}
                            title={t('actions.view')}
                          >
                            <Eye size={16} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))
                  : adjustments.items.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2">
                          <bdi>{row.adjustmentCode}</bdi>
                        </td>
                        <td className="px-3 py-2">
                          {t(`adjustmentReasons.${row.reason}`)}
                        </td>
                        <td className="px-3 py-2">
                          {t(`adjustmentStatuses.${row.status}`)}
                        </td>
                        <td className="px-3 py-2">
                          <bdi>
                            {row.postedMovementCount}/
                            {row.expectedMovementCount}
                          </bdi>
                        </td>
                        <td className="px-3 py-2">
                          {onAdjustmentSelect && (
                            <button
                              type="button"
                              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                              disabled={
                                adjustments.loading || !!adjustments.error
                              }
                              onClick={() => onAdjustmentSelect(row)}
                              aria-label={t('actions.view')}
                              title={t('actions.view')}
                            >
                              <Eye size={16} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}

                {!data.loading && !data.error && !data.items.length && (
                  <tr>
                    <td
                      colSpan={5}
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
            <span>{t('pagination.total', { total: data.total })}</span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={data.loading || page <= 1}
                onClick={() => changePage(page - 1)}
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
                disabled={data.loading || !!data.error || page >= pages}
                onClick={() => changePage(page + 1)}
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

          {visibleSelected &&
            !counts.loading &&
            !counts.error &&
            !onCountSelect && (
              <>
                <InventoryCountWorkflowForm
                  identityKey={identityKey}
                  count={visibleSelected}
                  canManage={false}
                  canApprove={false}
                  onSaved={() => counts.refresh()}
                  onCancel={() => setSelected(null)}
                />

                {canManageCounts &&
                  visibleSelected.type !== 'OPENING' &&
                  !visibleSelected.isBlindCount &&
                  ['IN_PROGRESS', 'POSTED'].includes(
                    visibleSelected.status
                  ) && (
                    <OwnerActions
                      count={visibleSelected}
                      disabled={false}
                      onPosted={() => {
                        setSelected(null)
                        counts.refresh()
                      }}
                    />
                  )}
              </>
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
      key={JSON.stringify([
        props.identityKey,
        props.scope,
        props.canView,
        props.canManageCounts
      ])}
      {...props}
    />
  )
}
