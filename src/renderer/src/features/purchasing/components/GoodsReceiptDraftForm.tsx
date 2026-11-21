// src\renderer\src\features\purchasing\components\GoodsReceiptDraftForm.tsx
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateGoodsReceiptDraftRequest } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { GoodsReceiptDraftLine, GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { formatPurchaseScaled, purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface GoodsReceiptDraftFormProps {
  readonly scope: PurchasingBranchScope
  readonly order: PurchaseOrderRecord
  readonly canManage: boolean
  readonly onSaved: (receipt: GoodsReceiptDraftRecord) => void
  readonly onCancel: () => void
}

export default function GoodsReceiptDraftForm({ scope, order, canManage, onSaved, onCancel }: GoodsReceiptDraftFormProps) {
  const { t } = useTranslation('purchasing')
  const [receiptCode, setReceiptCode] = useState('')
  const [warehouseId, setWarehouseId] = useState(order.receivingWarehouseId ?? '')
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [lines, setLines] = useState<readonly GoodsReceiptDraftLine[]>([])
  const [validation, setValidation] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  const setLine = (orderLineId: string, quantity: string, enabled: boolean) => {
    const existing = lines.find((item) => item.purchaseOrderLineId === orderLineId)
    if (!enabled) {
      setLines((before) => before.filter((item) => item.purchaseOrderLineId !== orderLineId))
    } else if (existing) {
      setLines((before) => before.map((item) => item.purchaseOrderLineId === orderLineId ?
        { ...item, physicallyReceivedQuantityScaled: quantity } : item))
    } else {
      setLines((before) => [...before, { lineKey: crypto.randomUUID(), purchaseOrderLineId: orderLineId,
        physicallyReceivedQuantityScaled: quantity }])
    }
  }
  const allowed = order.legalEntityId === scope.legalEntityId && order.branchId === scope.branchId &&
    ['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(order.status) && !!order.receivingWarehouseId
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || !allowed || mutation.saving) return
    const request = { ...scope, purchaseOrderId: order.id, warehouseId: warehouseId.trim(),
      receiptCode: receiptCode.trim().toUpperCase(), idempotencyKey, lines }
    if (!isCreateGoodsReceiptDraftRequest(request) ||
      warehouseId.trim() !== order.receivingWarehouseId ||
      (!order.allowPartialDelivery && lines.length !== order.lines.length)) {
      setValidation('errors.invalidForm'); return
    }
    setValidation(null)
    try {
      const receipt = await mutation.execute(() => purchasingApi.createReceipt(request))
      if (receipt.purchaseOrderId !== order.id || receipt.legalEntityId !== scope.legalEntityId ||
        receipt.branchId !== scope.branchId) { setValidation('errors.invalidResponse'); return }
      setIdempotencyKey(crypto.randomUUID())
      onSaved(receipt)
    } catch { return }
  }
  if (!allowed) return <p role="alert" className={purchasingUiCard}>{t('errors.receiptNotEligible')}</p>
  return <form onSubmit={(e) => void save(e)} className={`${purchasingUiCard} space-y-4`}>
    <h2 className="text-lg font-bold">{t('forms.createReceipt')}</h2>
    <p className="text-sm">{t('fields.purchaseOrder')}: {order.orderCode}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{t('fields.receiptCode')} *<input className={purchasingUiControl} dir="ltr" required maxLength={64}
        disabled={!canManage} value={receiptCode} onChange={(e) => setReceiptCode(e.target.value.toUpperCase())}/></label>
      <label className="text-sm">{t('fields.warehouseId')} *<input className={purchasingUiControl} dir="ltr" required maxLength={36}
        disabled={!canManage} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value.trim())}/></label>
    </div>
    <fieldset disabled={!canManage || mutation.saving} className="space-y-3">
      <legend className="font-semibold">{t('sections.receiptLines')}</legend>
      {order.lines.map((line) => {
        const current = lines.find((item) => item.purchaseOrderLineId === line.id)
        return <div key={line.id} className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!current}
            onChange={(e) => setLine(line.id, current?.physicallyReceivedQuantityScaled ?? '', e.target.checked)}/>
            {line.productNameSnapshot}</label>
          <label className="text-sm">{t('fields.physicallyReceivedQuantityScaled')}
            <input className={purchasingUiControl} dir="ltr" inputMode="numeric" required={!!current}
              disabled={!current} value={current?.physicallyReceivedQuantityScaled ?? ''}
              onChange={(e) => setLine(line.id, e.target.value.trim(), true)}/></label>
          <p className="text-xs text-content-secondary">{t('fields.ordered')}: {formatPurchaseScaled(line.orderedQuantityScaled, line.quantityScale)}</p>
        </div>
      })}</fieldset>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex gap-2"><button className={purchasingUiButton} type="submit" disabled={!canManage || mutation.saving}>{t('actions.saveDraft')}</button>
      <button className={purchasingUiButton} type="button" onClick={onCancel}>{t('actions.cancel')}</button></div>
  </form>
}
