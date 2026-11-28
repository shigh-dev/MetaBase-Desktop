// src/renderer/src/features/inventory/components/InventoryCountWorkflowForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { ClipboardCheck, RefreshCw, Save } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { STOCK_COUNT_METHODS } from '../../../../../shared/contracts/stock-adjustments-counts'

import type {
  StockCountRecord,
  StockCountLineListRequest
} from '../../../../../shared/contracts/stock-adjustments-counts'

import type { InventoryPagedResult } from '../../../../../shared/contracts/inventory-validation'

import {
  isInventoryCountMeasureRequest,
  isInventoryCountReviewRequest,
  isInventoryCountVersionRequest
} from '../../../../../shared/contracts/inventory-count-workflow'

import {
  parseCountQuantity,
  isMatchingCountLine
} from '../../../../../shared/contracts/inventory-count-entry'

import type { CountDisplayLine } from '../../../../../shared/contracts/inventory-count-entry'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

import {
  inventoryApi,
  inventoryRpc,
  inventoryFormatScaled,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryMutation,
  useInventoryPage
} from '../hooks/useInventoryResources'

import InventoryWorkflowFeedback, {
  InventoryExplicitConfirmation
} from './InventoryWorkflowFeedback'

export interface InventoryCountWorkflowFormProps {
  readonly identityKey: string
  readonly count: StockCountRecord
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly onSaved: (record: StockCountRecord) => void
  readonly onCancel: () => void
}

const reasons = [
  'COUNT_VARIANCE',
  'DAMAGE',
  'LOSS',
  'FOUND',
  'EXPIRY',
  'CORRECTION',
  'OTHER'
] as const

type Reason = (typeof reasons)[number]

type Operation = 'START' | 'SUBMIT' | 'APPROVE' | 'POST'

const nextStatuses = {
  START: 'IN_PROGRESS',
  SUBMIT: 'SUBMITTED',
  APPROVE: 'APPROVED',
  POST: 'POSTED'
} as const

