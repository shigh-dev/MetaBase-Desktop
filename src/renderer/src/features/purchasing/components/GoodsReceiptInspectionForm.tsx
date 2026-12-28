import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/GoodsReceiptInspectionForm.tsx
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isInspectGoodsReceiptRequest } from '../../../../../shared/contracts/goods-receipt-inspections'
import type { GoodsReceiptInspectionLineInput, InspectedGoodsReceiptResult } from '../../../../../shared/contracts/goods-receipt-inspections'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { parsePurchaseDecimal } from '../../../../../shared/contracts/purchase-order-options'
import { formatPurchaseScaled, purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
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
  const { t, i18n } = useTranslation('purchasing')
  const qualityLabel = i18n.language.startsWith('en') ? 'Quality details' : i18n.language.startsWith('ps') ? 'د کیفیت جزیات' : 'جزئیات کیفیت'
  const busy = useRef(false)
  const [reference, setReference] = useState('')
  const [validation, setValidation] = useState<string | null>(null)
  const [lines, setLines] = useState<readonly GoodsReceiptInspectionLineInput[]>(() => receipt.lines.map((line) => ({
    lineId: line.id, version: line.version, acceptedQuantityScaled: formatPurchaseScaled(line.physicallyReceivedQuantityScaled, line.quantityScale),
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
    if (!canManage || !allowed || mutation.saving || busy.current) return
    const inputs = receipt.lines.map(source => {
      const line = lines.find(item => item.lineId === source.id)
      if (!line) return null
      const a = parsePurchaseDecimal(line.acceptedQuantityScaled, source.quantityScale)
      const r = parsePurchaseDecimal(line.rejectedQuantityScaled, source.quantityScale)
      const d = parsePurchaseDecimal(line.damagedQuantityScaled, source.quantityScale)
      const q = parsePurchaseDecimal(line.quarantinedQuantityScaled, source.quantityScale)
      if (!a || !r || !d || !q || !/^\d+$/.test(source.physicallyReceivedQuantityScaled) ||
        BigInt(a.scaled) + BigInt(r.scaled) + BigInt(d.scaled) + BigInt(q.scaled) !== BigInt(source.physicallyReceivedQuantityScaled)) return null
      return { lineId: source.id, version: source.version, acceptedQuantityScaled: a.scaled,
        rejectedQuantityScaled: r.scaled, damagedQuantityScaled: d.scaled, quarantinedQuantityScaled: q.scaled }
    })
    const request = { ...scope, receiptId: receipt.id, version: receipt.version,
      inspectionReference: reference.trim().toUpperCase(), lines: inputs }
    if (!isInspectGoodsReceiptRequest(request)) { setValidation('errors.invalidForm'); return }
    busy.current = true
    setValidation(null)
    try {
      const result = await mutation.execute(() => purchasingApi.inspectReceipt(request))
      if (!result || result.id !== receipt.id || result.status !== 'PENDING_APPROVAL' ||
        result.version !== receipt.version + 1 || !Array.isArray(result.lines) ||
        result.lines.length !== request.lines.length || !request.lines.every(input => input !== null &&
          result.lines.some(row => row.id === input.lineId && row.version === input.version + 1 &&
          row.acceptedQuantityScaled === input.acceptedQuantityScaled && row.rejectedQuantityScaled === input.rejectedQuantityScaled &&
          row.damagedQuantityScaled === input.damagedQuantityScaled && row.quarantinedQuantityScaled === input.quarantinedQuantityScaled))) {
        setValidation('errors.invalidResponse'); return
      }
      onSaved(result)
    } catch { return } finally { busy.current = false }
  }
  if (!allowed) return <p role="alert">{t('errors.receiptNotEligible')}</p>
  return <form className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} onSubmit={(e) => void save(e)}>
    <h2 className="text-lg font-bold">{t('forms.inspectReceipt')}</h2>
    <p className="text-xs text-content-secondary">{t('messages.inspectorMustDiffer')}</p>
    <label className="block max-w-sm text-sm">{t('fields.inspectionReference')} *
      <input className={`${purchasingUiControl} rounded-app-md!`} required dir="ltr" maxLength={64} disabled={!canManage || mutation.saving}
        value={reference} onChange={(e) => setReference(e.target.value.toUpperCase())}/></label>
    <fieldset disabled={!canManage || mutation.saving} className="space-y-3"><legend>{t('sections.inspectionLines')}</legend>
      {receipt.lines.map((source) => {
        const line = lines.find((item) => item.lineId === source.id)
        return <div key={source.id} className="grid gap-3 rounded-app-md border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
          <p className="col-span-full text-sm font-medium">{source.productName ?? source.productCode ?? source.productId} · {source.variantName} · {t('fields.physicallyReceived')}: <bdi>{formatDisplayScaled(source.physicallyReceivedQuantityScaled, source.quantityScale)} {source.unitName}</bdi></p>
          {line && (['acceptedQuantityScaled', 'rejectedQuantityScaled'] as const).map(key =>
            <label key={key} className="text-sm">{t(`fields.${key}`)}<input className={`${purchasingUiControl} rounded-app-md!`} dir="ltr" required inputMode="decimal" maxLength={48}
              value={line[key]} onChange={e => changeLine(source.id, key, e.target.value)}/></label>)}
          {line && <details className="col-span-full rounded-app-sm border border-line p-2">
            <summary className="cursor-pointer text-sm">{qualityLabel}</summary>
            <div className="grid gap-2 sm:grid-cols-2 pt-2">
              {(['damagedQuantityScaled', 'quarantinedQuantityScaled'] as const).map(key =>
                <label key={key} className="text-sm">{t(`fields.${key}`)}<input className={`${purchasingUiControl} rounded-app-md!`} dir="ltr" required inputMode="decimal" maxLength={48}
                  value={line[key]} onChange={e => changeLine(source.id, key, e.target.value)}/></label>)}
            </div>
          </details>}
        </div>
      })}</fieldset>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex flex-wrap gap-2"><button type="submit" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`}
      disabled={!canManage || mutation.saving}>{t('actions.confirmInspection')}</button>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving} onClick={onCancel}>{t('actions.cancel')}</button></div>
  </form>
}
