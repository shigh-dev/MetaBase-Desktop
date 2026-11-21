// src\renderer\src\features\purchasing\components\PurchaseInvoiceDraftForm.tsx
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreatePurchaseInvoiceFromReceiptRequest } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceRecord } from '../../../../../shared/contracts/purchase-invoices'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseInvoiceDraftFormProps {
  readonly scope: PurchasingBranchScope
  readonly receipt: GoodsReceiptDraftRecord
  readonly canManage: boolean
  readonly onSaved: (invoice: PurchaseInvoiceRecord) => void
  readonly onCancel: () => void
}

export default function PurchaseInvoiceDraftForm({ scope, receipt, canManage, onSaved, onCancel }: PurchaseInvoiceDraftFormProps) {
  const { t } = useTranslation('purchasing')
  const [code, setCode] = useState('')
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('')
  const [description, setDescription] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [validation, setValidation] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  const allowed = receipt.status === 'POSTED' && receipt.legalEntityId === scope.legalEntityId &&
    receipt.branchId === scope.branchId
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canManage || !allowed || mutation.saving) return
    const request = { ...scope, goodsReceiptId: receipt.id, invoiceCode: code.trim().toUpperCase(),
      idempotencyKey, ...(supplierInvoiceNumber.trim() ? { supplierInvoiceNumber: supplierInvoiceNumber.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}) }
    if (!isCreatePurchaseInvoiceFromReceiptRequest(request)) { setValidation('errors.invalidForm'); return }
    setValidation(null)
    try {
      const result = await mutation.execute(() => purchasingApi.createInvoice(request))
      if (result.goodsReceiptId !== receipt.id || result.legalEntityId !== scope.legalEntityId ||
        result.branchId !== scope.branchId) { setValidation('errors.invalidResponse'); return }
      setIdempotencyKey(crypto.randomUUID())
      onSaved(result)
    } catch { return }
  }
  if (!allowed) return <p role="alert">{t('errors.receiptNotEligible')}</p>
  return <form onSubmit={(e) => void save(e)} className={`${purchasingUiCard} space-y-4`}>
    <h2 className="text-lg font-bold">{t('forms.createInvoice')}</h2>
    <p className="text-sm">{t('fields.goodsReceipt')}: {receipt.receiptCode}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{t('fields.invoiceCode')} *
        <input className={purchasingUiControl} dir="ltr" required maxLength={64} disabled={!canManage}
          value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}/></label>
      <label className="text-sm">{t('fields.supplierInvoiceNumber')}
        <input className={purchasingUiControl} maxLength={120} disabled={!canManage}
          value={supplierInvoiceNumber} onChange={(e) => setSupplierInvoiceNumber(e.target.value)}/></label>
      <label className="text-sm sm:col-span-2">{t('fields.description')}
        <textarea className={purchasingUiControl} maxLength={1000} rows={2} disabled={!canManage}
          value={description} onChange={(e) => setDescription(e.target.value)}/></label>
    </div>
    <p className="text-xs text-content-secondary">{t('messages.invoiceDraftNoPayables')}</p>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex gap-2"><button className={purchasingUiButton} type="submit" disabled={!canManage || mutation.saving}>
      {t('actions.createInvoice')}</button><button className={purchasingUiButton} type="button" onClick={onCancel}>{t('actions.cancel')}</button></div>
  </form>
}
