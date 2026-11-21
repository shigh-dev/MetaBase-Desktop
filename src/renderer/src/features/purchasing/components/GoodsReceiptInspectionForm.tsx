// src\renderer\src\features\purchasing\components\GoodsReceiptInspectionForm.tsx
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isInspectGoodsReceiptRequest } from '../../../../../shared/contracts/goods-receipt-inspections'
import type { GoodsReceiptInspectionLineInput, InspectedGoodsReceiptResult } from '../../../../../shared/contracts/goods-receipt-inspections'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface GoodsReceiptInspectionFormProps {
  readonly scope: PurchasingBranchScope
  readonly receipt: GoodsReceiptDraftRecord
  readonly canManage: boolean
  readonly onSaved: (result: InspectedGoodsReceiptResult) => void
  readonly onCancel: () => void
}

export default function GoodsReceiptInspectionForm({ scope, receipt, canManage,
  onSaved, onCancel }: GoodsReceiptInspectionFormProps) {
  const { t } = useTranslation('purchasing')
  const [reference, setReference] = useState('')
  const [validation, setValidation] = useState<string | null>(null)
  const [lines, setLines] = useState<readonly GoodsReceiptInspectionLineInput[]>(receipt.lines.map((line) => ({
    lineId: line.id, version: line.version, acceptedQuantityScaled: line.physicallyReceivedQuantityScaled,
    rejectedQuantityScaled: '0', damagedQuantityScaled: '0', quarantinedQuantityScaled: '0'
  })))
  const mutation = usePurchasingMutation()
  const allowed = receipt.status === 'DRAFT' && receipt.legalEntityId === scope.legalEntityId &&
    receipt.branchId === scope.branchId
  const changeLine = (id: string, key: 'acceptedQuantityScaled' | 'rejectedQuantityScaled' |
    'damagedQuantityScaled' | 'quarantinedQuantityScaled', value: string) => {
    setLines((old) => old.map((line) => line.lineId === id ? { ...line, [key]: value } : line))
  }
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canManage || !allowed || mutation.saving) return
    const request = { ...scope, receiptId: receipt.id, version: receipt.version,
      inspectionReference: reference.trim().toUpperCase(), lines }
    const matches = receipt.lines.length === lines.length && receipt.lines.every((line) => {
      const selected = lines.find((item) => item.lineId === line.id)
      if (!selected || ![selected.acceptedQuantityScaled, selected.rejectedQuantityScaled,
        selected.damagedQuantityScaled, selected.quarantinedQuantityScaled].every((value) => /^\d+$/.test(value))) return false
      return BigInt(selected.acceptedQuantityScaled) + BigInt(selected.rejectedQuantityScaled) +
        BigInt(selected.damagedQuantityScaled) + BigInt(selected.quarantinedQuantityScaled) ===
        BigInt(line.physicallyReceivedQuantityScaled)
    })
    if (!matches || !isInspectGoodsReceiptRequest(request)) { setValidation('errors.invalidForm'); return }
    setValidation(null)
    try {
      const result = await mutation.execute(() => purchasingApi.inspectReceipt(request))
      if (result.id !== receipt.id || result.status !== 'PENDING_APPROVAL') {
        setValidation('errors.invalidResponse'); return
      }
      onSaved(result)
    } catch { return }
  }
  if (!allowed) return <p role="alert">{t('errors.receiptNotEligible')}</p>
  return <form className={`${purchasingUiCard} space-y-4`} onSubmit={(e) => void save(e)}>
    <h2 className="text-lg font-bold">{t('forms.inspectReceipt')}</h2>
    <p className="text-xs text-content-secondary">{t('messages.inspectorMustDiffer')}</p>
    <label className="block max-w-sm text-sm">{t('fields.inspectionReference')} *
      <input className={purchasingUiControl} required dir="ltr" maxLength={64} disabled={!canManage}
        value={reference} onChange={(e) => setReference(e.target.value.toUpperCase())}/></label>
    <fieldset disabled={!canManage || mutation.saving} className="space-y-3"><legend>{t('sections.inspectionLines')}</legend>
      {receipt.lines.map((source) => {
        const line = lines.find((item) => item.lineId === source.id)
        return <div key={source.id} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
          <p className="col-span-full break-all text-sm">{source.productId} · {t('fields.physicallyReceived')}: {source.physicallyReceivedQuantityScaled}</p>
          {line && (['acceptedQuantityScaled', 'rejectedQuantityScaled', 'damagedQuantityScaled', 'quarantinedQuantityScaled'] as const).map((key) =>
            <label key={key} className="text-sm">{t(`fields.${key}`)}<input className={purchasingUiControl} dir="ltr" required inputMode="numeric"
              value={line[key]} onChange={(e) => changeLine(source.id, key, e.target.value.trim())}/></label>)}
        </div>
      })}</fieldset>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex flex-wrap gap-2"><button type="submit" className={purchasingUiButton}
      disabled={!canManage || mutation.saving}>{t('actions.confirmInspection')}</button>
      <button type="button" className={purchasingUiButton} onClick={onCancel}>{t('actions.cancel')}</button></div>
  </form>
}
