import { formatDisplayScaled, formatDocumentMoney } from '../../../lib/number-format'
// src/renderer/src/features/inventory/components/InventoryCountWorkflowForm.tsx
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Play,
  RefreshCw,
  Save,
  Send,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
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
      title: 'شمارش موجودی',
      opening: 'سند موجودی اولیه',
      unit: 'واحد',
      actual: 'مقدار واقعی',
      progress: 'پیشرفت شمارش',
      shortage: 'کسری',
      surplus: 'اضافی',
      matched: 'بدون اختلاف',
      measure: 'ذخیره مقدار',
      edit: 'ثبت مقدار',
      remeasure: 'شمارش مجدد',
      inspect: 'بررسی اختلاف',
      invalidQuantity: 'مقدار معتبر وارد کنید.',
      incomplete: 'ابتدا تمام اقلام را شمارش و اختلاف‌ها را بررسی کنید.',
      reasons: {
        COUNT_VARIANCE: 'اختلاف شمارش',
        DAMAGE: 'جنس آسیب‌دیده',
        LOSS: 'کسری یا مفقودی',
        FOUND: 'جنس اضافی',
        EXPIRY: 'انقضا',
        CORRECTION: 'اصلاح ثبت قبلی',
        OTHER: 'سایر دلایل'
      }
    },
    ps: {
      title: 'د زېرمې شمېرنه',
      opening: 'د لومړنۍ زېرمې سند',
      unit: 'واحد',
      actual: 'واقعي مقدار',
      progress: 'د شمېرنې پرمختګ',
      shortage: 'کموالی',
      surplus: 'زیاتوالی',
      matched: 'بې توپیره',
      measure: 'مقدار خوندي کول',
      edit: 'مقدار ثبتول',
      remeasure: 'بیا شمېرنه',
      inspect: 'توپیر کتل',
      invalidQuantity: 'معتبر مقدار ولیکئ.',
      incomplete: 'لومړی ټول توکي وشمېرئ او توپیرونه وڅېړئ.',
      reasons: {
        COUNT_VARIANCE: 'د شمېرنې توپیر',
        DAMAGE: 'زیانمن جنس',
        LOSS: 'کموالی یا ورکېدل',
        FOUND: 'اضافي جنس',
        EXPIRY: 'د مودې پای',
        CORRECTION: 'د مخکیني ثبت سمون',
        OTHER: 'نور دلیلونه'
      }
    },
    en: {
      title: 'Stock count',
      opening: 'Opening stock document',
      unit: 'Unit',
      actual: 'Actual quantity',
      progress: 'Count progress',
      shortage: 'Shortage',
      surplus: 'Surplus',
      matched: 'No variance',
      measure: 'Save quantity',
      edit: 'Record quantity',
      remeasure: 'Recount',
      inspect: 'Review variance',
      invalidQuantity: 'Enter a valid quantity.',
      incomplete: 'Count all items and review variances first.',
      reasons: {
        COUNT_VARIANCE: 'Count variance',
        DAMAGE: 'Damaged stock',
        LOSS: 'Missing stock',
        FOUND: 'Extra stock',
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
    count.status === 'DRAFT' ? null : query,
    (request) =>
      inventoryRpc<InventoryPagedResult<CountDisplayLine>>(
        STOCK_COUNT_METHODS.LINES,
        request
      ),
    (row) => isMatchingCountLine(row, count),
    count.version,
    true
  )

  useEffect(() => {
    setLineId('')
    setQuantity('')
    setConfirmed(false)
    setValidationError(null)
  }, [count.version])

  const line = lines.items.find((item) => item.id === lineId)

  const blind =
    count.isBlindCount &&
    !['SUBMITTED', 'APPROVED', 'POSTED'].includes(count.status)

  const working = count.status === 'IN_PROGRESS'

  const editable =
    canManage && working && !mutation.saving && !lines.loading && !lines.error

  const totalPages = Math.max(1, Math.ceil(lines.total / 25))

  useEffect(() => {
    if (!lines.loading && !lines.error && page > totalPages) {
      setPage(totalPages)
      setLineId('')
      setConfirmed(false)
    }
  }, [lines.loading, lines.error, page, totalPages])

  const progress =
    count.expectedLineCount > 0
      ? Math.max(
          0,
          Math.min(
            100,
            (count.countedLineCount / count.expectedLineCount) * 100
          )
        )
      : 0

  const incomplete =
    count.expectedLineCount < 1 ||
    count.countedLineCount !== count.expectedLineCount

  const visibleReviewRequired = lines.items.some(
    (row) =>
      row.requiresReview ||
      (row.status !== 'COUNTED' && row.status !== 'ACCEPTED')
  )

  const scaled = line ? parseCountQuantity(quantity, line.quantityScale) : null

  const quantityValid =
    scaled !== null && (count.type !== 'OPENING' || scaled !== '0')

  const difference =
    !blind &&
    line &&
    quantityValid &&
    scaled !== null &&
    line.expectedQuantityScaled !== null
      ? BigInt(scaled) - BigInt(line.expectedQuantityScaled)
      : null

  function unitName(row: CountDisplayLine): string {
    return findPresetUnit(row.unitCode)?.names[language] ?? row.unitName
  }

  function amount(value: string | null, row: CountDisplayLine): string {
    return formatDisplayScaled(value, row.quantityScale)
  }

  function varianceText(value: string | null, row: CountDisplayLine): string {
    if (value === null) return '—'

    const number = BigInt(value)

    if (number === 0n) return labels.matched

    return `${
      number < 0n ? labels.shortage : labels.surplus
    } · ${formatDisplayScaled(
      (number < 0n ? -number : number).toString(),
      row.quantityScale
    )}`
  }

  function selectLine(row: CountDisplayLine): void {
    if (!editable) return

    setLineId(row.id)
    setQuantity(
      row.countedQuantityScaled === null
        ? ''
        : inventoryFormatScaled(row.countedQuantityScaled, row.quantityScale)
    )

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

  function complete(
    result: StockCountRecord,
    expected: StockCountRecord['status']
  ): void {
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

    if (count.status !== requiredStatus[operation]) return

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
      const result = await mutation.execute(() =>
        inventoryApi.measureCount(request)
      )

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
      const result = await mutation.execute(() =>
        inventoryApi.reviewCount(request)
      )

      complete(result, 'IN_PROGRESS')
    } catch {
      return
    }
  }

  return (
    <section className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
            <ClipboardCheck
              size={20}
              aria-hidden="true"
              className="text-content-secondary"
            />
            {count.type === 'OPENING' ? labels.opening : labels.title}
          </h2>
          <bdi className="text-sm text-content-secondary">
            {count.countCode}
          </bdi>
        </div>

        <span className="rounded-app-sm bg-surface-secondary px-3 py-1 text-sm">
          {t(`countStatuses.${count.status}`)}
        </span>
      </header>

      {count.status === 'DRAFT' ? (
        <button
          type="button"
          className={`${inventoryUiButton} bg-brand text-white inline-flex items-center justify-center gap-2`}
          disabled={!canManage || mutation.saving}
          onClick={() => void execute('START')}
        >
          <Play size={16} aria-hidden="true" />
          {t('actions.startCount')}
        </button>
      ) : (
        <>
          <div>
            <div className="flex justify-between gap-2 text-sm">
              <span>{labels.progress}</span>
              <bdi>
                {count.countedLineCount}/{count.expectedLineCount}
              </bdi>
            </div>

            <progress
              className="h-2 w-full accent-brand"
              value={progress}
              max={100}
              aria-label={labels.progress}
            />
          </div>

          <div className="flex items-center justify-between">
            <h3 className="font-medium">{t('fields.lines')}</h3>

            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              disabled={lines.loading || mutation.saving}
              onClick={() => {
                clearSelection()
                lines.refresh()
              }}
              aria-label={t('actions.refresh')}
              title={t('actions.refresh')}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          </div>

          {lines.loading && (
            <p role="status" className="text-sm">
              {t('messages.loading')}
            </p>
          )}

          {lines.error && (
            <p role="alert" className="text-danger">
              {t(lines.error)}
            </p>
          )}

          <div className="mb-pro-table-scroll rounded-app-md border border-line">
            <table className="mb-pro-table text-start w-full min-w-[600px]" data-density="compact">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  {[
                    t('fields.product'),
                    labels.unit,
                    ...(!blind ? [t('fields.expected')] : []),
                    t('fields.counted'),
                    ...(!blind ? [t('fields.variance')] : []),
                    t('fields.status'),
                    ...(working && canManage ? [t('fields.actions')] : [])
                  ].map((v, i) => (
                    <th
                      key={i}
                      scope="col"
                      data-align={[t('fields.expected'),t('fields.counted'),t('fields.variance')].includes(v)?'end':undefined}
                      className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                    >
                      {v}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {lines.items.map((row) => (
                  <tr
                    key={row.id}
                    data-selected={lineId===row.id} className={lineId === row.id ? 'bg-surface-secondary' : ''}
                  >
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.productName}</p>
                      <bdi className="text-xs text-content-secondary">
                        {row.productCode}
                      </bdi>
                      <p className="text-xs text-content-secondary">
                        {[
                          row.variantLabel,
                          row.locationLabel,
                          row.binLabel,
                          row.lotLabel,
                          row.serialLabel
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </td>

                    <td className="px-3 py-2">{unitName(row)}</td>

                    {!blind && (
                      <td className="mb-pro-number px-3 py-2" data-numeric="true">
                        <bdi>{amount(row.expectedQuantityScaled, row)}</bdi>
                      </td>
                    )}

                    <td className="mb-pro-number px-3 py-2" data-numeric="true">
                      <bdi>{amount(row.countedQuantityScaled, row)}</bdi>
                      {row.openingUnitCostMinor !== null && <p className="text-xs text-content-secondary">
                        {t('openingUnitCost')} <bdi>{row.openingCostCurrencyCode ? formatDocumentMoney(row.openingUnitCostMinor,row.openingCostCurrencyCode,{[row.openingCostCurrencyCode]:row.openingCostScale??undefined},language==='en'?'minor units':language==='ps'?'فرعي واحدونه':'واحد فرعی ارز') : '—'}</bdi>
                        {row.openingFx && row.openingFx.baseCurrencyCode !== row.openingCostCurrencyCode && <span className="block">{t('openingExchangeRate')} <bdi>1 {row.openingCostCurrencyCode} = {row.openingFx.rate} {row.openingFx.baseCurrencyCode}</bdi></span>}
                      </p>}
                    </td>

                    {!blind && (
                      <td className="px-3 py-2 mb-pro-number" data-align="end">
                        {varianceText(row.varianceQuantityScaled, row)}
                      </td>
                    )}

                    <td className="px-3 py-2">
                      {t(`countLineStatuses.${row.status}`)}
                    </td>

                    {working && canManage && (
                      <td className="px-3 py-2">
                        {[
                          'PENDING',
                          'COUNTED',
                          'REJECTED',
                          'REVIEW_REQUIRED'
                        ].includes(row.status) && (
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
                ))}

                {!lines.loading && !lines.error && !lines.items.length && (
                  <tr>
                    <td
                      colSpan={
                        4 + (!blind ? 2 : 0) + (working && canManage ? 1 : 0)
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

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={page <= 1 || lines.loading || mutation.saving}
                onClick={() => {
                  clearSelection()
                  setPage(page - 1)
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
                {page}/{totalPages}
              </bdi>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={
                  page >= totalPages ||
                  lines.loading ||
                  mutation.saving ||
                  !!lines.error
                }
                onClick={() => {
                  clearSelection()
                  setPage(page + 1)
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
          )}
        </>
      )}

      {line && working && canManage && (
        <section className="space-y-3 rounded-app-md border border-line bg-surface-secondary p-4">
          <header className="flex justify-between gap-2">
            <h3 className="font-semibold">
              {line.productName} · {unitName(line)}
            </h3>

            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              disabled={mutation.saving}
              onClick={clearSelection}
            >
              <X size={16} aria-hidden="true" />
              {t('actions.cancel')}
            </button>
          </header>

          {line.status === 'REVIEW_REQUIRED' ? (
            <fieldset disabled={!editable} className="space-y-3">
              {!blind && (
                <p>{varianceText(line.varianceQuantityScaled, line)}</p>
              )}

              <label className="block text-sm">
                {t('fields.reasonCode')}
                <select
                  className={inventoryUiControl}
                  value={reason}
                  onChange={(e) => {
                    const value = reasons.find((v) => v === e.target.value)

                    if (value) {
                      setReason(value)
                      setConfirmed(false)
                    }
                  }}
                >
                  {reasons.map((v) => (
                    <option key={v} value={v}>
                      {labels.reasons[v]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                {t('fields.reviewOutcome')}
                <select
                  className={inventoryUiControl}
                  value={accept ? 'ACCEPT' : 'REJECT'}
                  onChange={(e) => {
                    setAccept(e.target.value === 'ACCEPT')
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
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={!confirmed || !editable}
                onClick={() => void review()}
              >
                <ClipboardCheck size={16} aria-hidden="true" />
                {t('actions.review')}
              </button>
            </fieldset>
          ) : (
            <form className="space-y-3" onSubmit={(e) => void measure(e)}>
              <fieldset disabled={!editable} className="space-y-3">
                <label className="block text-sm">
                  {labels.actual}

                  <input
                    className={inventoryUiControl}
                    dir="ltr"
                    inputMode="decimal"
                    required
                    maxLength={48}
                    placeholder="0"
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value)
                      setValidationError(null)
                    }}
                  />
                </label>

                {quantity.trim() && !quantityValid && (
                  <p role="alert" className="text-xs text-danger">
                    {labels.invalidQuantity}
                  </p>
                )}

                {!blind && difference !== null && (
                  <p>
                    {t('fields.variance')}:{' '}
                    {varianceText(difference.toString(), line)}
                  </p>
                )}

                <button
                  type="submit"
                  className={`${inventoryUiButton} bg-brand text-white inline-flex items-center justify-center gap-2`}
                  disabled={!editable || !quantityValid}
                >
                  <Save size={16} aria-hidden="true" />
                  {labels.measure}
                </button>
              </fieldset>
            </form>
          )}
        </section>
      )}

      {working && canManage && (
        <div className="space-y-3 border-t border-line pt-3">
          {incomplete || visibleReviewRequired ? (
            <p className="text-xs text-content-secondary">
              {labels.incomplete}
            </p>
          ) : (
            !line &&
            !lines.loading &&
            !lines.error && (
              <InventoryExplicitConfirmation
                checked={confirmed}
                onChange={setConfirmed}
                disabled={mutation.saving}
              />
            )
          )}

          <button
            type="button"
            className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
            disabled={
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
            <Send size={16} aria-hidden="true" />
            {t('actions.submitCount')}
          </button>
        </div>
      )}

      {(count.status === 'SUBMITTED' || count.status === 'APPROVED') &&
        canManage &&
        canApprove && (
          <div className="space-y-3 border-t border-line pt-3">
            <InventoryExplicitConfirmation
              checked={confirmed}
              onChange={setConfirmed}
              disabled={mutation.saving}
            />

            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              disabled={mutation.saving || !confirmed}
              onClick={() =>
                void execute(count.status === 'SUBMITTED' ? 'APPROVE' : 'POST')
              }
            >
              <Check size={16} aria-hidden="true" />
              {t(
                count.status === 'SUBMITTED'
                  ? 'actions.approveCount'
                  : 'actions.postCount'
              )}
            </button>
          </div>
        )}

      <InventoryWorkflowFeedback
        saving={mutation.saving}
        error={validationError ?? mutation.error}
      />

      <button
        type="button"
        className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
        disabled={mutation.saving}
        onClick={onCancel}
      >
        <X size={16} aria-hidden="true" />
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
        props.canManage,
        props.canApprove
      ])}
      {...props}
    />
  )
}
