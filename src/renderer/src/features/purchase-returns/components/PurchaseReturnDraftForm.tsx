// src\renderer\src\features\purchase-returns\components\PurchaseReturnDraftForm.tsx
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_RETURN_REASONS, isCreatePurchaseReturnDraftRequest,
  isReplacePurchaseReturnDraftRequest } from '../../../../../shared/contracts/purchase-returns'
import type { CreatePurchaseReturnDraftRequest, ReplacePurchaseReturnDraftRequest,
  PurchaseReturnRecord, PurchaseReturnLineDraft, PurchaseReturnReason } from
  '../../../../../shared/contracts/purchase-returns'
import { purchaseReturnApi, usePurchaseReturnMutation,
  purchaseReturnUiButton, purchaseReturnUiCard, purchaseReturnUiControl } from
  '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

function blankLine(reason: PurchaseReturnReason): PurchaseReturnLineDraft {
  return { lineKey: crypto.randomUUID(), originalPurchaseInvoiceLineId: '',
    returnedQuantityScaled: '1', reason, disposition: 'RETURN_TO_SUPPLIER' }
}

export interface PurchaseReturnDraftFormProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly canManage: boolean
  readonly initial?: PurchaseReturnRecord
  readonly onSaved: (record: PurchaseReturnRecord) => void
  readonly onCancel: () => void
}

