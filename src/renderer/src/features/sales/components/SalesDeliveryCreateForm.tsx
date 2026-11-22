// src\renderer\src\features\sales\components\SalesDeliveryCreateForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateSalesDeliveryDraftRequest } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { SalesDeliveryRecord, SalesDeliveryLineDraft } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { salesDocumentApi } from '../hooks/useSalesDocumentResources'
import { salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from
  '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesDeliveryCreateFormProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly onCreated: (record: SalesDeliveryRecord) => void
  readonly onCancel: () => void
}

function parseLines(text: string): readonly SalesDeliveryLineDraft[] | null {
  const rows = text.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
  if (rows.length < 1 || rows.length > 100) return null
  const result: SalesDeliveryLineDraft[] = []
  for (const row of rows) {
    const parts = row.split(/[,;\s]+/)
    if (parts.length !== 2) return null
    result.push({salesOrderLineId: parts[0], requestedQuantityScaled: parts[1]})
  }
  return result
}

export default function SalesDeliveryCreateForm({identityKey, scope,
  onCreated, onCancel}: SalesDeliveryCreateFormProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [orderId, setOrderId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [deliveryCode, setDeliveryCode] = useState('')
  const [deliveryMethod, setDeliveryMethod] = useState<'CUSTOMER_PICKUP' | 'OWN_DELIVERY' |
    'THIRD_PARTY_CARRIER' | 'COURIER'>('CUSTOMER_PICKUP')
  const [linesText, setLinesText] = useState('')
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const liveKey = `${identityKey}:${scope.legalEntityId}:${scope.branchId}`
  const active = useRef(liveKey)
  useEffect(() => {
    active.current = liveKey
    return () => { active.current = '' }
  }, [liveKey])
  const dirty = (): void => {setRequestKey(crypto.randomUUID()); setError(null)}
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (saving) return
    const lines = parseLines(linesText)
    const input = {...scope, orderId: orderId.trim(), warehouseId: warehouseId.trim(),
      deliveryCode: deliveryCode.trim().toUpperCase(), deliveryMethod,
      idempotencyKey: requestKey, lines}
    if (!isCreateSalesDeliveryDraftRequest(input)) {setError('errors.invalidForm'); return}
    setSaving(true)
    setError(null)
    const submittedIdentity = liveKey
    try {
      const created = await salesDocumentApi.deliveries.create(input)
      if (active.current !== submittedIdentity) return
      if (created.legalEntityId !== scope.legalEntityId ||
        created.branchId !== scope.branchId || created.salesOrderId !== input.orderId ||
        created.deliveryCode !== input.deliveryCode || created.status !== 'DRAFT') {
        throw new Error('INVALID_RESPONSE')
      }
      onCreated(created)
    } catch (problem: unknown) {
      if (active.current === submittedIdentity) setError(salesErrorKey(problem))
    } finally {if (active.current === submittedIdentity) setSaving(false)}
  }
  return <form onSubmit={(event) => void submit(event)} className={`${salesUiCard} space-y-3`}>
    <h3 className="font-semibold">{t('actions.createDelivery')}</h3>
    <p className="text-xs text-content-secondary">{t('messages.deliveryDraftSource', {
      defaultValue: 'Use a confirmed and genuinely approved order. Each line must identify the original order line; unverified order data cannot be inferred in the client.'})}</p>
    <label className="block text-sm">{t('fields.orderId')}
      <input dir="ltr" required className={salesUiControl} maxLength={36}
        value={orderId} disabled={saving} onChange={(e) => {setOrderId(e.target.value); dirty()}}/></label>
    <label className="block text-sm">{t('fields.warehouseId')}
      <input dir="ltr" required className={salesUiControl} maxLength={36}
        value={warehouseId} disabled={saving} onChange={(e) => {setWarehouseId(e.target.value); dirty()}}/></label>
    <label className="block text-sm">{t('fields.deliveryCode')}
      <input required className={salesUiControl} maxLength={64} value={deliveryCode}
        disabled={saving} onChange={(e) => {setDeliveryCode(e.target.value); dirty()}}/></label>
    <label className="block text-sm">{t('fields.deliveryMethod')}
      <select className={salesUiControl} disabled={saving} value={deliveryMethod}
        onChange={(e) => {setDeliveryMethod(e.target.value as typeof deliveryMethod); dirty()}}>
        {(['CUSTOMER_PICKUP', 'OWN_DELIVERY', 'THIRD_PARTY_CARRIER', 'COURIER'] as const)
          .map((value) => <option key={value} value={value}>
            {t(`deliveryMethods.${value}`, {defaultValue: value})}</option>)}
      </select></label>
    <label className="block text-sm">{t('fields.deliveryLineIds', {
      defaultValue: 'Original order-line UUID and scaled quantity, one per row'})}
      <textarea dir="ltr" className={salesUiControl} rows={4} required disabled={saving}
        value={linesText} placeholder="line-uuid quantityScaled"
        onChange={(e) => {setLinesText(e.target.value); dirty()}}/></label>
    <SalesOrderWorkflowFeedback loading={saving} error={error}/>
    <div className="flex gap-2">
      <button type="submit" className={salesUiButton} disabled={saving}>{t('actions.save')}</button>
      <button type="button" className={salesUiButton} disabled={saving}
        onClick={onCancel}>{t('actions.close')}</button>
    </div>
  </form>
}
