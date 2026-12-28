// src/renderer/src/features/purchasing/components/PurchaseOrderDraftForm.tsx
import { useEffect, useRef, useState } from 'react'
import { Save, X } from 'lucide-react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  isCreatePurchaseOrderRequest,
  isReplaceDraftPurchaseOrderRequest
} from '../../../../../shared/contracts/purchase-orders'
import type {
  PurchaseOrderRecord,
  PurchaseOrderLineDraft,
  CreatePurchaseOrderRequest,
  ReplaceDraftPurchaseOrderRequest
} from '../../../../../shared/contracts/purchase-orders'
import { isInventoryUuid } from '../../../../../shared/contracts/purchasing-validation'
import {
  purchasingApi,
  purchasingUiButton,
  purchasingUiCard,
  purchasingUiControl,
  usePurchasingMutation
} from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchaseOrderLineEditor, { newPurchaseOrderLine } from './PurchaseOrderLineEditor'
import PurchaseResourcePicker from './PurchaseResourcePicker'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseOrderDraftFormProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly initial?: PurchaseOrderRecord | null
  readonly canManage: boolean
  readonly onSaved: (order: PurchaseOrderRecord) => void
  readonly onCancel: () => void
}

const labels = {
  fa: {
    supplier: 'فروشنده',
    warehouse: 'گدام مقصد (اختیاری)',
    notes: 'توضیحات (اختیاری)',
    saving: 'در حال ذخیره...'
  },

  ps: {
    supplier: 'پلورونکی',
    warehouse: 'د مقصد ګدام (اختیاري)',
    notes: 'توضیحات (اختیاري)',
    saving: 'خوندي کېږي...'
  },

  en: {
    supplier: 'Supplier',
    warehouse: 'Receiving warehouse (optional)',
    notes: 'Description (optional)',
    saving: 'Saving...'
  }
} as const

