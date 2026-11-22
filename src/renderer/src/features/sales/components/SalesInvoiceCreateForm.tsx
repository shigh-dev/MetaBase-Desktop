// src\renderer\src\features\sales\components\SalesInvoiceCreateForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateSalesInvoiceDraftRequest } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import type { SalesInvoiceRecord } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { salesDocumentApi } from '../hooks/useSalesDocumentResources'
import { salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from
  '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesInvoiceCreateFormProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly onCreated: (record: SalesInvoiceRecord) => void
  readonly onCancel: () => void
}

export default function SalesInvoiceCreateForm({identityKey, scope,
  onCreated, onCancel}: SalesInvoiceCreateFormProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [deliveryId, setDeliveryId] = useState('')
  const [invoiceCode, setInvoiceCode] = useState('')
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}`
  const active = useRef(key)
  useEffect(() => {
    active.current = key
    return () => { active.current = '' }
  }, [key])
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (saving) return
    const input = {...scope, deliveryId: deliveryId.trim(),
      invoiceCode: invoiceCode.trim().toUpperCase(), idempotencyKey: requestKey}
    if (!isCreateSalesInvoiceDraftRequest(input)) {setError('errors.invalidForm'); return}
    setSaving(true)
    setError(null)
    const submittedIdentity = key
    try {
      const record = await salesDocumentApi.invoices.create(input)
      if (active.current !== submittedIdentity) return
      if (record.legalEntityId !== scope.legalEntityId ||
        record.branchId !== scope.branchId || record.deliveryNoteId !== input.deliveryId ||
        record.invoiceCode !== input.invoiceCode || record.status !== 'DRAFT' ||
        record.financialPostingEnabled !== false) throw new Error('INVALID_RESPONSE')
      onCreated(record)
    } catch (problem: unknown) {
      if (active.current === submittedIdentity) setError(salesErrorKey(problem))
    } finally {if (active.current === submittedIdentity) setSaving(false)}
  }
  return <form onSubmit={(event) => void submit(event)} className={`${salesUiCard} space-y-3`}>
    <h3 className="font-semibold">{t('actions.createInvoice')}</h3>
    <p className="text-xs text-content-secondary">{t('messages.invoiceDraftSource', {
      defaultValue: 'A verified posted delivery is required. Source totals are calculated by the server; invoice tax and receivables are not finalized.'})}</p>
    <label className="block text-sm">{t('fields.deliveryId')}
      <input dir="ltr" required maxLength={36} className={salesUiControl} disabled={saving}
        value={deliveryId} onChange={(e) => {setDeliveryId(e.target.value);setRequestKey(crypto.randomUUID());setError(null)}}/></label>
    <label className="block text-sm">{t('fields.invoiceCode')}
      <input required maxLength={64} className={salesUiControl} disabled={saving}
        value={invoiceCode} onChange={(e) => {setInvoiceCode(e.target.value);setRequestKey(crypto.randomUUID());setError(null)}}/></label>
    <SalesOrderWorkflowFeedback loading={saving} error={error}/>
    <div className="flex gap-2">
      <button type="submit" className={salesUiButton} disabled={saving}>{t('actions.save')}</button>
      <button type="button" className={salesUiButton} disabled={saving}
        onClick={onCancel}>{t('actions.close')}</button>
    </div>
  </form>
}
