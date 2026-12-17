// src/renderer/src/features/purchasing/components/GoodsReceiptPostingForm.tsx
import { useRef, useState } from 'react'
import { PackageCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isPostGoodsReceiptRequest } from '../../../../../shared/contracts/goods-receipt-posting'
import type { PostedGoodsReceiptResult } from '../../../../../shared/contracts/goods-receipt-posting'
import { isInventoryUuid } from '../../../../../shared/contracts/purchasing-validation'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { purchasingApi, purchasingUiButton, purchasingUiCard, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface GoodsReceiptPostingFormProps {
  readonly scope: PurchasingBranchScope
  readonly receipt: GoodsReceiptDraftRecord
  readonly canPost: boolean
  readonly onSaved: (result: PostedGoodsReceiptResult) => void
  readonly onCancel: () => void
}

export default function GoodsReceiptPostingForm({ scope, receipt, canPost, onSaved, onCancel }: GoodsReceiptPostingFormProps) {
  const { t } = useTranslation('purchasing')
  const [confirmed, setConfirmed] = useState(false)
  const [validation, setValidation] = useState<string | null>(null)
  const busy = useRef(false)
  const mutation = usePurchasingMutation()
  const allowed = receipt.status === 'PENDING_APPROVAL' && receipt.legalEntityId === scope.legalEntityId &&
    receipt.branchId === scope.branchId
  const post = async () => {
    if (!allowed || !canPost || !confirmed || mutation.saving || busy.current) return
    const request = { ...scope, receiptId: receipt.id, version: receipt.version }
    if (!isPostGoodsReceiptRequest(request)) { setValidation('errors.invalidForm'); return }
    setValidation(null)
    busy.current = true
    try {
      const result = await mutation.execute(() => purchasingApi.postReceipt(request))
      if (!result || result.receiptId !== receipt.id || result.purchaseOrderId !== receipt.purchaseOrderId ||
        result.status !== 'POSTED' || result.version !== request.version + 1 || result.sourceEventId !== receipt.id ||
        result.postedLineCount !== receipt.lines.length || !Array.isArray(result.stockMovementIds) ||
        result.stockMovementIds.length !== receipt.lines.length || !result.stockMovementIds.every(isInventoryUuid) ||
        new Set(result.stockMovementIds).size !== result.stockMovementIds.length) {
        setValidation('errors.invalidResponse'); return
      }
      onSaved(result)
    } catch { return } finally { busy.current = false }
  }
  return <section className={`${purchasingUiCard} mb-panel p-3! space-y-3`} aria-label={t('forms.postReceipt')}>
    <h2 className="text-lg font-bold">{t('forms.postReceipt')}</h2>
    <p><bdi>{receipt.receiptCode}</bdi> · {t(`receiptStatuses.${receipt.status}`)} · {receipt.lines.length} {t('fields.lines')}</p>
    <p className="text-sm text-content-secondary">{t('messages.externalReceiptApprovalRequired')}</p>
    {!allowed && <p role="alert">{t('errors.receiptNotEligible')}</p>}
    <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={confirmed}
      disabled={!allowed || !canPost || mutation.saving} onChange={(e) => setConfirmed(e.target.checked)}/>
      {t('messages.confirmStockPosting')}</label>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex flex-wrap gap-2"><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`}
      disabled={!allowed || !canPost || !confirmed || mutation.saving} onClick={() => void post()}>
      <PackageCheck size={16} aria-hidden className="inline me-2"/>{t('actions.postReceipt')}</button>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={mutation.saving} onClick={onCancel}><X size={16} aria-hidden className="inline me-2"/>{t('actions.cancel')}</button></div>
  </section>
}