function Content({
  identityKey,
  scope,
  initial = null,
  canManage,
  onSaved,
  onCancel
}: PurchaseOrderDraftFormProps) {
  const { t, i18n } = useTranslation('purchasing')

  const text =
    labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']

  const [supplierPartyId, setSupplierPartyId] = useState(initial?.supplierPartyId ?? '')


  const [description, setDescription] = useState(initial?.description ?? '')

  const [partialDelivery, setPartialDelivery] = useState(initial?.allowPartialDelivery ?? true)

  const [lines, setLines] = useState<readonly PurchaseOrderLineDraft[]>(() =>
    initial
      ? initial.lines.map((line) => {const warehouseId=line.warehouseId??initial.receivingWarehouseId;return ({
          lineKey: line.lineKey,
          productId: line.productId,
          productVariantId: line.productVariantId,
          unitId: line.unitId,
          currencyCode: line.currencyCode,
          orderedQuantityScaled: line.orderedQuantityScaled,
          quantityScale: line.quantityScale,
          baseQuantityScale: line.baseQuantityScale,
          conversionNumerator: line.conversionNumerator,
          conversionDenominator: line.conversionDenominator,
          unitPriceScaled: line.unitPriceScaled,
          unitPriceScale: line.unitPriceScale,
          ...(warehouseId?{warehouseId}:{}),
          priceListId:line.priceListId??null,priceSelectionMode:line.priceSelectionMode??'MANUAL'
        })})
      : [newPurchaseOrderLine()]
  )

  const warehouseId=lines[0]?.warehouseId??''
  const [idempotencyKey] = useState(() => crypto.randomUUID())

  const [validation, setValidation] = useState<string | null>(null)

  const mutation = usePurchasingMutation()
  const pending = useRef<CreatePurchaseOrderRequest | ReplaceDraftPurchaseOrderRequest | null>(null)
  const busy = useRef(false)
  const mounted = useRef(false)
  const [attempted, setAttempted] = useState(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const locked = attempted || mutation.saving

  const disabled = !canManage || mutation.saving || (!!initial && initial.status !== 'DRAFT')

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (disabled || busy.current || (initial && (initial.legalEntityId !== scope.legalEntityId || initial.branchId !== scope.branchId))) return

    if(!pending.current&&lines.some(line=>!line.warehouseId||!line.priceSelectionMode||!line.unitPriceScaled)){setValidation('errors.invalidForm');return}
    const fields = {
      supplierPartyId,
      receivingWarehouseId: warehouseId || null,
      description: description.trim() || null,
      allowPartialDelivery: partialDelivery,
      lines
    }

    const request: CreatePurchaseOrderRequest | ReplaceDraftPurchaseOrderRequest = pending.current ?? (initial
      ? {
          ...scope,
          ...fields,
          orderId: initial.id,
          version: initial.version
        }
      : {
          ...scope,
          ...fields,
          idempotencyKey
        })

    if (
      !(initial
        ? isReplaceDraftPurchaseOrderRequest(request)
        : isCreatePurchaseOrderRequest(request))
    ) {
      setValidation('errors.invalidForm')
      return
    }

    setValidation(null)
    pending.current = request
    setAttempted(true)
    busy.current = true

    try {
      const saved = await mutation.execute(async () => {
        const row = initial
          ? await purchasingApi.replaceDraftOrder(request as ReplaceDraftPurchaseOrderRequest)
          : await purchasingApi.createOrder(request as CreatePurchaseOrderRequest)

        if (
          !row ||
          !isInventoryUuid(row.id) ||
          row.legalEntityId !== scope.legalEntityId ||
          row.branchId !== scope.branchId ||
          row.status !== 'DRAFT' ||
          row.supplierPartyId !== supplierPartyId ||
          row.receivingWarehouseId !== (warehouseId || null) ||
          row.description !== fields.description || row.allowPartialDelivery !== fields.allowPartialDelivery ||
          row.expectedLineCount !== lines.length ||
          !Array.isArray(row.lines) ||
          row.lines.length !== lines.length ||
          !row.lines.every((savedLine, index) => {
            const expected = lines[index]

            return (
              savedLine.lineKey === expected.lineKey &&
              savedLine.productId === expected.productId &&
              isInventoryUuid(savedLine.productVariantId) &&
              (expected.productVariantId === null ||
                savedLine.productVariantId === expected.productVariantId) &&
              savedLine.unitId === expected.unitId &&
              savedLine.orderedQuantityScaled === expected.orderedQuantityScaled &&
              savedLine.quantityScale === expected.quantityScale &&
              savedLine.baseQuantityScale === expected.baseQuantityScale &&
              savedLine.conversionNumerator === expected.conversionNumerator &&
              savedLine.conversionDenominator === expected.conversionDenominator &&
              savedLine.currencyCode === expected.currencyCode &&
              savedLine.unitPriceScaled === expected.unitPriceScaled &&
              savedLine.unitPriceScale === expected.unitPriceScale
            )
          }) ||
          (initial
            ? row.id !== initial.id ||
              row.orderCode !== initial.orderCode ||
              row.version !== initial.version + 1
            : row.version !== 1 || !/^PO-\d{6,12}$/.test(row.orderCode))
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        return row
      })

      if (mounted.current) onSaved(saved)
    } catch {
      return
    } finally { busy.current = false }
  }

  return (
    <form onSubmit={(event) => void save(event)} className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
      <h2 className="text-lg font-bold">
        {t(initial ? 'forms.editOrder' : 'forms.createOrder')}

        {initial && <bdi className="ms-2 text-sm text-content-secondary">{initial.orderCode}</bdi>}
      </h2>

      <fieldset disabled={disabled || locked} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <PurchaseResourcePicker
            identityKey={identityKey}
            scope={scope}
            kind="SUPPLIER"
            label={text.supplier}
            value={supplierPartyId}
            disabled={disabled || locked}
            onSelect={(row) => setSupplierPartyId(row?.id ?? '')}
          />

        </div>

        <PurchaseOrderLineEditor
          identityKey={identityKey}
          scope={scope}
          lines={lines}
          disabled={disabled || locked || !supplierPartyId}
          onChange={setLines}
        />

        <details className="rounded-app-md border border-line p-3"><summary className="cursor-pointer text-sm">{text.notes}</summary><label className="mt-2 block text-sm">
          {text.notes}

          <textarea
            className={`${purchasingUiControl} rounded-app-md!`}
            maxLength={1000}
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={partialDelivery}
            onChange={(event) => setPartialDelivery(event.target.checked)}
          />

          {t('fields.allowPartialDelivery')}
        </label></details>
      </fieldset>

      {mutation.saving && (
        <p role="status" className="text-sm text-content-secondary">
          {text.saving}
        </p>
      )}

      <PurchasingWorkflowFeedback error={validation ?? mutation.error} />
      {attempted && !mutation.saving && <p role="status" className="text-xs text-content-secondary">{i18n.language.startsWith('en') ? 'Retry the same request or close and review the order before creating a new one.' : i18n.language.startsWith('ps') ? 'هماغه غوښتنه بیا وازمویئ، یا امر وګورئ.' : 'همان درخواست را تکرار کنید یا پیش از ثبت جدید سفارش را بررسی کنید.'}</p>}

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`}
          disabled={mutation.saving}
          onClick={onCancel}
        >
          <span className="inline-flex items-center gap-2"><X size={16} aria-hidden="true"/>{t('actions.cancel')}</span>
        </button>

        <button
          type="submit"
          className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1! bg-brand! text-on-brand! hover:bg-brand-hover!`}
          disabled={disabled || !supplierPartyId}
        >
          <span className="inline-flex items-center gap-2"><Save size={16} aria-hidden="true"/>{attempted ? (i18n.language.startsWith('ps') ? 'بیا هڅه' : i18n.language.startsWith('en') ? 'Retry same request' : 'تلاش مجدد همان درخواست') : t('actions.saveDraft')}</span>
        </button>
      </div>
    </form>
  )
}

export default function PurchaseOrderDraftForm(props: PurchaseOrderDraftFormProps) {
  return (
    <Content
      key={JSON.stringify([
        props.identityKey,
        props.scope.legalEntityId,
        props.scope.branchId,
        props.initial?.id,
        props.initial?.version,
        props.canManage
      ])}
      {...props}
    />
  )
}
