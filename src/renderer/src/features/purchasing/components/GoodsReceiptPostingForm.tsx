// src\renderer\src\features\purchasing\components\GoodsReceiptPostingForm.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isPostGoodsReceiptRequest } from '../../../../../shared/contracts/goods-receipt-posting'
import type { PostedGoodsReceiptResult } from '../../../../../shared/contracts/goods-receipt-posting'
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
  const mutation = usePurchasingMutation()
  const allowed = receipt.status === 'PENDING_APPROVAL' && receipt.legalEntityId === scope.legalEntityId &&
    receipt.branchId === scope.branchId
  const post = async () => {
    if (!allowed || !canPost || !confirmed || mutation.saving) return
    const request = { ...scope, receiptId: receipt.id, version: receipt.version }
    if (!isPostGoodsReceiptRequest(request)) { setValidation('errors.invalidForm'); return }
    setValidation(null)
    try {
      const result = await mutation.execute(() => purchasingApi.postReceipt(request))
      if (result.receiptId !== receipt.id || result.status !== 'POSTED') {
        setValidation('errors.invalidResponse'); return
      }
      onSaved(result)
    } catch { return }
  }
  return <section className={`${purchasingUiCard} space-y-4`} aria-label={t('forms.postReceipt')}>
    <h2 className="text-lg font-bold">{t('forms.postReceipt')}</h2>
    <p>{receipt.receiptCode} · {t(`receiptStatuses.${receipt.status}`)}</p>
    <p className="text-sm text-content-secondary">{t('messages.externalReceiptApprovalRequired')}</p>
    {!allowed && <p role="alert">{t('errors.receiptNotEligible')}</p>}
    <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={confirmed}
      disabled={!allowed || !canPost || mutation.saving} onChange={(e) => setConfirmed(e.target.checked)}/>
      {t('messages.confirmStockPosting')}</label>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex flex-wrap gap-2"><button type="button" className={purchasingUiButton}
      disabled={!allowed || !canPost || !confirmed || mutation.saving} onClick={() => void post()}>
      {t('actions.postReceipt')}</button>
      <button type="button" className={purchasingUiButton} onClick={onCancel}>{t('actions.cancel')}</button></div>
  </section>
}
