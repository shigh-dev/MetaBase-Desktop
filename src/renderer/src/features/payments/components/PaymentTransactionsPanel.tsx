// src\renderer\src\features\payments\components\PaymentTransactionsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PAYMENT_RECEIPT_METHODS } from '../../../../../shared/contracts/payments/payment-receipts'
import type { PaymentReceiptRecord, PaymentReceiptListResult } from
  '../../../../../shared/contracts/payments/payment-receipts'
import { PAYMENT_DISBURSEMENT_METHODS } from
  '../../../../../shared/contracts/payments/payment-disbursements'
import type { PaymentDisbursementRecord, PaymentDisbursementListResult } from
  '../../../../../shared/contracts/payments/payment-disbursements'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
const control = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)
export default function PaymentTransactionsPanel({ scope, permitted, revision, refresh }:
  PaymentsPanelProps): React.JSX.Element {
  const { t } = useTranslation('payments')
  const viewReceipts = permitted('payments.receipts.view')
  const viewDisbursements = permitted('payments.disbursements.view')
  const manageReceipts = permitted('payments.receipts.manage')
  const manageDisbursements = permitted('payments.disbursements.manage')
  const [receipts, setReceipts] = useState<readonly PaymentReceiptRecord[]>([])
  const [disbursements, setDisbursements] = useState<readonly PaymentDisbursementRecord[]>([])
  const [direction, setDirection] = useState<'RECEIPT' | 'DISBURSEMENT'>(
    manageReceipts ? 'RECEIPT' : 'DISBURSEMENT')
  const [invoiceId, setInvoiceId] = useState('')
  const [partyAccountId, setPartyAccountId] = useState('')
  const [paymentMethodId, setPaymentMethodId] = useState('')
  const [paymentCode, setPaymentCode] = useState('')
  const [currencyCode, setCurrencyCode] = useState('AFN')
  const [amountMinor, setAmountMinor] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<string | null>(null)
  useEffect(() => {
    setReceipts([]); setDisbursements([])
    let active = true
    const tasks: Promise<void>[] = []
    if (viewReceipts) tasks.push(invoke<PaymentReceiptListResult>(PAYMENT_RECEIPT_METHODS.LIST,
      { ...scope, page: 1, pageSize: 20 }).then(result => {
      if (!active) return
      if (result.items.some(item => item.branchId !== scope.branchId ||
        item.legalEntityId !== scope.legalEntityId)) throw new Error('INVALID_SCOPE')
      setReceipts(result.items)
    }))
    if (viewDisbursements) tasks.push(invoke<PaymentDisbursementListResult>(
      PAYMENT_DISBURSEMENT_METHODS.LIST, { ...scope, page: 1, pageSize: 20 }).then(result => {
      if (!active) return
      if (result.items.some(item => item.branchId !== scope.branchId ||
        item.legalEntityId !== scope.legalEntityId)) throw new Error('INVALID_SCOPE')
      setDisbursements(result.items)
    }))
    void Promise.all(tasks).catch((e: unknown) => {
      if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR')
    })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, viewReceipts, viewDisbursements, revision])
  async function create(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || (direction === 'RECEIPT' ? !manageReceipts : !manageDisbursements)) return
    setBusy(true); setError(null); setCreated(null)
    try {
      const base = { ...scope, invoiceId, partyAccountId,
        paymentMethodId, paymentCode, amountMinor, idempotencyKey }
      if (direction === 'RECEIPT') {
        const record = await invoke<PaymentReceiptRecord>(PAYMENT_RECEIPT_METHODS.CREATE_DRAFT, base)
        if (record.status !== 'DRAFT' || record.paymentPosted ||
          record.branchId !== scope.branchId || record.salesInvoiceId !== invoiceId) {
          throw new Error('INVALID_RESPONSE')
        }
        setCreated(record.paymentCode)
      } else {
        const record = await invoke<PaymentDisbursementRecord>(
          PAYMENT_DISBURSEMENT_METHODS.CREATE_DRAFT, { ...base, currencyCode })
        if (record.status !== 'DRAFT' || record.paymentPosted ||
          record.branchId !== scope.branchId || record.purchaseInvoiceId !== invoiceId) {
          throw new Error('INVALID_RESPONSE')
        }
        setCreated(record.paymentCode)
      }
      setIdempotencyKey(crypto.randomUUID()); setPaymentCode(''); setAmountMinor(''); refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('transactions')}</h2>
    {error && <p role="alert" className="break-all text-red-600">{error}</p>}
    {created && <p role="status" className="text-sm">{t('draftCreated')}: {created}</p>}
    {viewReceipts && <div className="space-y-1 text-sm">
      <h3 className="font-medium">{t('receipts')}</h3>
      {receipts.map(item => <p key={item.id} className="break-all">
        {item.paymentCode} · {item.amountMinor} {item.currencyCode} · {item.status}
      </p>)}
      {receipts.length === 0 && <p>{t('empty')}</p>}
    </div>}
    {viewDisbursements && <div className="space-y-1 text-sm">
      <h3 className="font-medium">{t('disbursements')}</h3>
      {disbursements.map(item => <p key={item.id} className="break-all">
        {item.paymentCode} · {item.amountMinor} {item.currencyCode} · {item.status}
      </p>)}
      {disbursements.length === 0 && <p>{t('empty')}</p>}
    </div>}
    {(manageReceipts || manageDisbursements) && <form className="grid gap-2"
      onSubmit={event => void create(event)}>
      <h3 className="font-medium">{t('newPaymentDraft')}</h3>
      <label>{t('direction')}<select className={control} value={direction}
        onChange={event => setDirection(event.target.value === 'DISBURSEMENT' ?
          'DISBURSEMENT' : 'RECEIPT')}>
        {manageReceipts && <option value="RECEIPT">{t('receipt')}</option>}
        {manageDisbursements && <option value="DISBURSEMENT">{t('disbursement')}</option>}
      </select></label>
      <label>{t('invoiceId')}<input className={control} value={invoiceId} required
        onChange={event => setInvoiceId(event.target.value.trim())}/></label>
      <label>{t('partyAccountId')}<input className={control} value={partyAccountId} required
        onChange={event => setPartyAccountId(event.target.value.trim())}/></label>
      <label>{t('paymentMethodId')}<input className={control} value={paymentMethodId} required
        onChange={event => setPaymentMethodId(event.target.value.trim())}/></label>
      <label>{t('code')}<input className={control} value={paymentCode} required
        onChange={event => setPaymentCode(event.target.value.trim())}/></label>
      {direction === 'DISBURSEMENT' && <label>{t('currency')}
        <select className={control} value={currencyCode}
          onChange={event => setCurrencyCode(event.target.value)}>
          <option value="AFN">AFN</option><option value="USD">USD</option>
        </select></label>}
      <label>{t('minorAmount')}<input className={control} value={amountMinor} required
        inputMode="numeric" onChange={event => setAmountMinor(event.target.value.trim())}/></label>
      <button className={button} type="submit" disabled={busy ||
        (direction === 'RECEIPT' ? !manageReceipts : !manageDisbursements)}>
        {t('createDraft')}</button>
      <p className="text-xs text-content-secondary">{t('draftOnly')}</p>
    </form>}
  </section>
}