function CountContent({
  identityKey,
  count,
  canManage,
  canApprove,
  onSaved,
  onCancel
}: InventoryCountWorkflowFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const labels = {
    fa: {
      title: 'شمارش و اصلاح موجودی',
      opening: 'سند موجودی اولیه',
      unit: 'واحد',
      actual: 'مقدار واقعی شمارش‌شده',
      progress: 'پیشرفت شمارش',
      shortage: 'کسری',
      surplus: 'اضافی',
      matched: 'بدون اختلاف',
      hidden: 'مقدار مخفی',
      blind: 'در شمارش کور، مقدار مورد انتظار و اختلاف تا مرحله مجاز مخفی می‌مانند.',
      pending: 'ابتدا شمارش را آغاز کنید.',
      measure: 'ذخیره مقدار شمارش‌شده',
      edit: 'ثبت مقدار',
      remeasure: 'شمارش مجدد',
      inspect: 'بررسی اختلاف',
      readOnly: 'سند ثبت‌شده قابل ویرایش نیست.',
      invalidQuantity: 'مقدار معتبر و متناسب با دقت واحد وارد کنید.',
      reviewHelp: 'بررسی اختلاف باید توسط کاربر مجاز دیگری انجام شود.',
      approvalHelp: 'اصلاح موجودی عادی فقط پس از تأیید مستقل معتبر ثبت نهایی می‌شود.',
      incomplete: 'ابتدا تمام اقلام را شمارش و اختلاف‌ها را بررسی کنید.',
      lot: 'محموله',
      serial: 'سریال',
      position: 'محل نگهداری',
      reasons: {
        COUNT_VARIANCE: 'اختلاف شمارش',
        DAMAGE: 'جنس آسیب‌دیده',
        LOSS: 'کسری یا مفقودی',
        FOUND: 'جنس اضافی یافت‌شده',
        EXPIRY: 'انقضای جنس',
        CORRECTION: 'اصلاح ثبت قبلی',
        OTHER: 'سایر دلایل'
      }
    },

    ps: {
      title: 'د زېرمې شمېرنه او سمون',
      opening: 'د لومړنۍ زېرمې سند',
      unit: 'واحد',
      actual: 'واقعي شمېرل شوی مقدار',
      progress: 'د شمېرنې پرمختګ',
      shortage: 'کموالی',
      surplus: 'زیاتوالی',
      matched: 'بې توپیره',
      hidden: 'پټ مقدار',
      blind: 'په پټه شمېرنه کې تمه شوی مقدار او توپیر تر مجاز پړاو پورې پټ وي.',
      pending: 'لومړی شمېرنه پیل کړئ.',
      measure: 'شمېرل شوی مقدار خوندي کړئ',
      edit: 'مقدار ثبت کړئ',
      remeasure: 'بیا شمېرنه',
      inspect: 'توپیر وڅېړئ',
      readOnly: 'ثبت شوی سند نه بدلېږي.',
      invalidQuantity: 'د واحد له دقت سره برابر معتبر مقدار ولیکئ.',
      reviewHelp: 'توپیر باید بل مجاز کارن وڅېړي.',
      approvalHelp: 'د زېرمې عادي سمون یوازې له معتبر خپلواک تایید وروسته ثبتېږي.',
      incomplete: 'لومړی ټول توکي وشمېرئ او توپیرونه وڅېړئ.',
      lot: 'محموله',
      serial: 'سریال',
      position: 'ساتنځای',
      reasons: {
        COUNT_VARIANCE: 'د شمېرنې توپیر',
        DAMAGE: 'زیانمن جنس',
        LOSS: 'کموالی یا ورکېدل',
        FOUND: 'موندل شوی اضافي جنس',
        EXPIRY: 'د جنس د مودې پای',
        CORRECTION: 'د مخکیني ثبت سمون',
        OTHER: 'نور دلیلونه'
      }
    },

    en: {
      title: 'Inventory count and reconciliation',
      opening: 'Opening inventory document',
      unit: 'Unit',
      actual: 'Actual counted quantity',
      progress: 'Count progress',
      shortage: 'Shortage',
      surplus: 'Surplus',
      matched: 'No variance',
      hidden: 'Hidden quantity',
      blind:
        'Expected quantities and variances remain hidden during the restricted stages of a blind count.',
      pending: 'Start the count first.',
      measure: 'Save counted quantity',
      edit: 'Record quantity',
      remeasure: 'Recount',
      inspect: 'Review variance',
      readOnly: 'Posted documents cannot be edited.',
      invalidQuantity: 'Enter a valid quantity at the precision allowed for this unit.',
      reviewHelp: 'Variances must be reviewed by another authorized user.',
      approvalHelp:
        'Ordinary inventory adjustments require valid independent approval before posting.',
      incomplete: 'Count all lines and review their variances first.',
      lot: 'Lot',
      serial: 'Serial',
      position: 'Storage position',
      reasons: {
        COUNT_VARIANCE: 'Count variance',
        DAMAGE: 'Damaged stock',
        LOSS: 'Missing stock',
        FOUND: 'Extra stock found',
        EXPIRY: 'Expired stock',
        CORRECTION: 'Prior recording correction',
        OTHER: 'Other reason'
      }
    }
  }[language]

  const [page, setPage] = useState(1)

  const [lineId, setLineId] = useState('')
  const [quantity, setQuantity] = useState('')

  const [reason, setReason] = useState<Reason>('COUNT_VARIANCE')

  const [accept, setAccept] = useState(true)
  const [confirmed, setConfirmed] = useState(false)

  const [validationError, setValidationError] = useState<string | null>(null)

  const mutation = useInventoryMutation()

  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const query: StockCountLineListRequest = {
    stockCountId: count.id,
    page,
    pageSize: 25
  }

  const lines = useInventoryPage<CountDisplayLine, StockCountLineListRequest>(
    identityKey,
    query,
    (request) =>
      inventoryRpc<InventoryPagedResult<CountDisplayLine>>(STOCK_COUNT_METHODS.LINES, request),
    (row) => isMatchingCountLine(row, count),
    count.version
  )

  const line = lines.items.find((item) => item.id === lineId)

  const blind = count.isBlindCount && !['SUBMITTED', 'APPROVED', 'POSTED'].includes(count.status)

  const working = count.status === 'IN_PROGRESS'

  const posted = count.status === 'POSTED'

  const editable = canManage && working && !mutation.saving && !lines.loading && !lines.error

  const totalPages = Math.max(1, Math.ceil(lines.total / 25))

  const progress =
    count.expectedLineCount > 0
      ? Math.max(0, Math.min(100, (count.countedLineCount / count.expectedLineCount) * 100))
      : 0

  const incomplete =
    count.expectedLineCount < 1 || count.countedLineCount !== count.expectedLineCount

  const visibleReviewRequired = lines.items.some(
    (row) => row.requiresReview || (row.status !== 'COUNTED' && row.status !== 'ACCEPTED')
  )

  const scaled = line ? parseCountQuantity(quantity, line.quantityScale) : null

  const quantityValid = scaled !== null && (count.type !== 'OPENING' || scaled !== '0')

  const difference =
    !blind && line && quantityValid && scaled !== null && line.expectedQuantityScaled !== null
      ? BigInt(scaled) - BigInt(line.expectedQuantityScaled)
      : null

  function unitName(row: CountDisplayLine): string {
    return findPresetUnit(row.unitCode)?.names[language] ?? row.unitName
  }

  function amount(value: string | null, row: CountDisplayLine): string {
    return inventoryFormatScaled(value, row.quantityScale)
  }

  function varianceText(value: string | null, row: CountDisplayLine): string {
    if (value === null) return '—'

    const number = BigInt(value)

    if (number === 0n) {
      return labels.matched
    }

    return `${number < 0n ? labels.shortage : labels.surplus} · ${inventoryFormatScaled(
      (number < 0n ? -number : number).toString(),
      row.quantityScale
    )}`
  }

  function selectLine(row: CountDisplayLine): void {
    if (!editable) return

    setLineId(row.id)

    setQuantity(row.countedQuantityScaled === null ? '' : amount(row.countedQuantityScaled, row))

    setReason('COUNT_VARIANCE')
    setAccept(true)
    setConfirmed(false)
    setValidationError(null)

    mutation.clearError()
  }

  function clearSelection(): void {
    setLineId('')
    setQuantity('')
    setConfirmed(false)
    setValidationError(null)
    mutation.clearError()
  }

  function complete(result: StockCountRecord, expected: StockCountRecord['status']): void {
    if (!mounted.current) return

    if (
      !result ||
      result.id !== count.id ||
      result.tenantId !== count.tenantId ||
      result.legalEntityId !== count.legalEntityId ||
      result.branchId !== count.branchId ||
      result.warehouseId !== count.warehouseId ||
      result.countCode !== count.countCode ||
      result.type !== count.type ||
      result.version !== count.version + 1 ||
      result.status !== expected
    ) {
      setValidationError('errors.invalidResponse')
      return
    }

    clearSelection()
    onSaved(result)
  }

  async function execute(operation: Operation): Promise<void> {
    if (!canManage || mutation.saving) return

    if ((operation === 'APPROVE' || operation === 'POST') && !canApprove) return

    const requiredStatus = {
      START: 'DRAFT',
      SUBMIT: 'IN_PROGRESS',
      APPROVE: 'SUBMITTED',
      POST: 'APPROVED'
    } as const

    if (count.status !== requiredStatus[operation]) {
      return
    }

    if (
      operation === 'SUBMIT' &&
      (incomplete || visibleReviewRequired || lines.loading || lines.error)
    )
      return

    if (operation !== 'START' && !confirmed) {
      setValidationError('errors.confirmRequired')
      return
    }

    const request = {
      countId: count.id,
      version: count.version
    }

    if (!isInventoryCountVersionRequest(request)) {
      setValidationError('errors.invalidForm')
      return
    }

    setValidationError(null)

    try {
      const result = await mutation.execute(() => {
        switch (operation) {
          case 'START':
            return inventoryApi.startCount(request)

          case 'SUBMIT':
            return inventoryApi.submitCount(request)

          case 'APPROVE':
            return inventoryApi.approveCount(request)

          case 'POST':
            return inventoryApi.postCount(request)
        }
      })

      complete(result, nextStatuses[operation])
    } catch {
      return
    }
  }

  async function measure(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (
      !editable ||
      !line ||
      !quantityValid ||
      scaled === null ||
      !['PENDING', 'COUNTED', 'REJECTED'].includes(line.status)
    )
      return

    const request = {
      countId: count.id,
      version: count.version,

      measurement: {
        lineId: line.id,
        version: line.version,

        countedQuantityScaled: scaled,
        quantityScale: line.quantityScale,

        countAttemptNumber: line.countAttemptNumber + 1
      }
    }

    if (!isInventoryCountMeasureRequest(request)) {
      setValidationError('errors.invalidForm')
      return
    }

    setValidationError(null)

    try {
      const result = await mutation.execute(() => inventoryApi.measureCount(request))

      complete(result, 'IN_PROGRESS')
    } catch {
      return
    }
  }

  async function review(): Promise<void> {
    if (!editable || !line || line.status !== 'REVIEW_REQUIRED') return

    if (!confirmed) {
      setValidationError('errors.confirmRequired')
      return
    }

    const request = {
      countId: count.id,
      version: count.version,
      lineId: line.id,
      lineVersion: line.version,
      accept,
      reasonCode: reason
    }

    if (!isInventoryCountReviewRequest(request)) {
      setValidationError('errors.invalidForm')
      return
    }

    setValidationError(null)

    try {
      const result = await mutation.execute(() => inventoryApi.reviewCount(request))

      complete(result, 'IN_PROGRESS')
    } catch {
      return
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ClipboardCheck size={23} aria-hidden="true" />

          <div>
            <h2 className="text-lg font-bold">
              {count.type === 'OPENING' ? labels.opening : labels.title}
            </h2>

            <bdi className="text-sm text-content-secondary">{count.countCode}</bdi>
          </div>
        </div>

        <span className="rounded-full bg-surface-secondary px-3 py-1 text-xs font-medium">
          {t(`countStatuses.${count.status}`)}
        </span>
      </header>

      <div className="rounded-xl border border-line p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">{labels.progress}</p>

          <bdi className="text-sm tabular-nums">
            {count.countedLineCount}
            {' / '}
            {count.expectedLineCount}
          </bdi>
        </div>

        <progress
          className="mt-3 h-2 w-full accent-brand"
          value={progress}
          max={100}
          aria-label={labels.progress}
        />
      </div>

      {blind && (
        <p className="rounded-xl bg-surface-secondary p-3 text-xs leading-6 text-content-secondary">
          {labels.blind}
        </p>
      )}

      {count.status === 'DRAFT' && (
        <div className="space-y-3">
          <p className="text-sm">{labels.pending}</p>

          <button
            type="button"
            disabled={!canManage || mutation.saving}
            className={inventoryUiButton}
            onClick={() => void execute('START')}
          >
            {t('actions.startCount')}
          </button>
        </div>
      )}

      {count.status !== 'DRAFT' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{t('fields.lines')}</h3>

            <button
              type="button"
              className={inventoryUiButton}
              disabled={lines.loading || mutation.saving}
              onClick={() => {
                clearSelection()
                lines.refresh()
              }}
            >
              <RefreshCw size={15} className="me-2 inline" aria-hidden="true" />

              {t('actions.refresh')}
            </button>
          </div>

          {lines.loading && (
            <p role="status" className="text-sm">
              {t('messages.loading')}
            </p>
          )}

          {lines.error && (
            <p role="alert" className="text-sm text-danger">
              {t(lines.error, {
                defaultValue: t('errors.INTERNAL_ERROR')
              })}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-surface-secondary text-xs text-content-secondary">
                <tr>
                  <th scope="col" className="p-3 text-start">
                    #
                  </th>

                  <th scope="col" className="p-3 text-start">
                    {t('fields.product')}
                  </th>

                  <th scope="col" className="p-3 text-start">
                    {labels.unit}
                  </th>

                  {!blind && (
                    <th scope="col" className="p-3 text-start">
                      {t('fields.expected')}
                    </th>
                  )}

                  <th scope="col" className="p-3 text-start">
                    {t('fields.counted')}
                  </th>

                  {!blind && (
                    <th scope="col" className="p-3 text-start">
                      {t('fields.variance')}
                    </th>
                  )}

                  <th scope="col" className="p-3 text-start">
                    {t('fields.status')}
                  </th>

                  {working && canManage && (
                    <th scope="col" className="p-3 text-start">
                      {t('fields.actions')}
                    </th>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {lines.items.map((row) => {
                  const measurable = ['PENDING', 'COUNTED', 'REJECTED'].includes(row.status)

                  return (
                    <tr
                      key={row.id}
                      className={
                        row.id === lineId ? 'bg-surface-secondary' : 'hover:bg-surface-secondary/40'
                      }
                    >
                      <td className="p-3 tabular-nums">{row.lineNumber}</td>

                      <td className="min-w-48 p-3">
                        <p className="font-semibold">{row.productName}</p>

                        <bdi className="block text-xs text-content-secondary">
                          {row.productCode}
                        </bdi>

                        {row.variantLabel && (
                          <p className="mt-1 text-xs text-content-secondary">{row.variantLabel}</p>
                        )}

                        {(row.locationLabel || row.binLabel) && (
                          <p className="text-xs text-content-secondary">
                            {labels.position}:{' '}
                            {[row.locationLabel, row.binLabel].filter(Boolean).join(' / ')}
                          </p>
                        )}

                        {row.lotLabel && (
                          <p className="text-xs text-content-secondary">
                            {labels.lot}: {row.lotLabel}
                          </p>
                        )}

                        {row.serialLabel && (
                          <p className="text-xs text-content-secondary">
                            {labels.serial}: {row.serialLabel}
                          </p>
                        )}
                      </td>

                      <td className="p-3">{unitName(row)}</td>

                      {!blind && (
                        <td className="p-3 tabular-nums">
                          <bdi>{amount(row.expectedQuantityScaled, row)}</bdi>
                        </td>
                      )}

                      <td className="p-3 font-semibold tabular-nums">
                        <bdi>{amount(row.countedQuantityScaled, row)}</bdi>
                      </td>

                      {!blind && (
                        <td className="p-3">{varianceText(row.varianceQuantityScaled, row)}</td>
                      )}

                      <td className="p-3">
                        <span className="rounded-full bg-surface-secondary px-2 py-1 text-xs">
                          {t(`countLineStatuses.${row.status}`)}
                        </span>
                      </td>

                      {working && canManage && (
                        <td className="p-3">
                          {(measurable || row.status === 'REVIEW_REQUIRED') && (
                            <button
                              type="button"
                              className={inventoryUiButton}
                              disabled={!editable}
                              onClick={() => selectLine(row)}
                            >
                              {row.status === 'REVIEW_REQUIRED'
                                ? labels.inspect
                                : row.status === 'PENDING'
                                  ? labels.edit
                                  : labels.remeasure}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>

            {!lines.loading && !lines.error && lines.items.length === 0 && (
              <p className="p-6 text-center text-sm text-content-secondary">
                {t('messages.empty')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span>
              {t('pagination.total', {
                total: lines.total
              })}
            </span>

            <div className="flex items-center gap-3">
              <button
                type="button"
                className={inventoryUiButton}
                disabled={page <= 1 || lines.loading || mutation.saving}
                onClick={() => {
                  clearSelection()
                  setPage((old) => old - 1)
                }}
              >
                {t('actions.previous')}
              </button>

              <bdi>
                {page} / {totalPages}
              </bdi>

              <button
                type="button"
                className={inventoryUiButton}
                disabled={page >= totalPages || lines.loading || mutation.saving || !!lines.error}
                onClick={() => {
                  clearSelection()
                  setPage((old) => old + 1)
                }}
              >
                {t('actions.next')}
              </button>
            </div>
          </div>
        </>
      )}

      {line && working && canManage && (
        <div className="space-y-4 rounded-xl border border-line bg-surface-secondary p-4">
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-semibold">{line.productName}</h3>

              <p className="text-xs text-content-secondary">
                {line.productCode}
                {' · '}
                {unitName(line)}
              </p>
            </div>

            <button
              type="button"
              className={inventoryUiButton}
              disabled={mutation.saving}
              onClick={clearSelection}
            >
              {t('actions.cancel')}
            </button>
          </header>

          {line.status === 'REVIEW_REQUIRED' ? (
            <fieldset disabled={!editable} className="space-y-3">
              <p className="text-sm">{labels.reviewHelp}</p>

              {!blind && (
                <p className="font-semibold">{varianceText(line.varianceQuantityScaled, line)}</p>
              )}

              <label className="block text-sm">
                {t('fields.reasonCode')}

                <select
                  value={reason}
                  className={inventoryUiControl}
                  onChange={(event) => {
                    const next = reasons.find((item) => item === event.target.value)

                    if (next) {
                      setReason(next)
                      setConfirmed(false)
                    }
                  }}
                >
                  {reasons.map((item) => (
                    <option key={item} value={item}>
                      {labels.reasons[item]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                {t('fields.reviewOutcome')}

                <select
                  className={inventoryUiControl}
                  value={accept ? 'ACCEPT' : 'REJECT'}
                  onChange={(event) => {
                    setAccept(event.target.value === 'ACCEPT')

                    setConfirmed(false)
                  }}
                >
                  <option value="ACCEPT">{t('actions.acceptVariance')}</option>

                  <option value="REJECT">{t('actions.rejectVariance')}</option>
                </select>
              </label>

              <InventoryExplicitConfirmation
                checked={confirmed}
                onChange={setConfirmed}
                disabled={mutation.saving}
              />

              <button
                type="button"
                className={inventoryUiButton}
                disabled={!confirmed || !editable}
                onClick={() => void review()}
              >
                {t('actions.review')}
              </button>
            </fieldset>
          ) : (
            <form className="space-y-3" onSubmit={(event) => void measure(event)}>
              <fieldset disabled={!editable} className="space-y-3">
                <label className="block text-sm font-medium">
                  {labels.actual}
                  {' — '}
                  {unitName(line)}

                  <input
                    className={`${inventoryUiControl} mt-1`}
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    required
                    maxLength={48}
                    value={quantity}
                    placeholder="0"
                    onChange={(event) => {
                      setQuantity(event.target.value)
                      setValidationError(null)
                    }}
                  />
                </label>

                {quantity.trim() !== '' && !quantityValid && (
                  <p className="text-xs text-danger">{labels.invalidQuantity}</p>
                )}

                {!blind && difference !== null && (
                  <div className="rounded-xl border border-line bg-surface p-3">
                    <p className="text-xs text-content-secondary">{t('fields.variance')}</p>

                    <p className="mt-1 font-semibold">
                      {varianceText(difference.toString(), line)}
                      {' · '}
                      {unitName(line)}
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  className={inventoryUiButton}
                  disabled={!editable || !quantityValid}
                >
                  <Save size={16} className="me-2 inline" aria-hidden="true" />

                  {labels.measure}
                </button>
              </fieldset>
            </form>
          )}
        </div>
      )}

      {working && (
        <div className="space-y-3 border-t border-line pt-4">
          {(incomplete || visibleReviewRequired) && (
            <p className="text-xs text-content-secondary">{labels.incomplete}</p>
          )}

          {!incomplete && !visibleReviewRequired && !line && (
            <InventoryExplicitConfirmation
              checked={confirmed}
              onChange={setConfirmed}
              disabled={mutation.saving}
            />
          )}

          <button
            type="button"
            className={inventoryUiButton}
            disabled={
              !canManage ||
              mutation.saving ||
              incomplete ||
              visibleReviewRequired ||
              lines.loading ||
              !!lines.error ||
              !!line ||
              !confirmed
            }
            onClick={() => void execute('SUBMIT')}
          >
            {t('actions.submitCount')}
          </button>
        </div>
      )}

      {(count.status === 'SUBMITTED' || count.status === 'APPROVED') && (
        <div className="space-y-3 border-t border-line pt-4">
          <p className="text-xs leading-6 text-content-secondary">{labels.approvalHelp}</p>

          <InventoryExplicitConfirmation
            checked={confirmed}
            onChange={setConfirmed}
            disabled={mutation.saving}
          />

          <button
            type="button"
            disabled={!canManage || !canApprove || mutation.saving || !confirmed}
            className={inventoryUiButton}
            onClick={() => void execute(count.status === 'SUBMITTED' ? 'APPROVE' : 'POST')}
          >
            {t(count.status === 'SUBMITTED' ? 'actions.approveCount' : 'actions.postCount')}
          </button>
        </div>
      )}

      {posted && (
        <p className="rounded-xl bg-surface-secondary p-3 text-sm text-content-secondary">
          {labels.readOnly}
        </p>
      )}

      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={validationError ?? mutation.error}
      />

      <button
        type="button"
        className={inventoryUiButton}
        disabled={mutation.saving}
        onClick={onCancel}
      >
        {t('actions.close')}
      </button>
    </section>
  )
}

export default function InventoryCountWorkflowForm(
  props: InventoryCountWorkflowFormProps
): React.JSX.Element {
  return (
    <CountContent
      key={JSON.stringify([
        props.identityKey,
        props.count.id,
        props.count.version,
        props.canManage,
        props.canApprove
      ])}
      {...props}
    />
  )
}