export default function PurchaseReturnDraftForm({ identityKey, scope, canManage, initial,
  onSaved, onCancel }: PurchaseReturnDraftFormProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const [returnCode, setReturnCode] = useState(initial?.returnCode ?? '')
  const [invoiceId, setInvoiceId] = useState(initial?.originalPurchaseInvoiceId ?? '')
  const [reason, setReason] = useState<PurchaseReturnReason>(initial?.reason ?? 'DEFECTIVE')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [lines, setLines] = useState<PurchaseReturnLineDraft[]>(initial ? initial.lines.map((item) => ({
    lineKey: item.lineKey, originalPurchaseInvoiceLineId: item.originalPurchaseInvoiceLineId,
    returnedQuantityScaled: item.returnedQuantityScaled, reason: item.reason,
    disposition: 'RETURN_TO_SUPPLIER'
  })) : [blankLine('DEFECTIVE')])
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = usePurchaseReturnMutation()
  useEffect(() => {
    setReturnCode(initial?.returnCode ?? '')
    setInvoiceId(initial?.originalPurchaseInvoiceId ?? '')
    setReason(initial?.reason ?? 'DEFECTIVE')
    setDescription(initial?.description ?? '')
    setLines(initial ? initial.lines.map((item) => ({ lineKey: item.lineKey,
      originalPurchaseInvoiceLineId: item.originalPurchaseInvoiceLineId,
      returnedQuantityScaled: item.returnedQuantityScaled, reason: item.reason,
      disposition: 'RETURN_TO_SUPPLIER' as const })) : [blankLine('DEFECTIVE')])
    setIdempotencyKey(crypto.randomUUID())
    setValidationError(null)
    mutation.clearError()
  }, [identityKey, initial?.id, initial?.version])
  const editable = canManage && (!initial || initial.status === 'DRAFT')
  const setLine = (lineKey: string, field: 'originalPurchaseInvoiceLineId' |
    'returnedQuantityScaled' | 'reason', value: string): void => {
    setLines((current) => current.map((item) => item.lineKey === lineKey ? {
      ...item, [field]: value
    } as PurchaseReturnLineDraft : item))
  }
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!editable || mutation.saving) return
    const fields = { reason, ...(description.trim() ? { description: description.trim() } : {}),
      lines: lines.map((line) => ({ ...line,
        originalPurchaseInvoiceLineId: line.originalPurchaseInvoiceLineId.trim(),
        returnedQuantityScaled: line.returnedQuantityScaled.trim() })) }
    const request: CreatePurchaseReturnDraftRequest | ReplacePurchaseReturnDraftRequest = initial ? {
      ...scope, returnId: initial.id, version: initial.version, ...fields
    } : { ...scope, originalPurchaseInvoiceId: invoiceId.trim(),
      returnCode: returnCode.trim().toUpperCase(), idempotencyKey, ...fields }
    if (!(initial ? isReplacePurchaseReturnDraftRequest(request) :
      isCreatePurchaseReturnDraftRequest(request))) {
      setValidationError('errors.invalidForm')
      return
    }
    setValidationError(null)
    try {
      const saved = initial ?
        await mutation.execute(() => purchaseReturnApi.replaceDraft(request as ReplacePurchaseReturnDraftRequest)) :
        await mutation.execute(() => purchaseReturnApi.create(request as CreatePurchaseReturnDraftRequest))
      if (saved.legalEntityId !== scope.legalEntityId || saved.branchId !== scope.branchId ||
        initial && saved.id !== initial.id) throw new Error('INVALID_RESPONSE')
      if (!initial) setIdempotencyKey(crypto.randomUUID())
      onSaved(saved)
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'INVALID_RESPONSE') {
        setValidationError('errors.invalidResponse')
      }
    }
  }
  return <form onSubmit={(event) => void submit(event)} className={`${purchaseReturnUiCard} space-y-4`}>
    <h2 className="text-lg font-bold">{t(initial ? 'forms.edit' : 'forms.create', {
      defaultValue: initial ? 'Edit draft return' : 'Create purchase return'
    })}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{t('fields.returnCode', { defaultValue: 'Return code' })} *
        <input className={purchaseReturnUiControl} dir="ltr" required maxLength={64}
          disabled={!!initial || !editable} value={returnCode}
          onChange={(event) => setReturnCode(event.target.value.toUpperCase())}/></label>
      <label className="text-sm">{t('fields.invoiceId', { defaultValue: 'Original posted invoice ID' })} *
        <input className={purchaseReturnUiControl} dir="ltr" required maxLength={36}
          disabled={!!initial || !editable} value={invoiceId}
          onChange={(event) => setInvoiceId(event.target.value)}/></label>
      <label className="text-sm">{t('fields.reason', { defaultValue: 'Reason' })}
        <select className={purchaseReturnUiControl} disabled={!editable} value={reason}
          onChange={(event) => setReason(event.target.value as PurchaseReturnReason)}>
          {PURCHASE_RETURN_REASONS.filter((value) => !['EXPIRED', 'PRICE_CORRECTION', 'AGREEMENT'].includes(value))
            .map((value) => <option key={value} value={value}>
              {t(`reasons.${value}`, { defaultValue: value })}</option>)}
        </select></label>
      <label className="text-sm">{t('fields.description', { defaultValue: 'Description' })}
        <textarea className={purchaseReturnUiControl} rows={2} maxLength={1000}
          disabled={!editable} value={description}
          onChange={(event) => setDescription(event.target.value)}/></label>
    </div>
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{t('fields.lines', { defaultValue: 'Return lines' })}</h3>
        <button type="button" className={purchaseReturnUiButton}
          disabled={!editable || lines.length >= 100} onClick={() => setLines((old) => [...old, blankLine(reason)])}>
          {t('actions.addLine', { defaultValue: 'Add line' })}</button>
      </div>
      {lines.map((line, index) => <fieldset key={line.lineKey}
        className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-3">
        <legend className="text-sm">{t('fields.line', { defaultValue: 'Line' })} {index + 1}</legend>
        <label className="text-sm sm:col-span-2">{t('fields.invoiceLineId', { defaultValue: 'Original invoice line ID' })}
          <input dir="ltr" className={purchaseReturnUiControl} required maxLength={36}
            disabled={!editable} value={line.originalPurchaseInvoiceLineId}
            onChange={(event) => setLine(line.lineKey, 'originalPurchaseInvoiceLineId', event.target.value)}/></label>
        <label className="text-sm">{t('fields.returnQuantity', { defaultValue: 'Scaled quantity (integer)' })}
          <input className={purchaseReturnUiControl} dir="ltr" required inputMode="numeric"
            pattern="[1-9][0-9]*" maxLength={19} disabled={!editable}
            value={line.returnedQuantityScaled}
            onChange={(event) => setLine(line.lineKey, 'returnedQuantityScaled', event.target.value)}/></label>
        <label className="text-sm sm:col-span-2">{t('fields.lineReason', { defaultValue: 'Line reason' })}
          <select className={purchaseReturnUiControl} value={line.reason} disabled={!editable}
            onChange={(event) => setLine(line.lineKey, 'reason', event.target.value)}>
            {PURCHASE_RETURN_REASONS.filter((value) => !['EXPIRED', 'PRICE_CORRECTION', 'AGREEMENT'].includes(value))
              .map((value) => <option key={value} value={value}>
                {t(`reasons.${value}`, { defaultValue: value })}</option>)}
          </select></label>
        <div className="flex items-end"><button type="button" className={purchaseReturnUiButton}
          disabled={!editable || lines.length <= 1}
          onClick={() => setLines((current) => current.filter((item) => item.lineKey !== line.lineKey))}>
          {t('actions.removeLine', { defaultValue: 'Remove' })}</button></div>
      </fieldset>)}
    </div>
    <p className="text-xs text-content-secondary">{t('messages.scaledQuantity', {
      defaultValue: 'Enter integer scaled quantities from the original invoice; no implicit rounding or currency conversion.'
    })}</p>
    <PurchaseReturnWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={purchaseReturnUiButton} disabled={!editable || mutation.saving}>
        {t('actions.save', { defaultValue: 'Save draft' })}</button>
      <button type="button" className={purchaseReturnUiButton} onClick={onCancel}>
        {t('actions.cancel', { defaultValue: 'Cancel' })}</button>
    </div>
  </form>
}
