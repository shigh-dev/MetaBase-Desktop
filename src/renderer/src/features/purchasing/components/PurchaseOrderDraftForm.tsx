// src/renderer/src/features/purchasing/components/PurchaseOrderDraftForm.tsx
import { useState } from 'react'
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

  const [warehouseId, setWarehouseId] = useState(initial?.receivingWarehouseId ?? '')

  const [description, setDescription] = useState(initial?.description ?? '')

  const [partialDelivery, setPartialDelivery] = useState(initial?.allowPartialDelivery ?? true)

  const [lines, setLines] = useState<readonly PurchaseOrderLineDraft[]>(() =>
    initial
      ? initial.lines.map((line) => ({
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
          unitPriceScale: line.unitPriceScale
        }))
      : [newPurchaseOrderLine()]
  )

  const [idempotencyKey] = useState(() => crypto.randomUUID())

  const [validation, setValidation] = useState<string | null>(null)

  const mutation = usePurchasingMutation()

  const disabled = !canManage || mutation.saving || (!!initial && initial.status !== 'DRAFT')

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (disabled) return

    const fields = {
      supplierPartyId,
      receivingWarehouseId: warehouseId || null,
      description: description.trim() || null,
      allowPartialDelivery: partialDelivery,
      lines
    }

    const request: CreatePurchaseOrderRequest | ReplaceDraftPurchaseOrderRequest = initial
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
        }

    if (
      !(initial
        ? isReplaceDraftPurchaseOrderRequest(request)
        : isCreatePurchaseOrderRequest(request))
    ) {
      setValidation('errors.invalidForm')
      return
    }

    setValidation(null)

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

      onSaved(saved)
    } catch {
      return
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className={`${purchasingUiCard} space-y-4`}>
      <h2 className="text-lg font-bold">
        {t(initial ? 'forms.editOrder' : 'forms.createOrder')}

        {initial && <bdi className="ms-2 text-sm text-content-secondary">{initial.orderCode}</bdi>}
      </h2>

      <fieldset disabled={disabled} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <PurchaseResourcePicker
            identityKey={identityKey}
            scope={scope}
            kind="SUPPLIER"
            label={text.supplier}
            value={supplierPartyId}
            disabled={disabled}
            onSelect={(row) => setSupplierPartyId(row?.id ?? '')}
          />

          <PurchaseResourcePicker
            identityKey={identityKey}
            scope={scope}
            kind="WAREHOUSE"
            label={text.warehouse}
            value={warehouseId}
            disabled={disabled}
            optional
            onSelect={(row) => setWarehouseId(row?.id ?? '')}
          />
        </div>

        <PurchaseOrderLineEditor
          identityKey={identityKey}
          scope={scope}
          lines={lines}
          disabled={disabled}
          onChange={setLines}
        />

        <label className="block text-sm">
          {text.notes}

          <textarea
            className={purchasingUiControl}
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
        </label>
      </fieldset>

      {mutation.saving && (
        <p role="status" className="text-sm text-content-secondary">
          {text.saving}
        </p>
      )}

      <PurchasingWorkflowFeedback error={validation ?? mutation.error} />

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className={purchasingUiButton}
          disabled={mutation.saving}
          onClick={onCancel}
        >
          {t('actions.cancel')}
        </button>

        <button
          type="submit"
          className={`${purchasingUiButton} bg-brand text-white`}
          disabled={disabled || !supplierPartyId}
        >
          {t('actions.saveDraft')}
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
