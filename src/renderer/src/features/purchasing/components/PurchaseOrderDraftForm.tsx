// src\renderer\src\features\purchasing\components\PurchaseOrderDraftForm.tsx
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreatePurchaseOrderRequest, isReplaceDraftPurchaseOrderRequest } from '../../../../../shared/contracts/purchase-orders'
import type { PurchaseOrderRecord, PurchaseOrderLineDraft, CreatePurchaseOrderRequest, ReplaceDraftPurchaseOrderRequest } from '../../../../../shared/contracts/purchase-orders'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchaseOrderLineEditor, { newPurchaseOrderLine } from './PurchaseOrderLineEditor'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseOrderDraftFormProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly initial?: PurchaseOrderRecord | null
  readonly canManage: boolean
  readonly onSaved: (order: PurchaseOrderRecord) => void
  readonly onCancel: () => void
}

export default function PurchaseOrderDraftForm({ identityKey, scope, initial = null,
  canManage, onSaved, onCancel }: PurchaseOrderDraftFormProps) {
  const { t } = useTranslation('purchasing')
  const [orderCode, setOrderCode] = useState(initial?.orderCode ?? '')
  const [supplierPartyId, setSupplierPartyId] = useState(initial?.supplierPartyId ?? '')
  const [warehouseId, setWarehouseId] = useState(initial?.receivingWarehouseId ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [partialDelivery, setPartialDelivery] = useState(initial?.allowPartialDelivery ?? false)
  const [lines, setLines] = useState<readonly PurchaseOrderLineDraft[]>(initial ? initial.lines.map((line) => ({
    lineKey: line.lineKey, productId: line.productId, productVariantId: line.productVariantId,
    unitId: line.unitId, currencyCode: line.currencyCode, orderedQuantityScaled: line.orderedQuantityScaled,
    quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator, conversionDenominator: line.conversionDenominator,
    unitPriceScaled: line.unitPriceScaled, unitPriceScale: line.unitPriceScale
  })) : [newPurchaseOrderLine()])
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [validation, setValidation] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  useEffect(() => {
    setOrderCode(initial?.orderCode ?? '')
    setSupplierPartyId(initial?.supplierPartyId ?? '')
    setWarehouseId(initial?.receivingWarehouseId ?? '')
    setDescription(initial?.description ?? '')
    setPartialDelivery(initial?.allowPartialDelivery ?? false)
    setLines(initial ? initial.lines.map((line) => ({
      lineKey: line.lineKey, productId: line.productId, productVariantId: line.productVariantId,
      unitId: line.unitId, currencyCode: line.currencyCode, orderedQuantityScaled: line.orderedQuantityScaled,
      quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
      conversionNumerator: line.conversionNumerator, conversionDenominator: line.conversionDenominator,
      unitPriceScaled: line.unitPriceScaled, unitPriceScale: line.unitPriceScale
    })) : [newPurchaseOrderLine()])
    setIdempotencyKey(crypto.randomUUID())
    setValidation(null)
    setSuccess(null)
    mutation.clearError()
  }, [identityKey, initial?.id, initial?.version])
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || mutation.saving || initial && initial.status !== 'DRAFT') return
    const fields = { supplierPartyId: supplierPartyId.trim(),
      ...(warehouseId.trim() ? { receivingWarehouseId: warehouseId.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      allowPartialDelivery: partialDelivery, lines }
    const request: CreatePurchaseOrderRequest | ReplaceDraftPurchaseOrderRequest = initial ? {
      ...scope, ...fields, orderId: initial.id, version: initial.version
    } : { ...scope, ...fields, orderCode: orderCode.trim().toUpperCase(), idempotencyKey }
    const valid = initial ? isReplaceDraftPurchaseOrderRequest(request) : isCreatePurchaseOrderRequest(request)
    if (!valid) { setValidation('errors.invalidForm'); setSuccess(null); return }
    setValidation(null)
    setSuccess(null)
    try {
      const saved = initial ? await mutation.execute(() => purchasingApi.replaceDraftOrder(request as ReplaceDraftPurchaseOrderRequest)) :
        await mutation.execute(() => purchasingApi.createOrder(request as CreatePurchaseOrderRequest))
      if (saved.legalEntityId !== scope.legalEntityId || saved.branchId !== scope.branchId) throw new Error('INVALID_RESPONSE')
      if (!initial) setIdempotencyKey(crypto.randomUUID())
      setSuccess('messages.saved')
      onSaved(saved)
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'INVALID_RESPONSE') setValidation('errors.invalidResponse')
    }
  }
  return <form onSubmit={(event) => void save(event)} className={`${purchasingUiCard} space-y-4`}>
    <h2 className="text-lg font-bold">{t(initial ? 'forms.editOrder' : 'forms.createOrder')}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{t('fields.orderCode')} *<input className={purchasingUiControl} required disabled={!!initial || !canManage}
        maxLength={64} dir="ltr" value={orderCode} onChange={(event) => setOrderCode(event.target.value.toUpperCase())}/></label>
      <label className="text-sm">{t('fields.supplierPartyId')} *<input className={purchasingUiControl} required disabled={!canManage}
        maxLength={36} dir="ltr" value={supplierPartyId} onChange={(event) => setSupplierPartyId(event.target.value.trim())}/></label>
      <label className="text-sm">{t('fields.receivingWarehouseId')}<input className={purchasingUiControl} disabled={!canManage}
        maxLength={36} dir="ltr" value={warehouseId} onChange={(event) => setWarehouseId(event.target.value.trim())}/></label>
      <label className="text-sm">{t('fields.description')}<textarea className={purchasingUiControl} disabled={!canManage}
        maxLength={1000} rows={2} value={description} onChange={(event) => setDescription(event.target.value)}/></label>
    </div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!canManage} checked={partialDelivery}
      onChange={(event) => setPartialDelivery(event.target.checked)}/>{t('fields.allowPartialDelivery')}</label>
    <PurchaseOrderLineEditor lines={lines} disabled={!canManage || mutation.saving} onChange={setLines}/>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error} success={success}/>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={purchasingUiButton} disabled={!canManage || mutation.saving || initial?.status !== undefined && initial.status !== 'DRAFT'}>
        {t('actions.saveDraft')}</button>
      <button type="button" className={purchasingUiButton} onClick={onCancel}>{t('actions.cancel')}</button>
    </div>
  </form>
}
