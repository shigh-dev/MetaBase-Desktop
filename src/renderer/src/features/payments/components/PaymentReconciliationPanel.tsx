// src\renderer\src\features\payments\components\PaymentReconciliationPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PAYMENT_RECONCILIATION_METHODS, PAYMENT_INTEGRITY_METHODS } from
  '../../../../../shared/contracts/payments/payment-reconciliation'
import type { PaymentCurrencySummary, PaymentIntegrityResult } from
  '../../../../../shared/contracts/payments/payment-reconciliation'
import { PAYMENT_REFUND_METHODS } from '../../../../../shared/contracts/payments/payment-refunds'
import type { PaymentRefundReview, PaymentReturnKind } from
  '../../../../../shared/contracts/payments/payment-refunds'
import { PAYMENT_REVERSAL_METHODS } from
  '../../../../../shared/contracts/payments/payment-reversals'
import type { PaymentReversalReview } from
  '../../../../../shared/contracts/payments/payment-reversals'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
const control = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)
export default function PaymentReconciliationPanel({ scope, permitted }:
  PaymentsPanelProps): React.JSX.Element {
  const { t } = useTranslation('payments')
  const canReconcile = permitted('payments.reconciliation.view')
  const canInspect = permitted('payments.integrity.view')
  const canRefund = permitted('payments.refunds.manage')
  const [currencyCode, setCurrencyCode] = useState('AFN')
  const [paymentId, setPaymentId] = useState('')
  const [returnType, setReturnType] = useState<PaymentReturnKind>('SALES_RETURN')
  const [returnId, setReturnId] = useState('')
  const [summary, setSummary] = useState<PaymentCurrencySummary | null>(null)
  const [integrity, setIntegrity] = useState<PaymentIntegrityResult | null>(null)
  const [refund, setRefund] = useState<PaymentRefundReview | null>(null)
  const [reversal, setReversal] = useState<PaymentReversalReview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(task: () => Promise<void>): Promise<void> {
    if (busy) return
    setBusy(true); setError(null)
    try { await task() }
    catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  function previewSummary(): void {
    if (!canReconcile) return
    setSummary(null)
    void run(async () => {
      const result = await invoke<PaymentCurrencySummary>(
        PAYMENT_RECONCILIATION_METHODS.SUMMARY, { ...scope, currencyCode })
      if (result.currencyCode !== currencyCode || result.sumsAreLedgerBalances ||
        result.settlementVerified || result.accountingVerified) throw new Error('INVALID_RESPONSE')
      setSummary(result)
    })
  }
  function inspect(): void {
    if (!canReconcile && !canInspect) return
    setIntegrity(null)
    void run(async () => {
      const result = await invoke<PaymentIntegrityResult>(canReconcile ?
        PAYMENT_RECONCILIATION_METHODS.PAYMENT : PAYMENT_INTEGRITY_METHODS.INSPECT,
      { ...scope, paymentId })
      if (result.paymentId !== paymentId || result.accountingPostingVerified ||
        result.settlementVerified || result.financialPostingPerformed) {
        throw new Error('INVALID_RESPONSE')
      }
      setIntegrity(result)
    })
  }
  function inspectRefund(): void {
    if (!canRefund) return
    setRefund(null)
    void run(async () => {
      const result = await invoke<PaymentRefundReview>(PAYMENT_REFUND_METHODS.REVIEW,
        { ...scope, originalPaymentId: paymentId, returnType, returnId })
      if (result.originalPaymentId !== paymentId || result.returnId !== returnId ||
        result.canCreateRefundNow || result.postingPerformed) throw new Error('INVALID_RESPONSE')
      setRefund(result)
    })
  }
  function inspectReversal(): void {
    if (!canRefund) return
    setReversal(null)
    void run(async () => {
      const result = await invoke<PaymentReversalReview>(PAYMENT_REVERSAL_METHODS.REVIEW,
        { ...scope, paymentId })
      if (result.paymentId !== paymentId || result.canReverseNow ||
        result.reversalPerformed) throw new Error('INVALID_RESPONSE')
      setReversal(result)
    })
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('reconciliation')}</h2>
    {error && <p role="alert" className="break-all text-red-600">{error}</p>}
    {canReconcile && <div className="space-y-2">
      <label>{t('currency')}<select className={control} value={currencyCode}
        onChange={event => { setCurrencyCode(event.target.value); setSummary(null) }}>
        <option value="AFN">AFN</option><option value="USD">USD</option>
      </select></label>
      <button className={button} type="button" disabled={busy} onClick={previewSummary}>
        {t('summary')}</button>
      {summary && <div className="rounded-xl border border-line p-3 text-sm space-y-1">
        <p>{t('postedReceipts')}: {summary.postedReceiptsMinor} {summary.currencyCode}</p>
        <p>{t('postedDisbursements')}: {summary.postedDisbursementsMinor}</p>
        <p>{t('postedRefunds')}: {summary.postedRefundsMinor}</p>
        <p>{t('draftCount')}: {summary.draftRecords}</p>
        <p className="text-content-secondary">{t('recordTotalsNotCash')}</p>
        <p className="break-all">{summary.blockers.join(' · ')}</p>
      </div>}
    </div>}
    {(canReconcile || canInspect || canRefund) && <div className="space-y-2">
      <label>{t('paymentId')}<input className={control} value={paymentId}
        onChange={event => { setPaymentId(event.target.value.trim());
          setIntegrity(null); setRefund(null); setReversal(null) }}/></label>
      <div className="flex flex-wrap gap-2">
        {(canReconcile || canInspect) && <button className={button} type="button"
          disabled={busy || !paymentId} onClick={inspect}>{t('inspectPayment')}</button>}
        {canRefund && <button className={button} type="button"
          disabled={busy || !paymentId} onClick={inspectReversal}>{t('inspectReversal')}</button>}
      </div>
      {integrity && <div className="rounded-xl border border-line p-3 text-sm space-y-1">
        <p>{integrity.status} · {integrity.amountMinor} {integrity.currencyCode}</p>
        <p>{t('allocated')}: {integrity.allocatedAmountMinor}</p>
        <p>{t('refunds')}: {integrity.postedRefundMinor}</p>
        <p>{t('journalCount')}: {integrity.journalEntryCount}</p>
        <p>{t('blockers')}: {integrity.blockers.join(' · ')}</p>
      </div>}
      {reversal && <p className="break-all text-sm">{t('blockers')}:
        {reversal.blockers.join(' · ')}</p>}
    </div>}
    {canRefund && <div className="space-y-2">
      <h3 className="font-medium">{t('refundReadiness')}</h3>
      <label>{t('returnType')}<select className={control} value={returnType}
        onChange={event => { setReturnType(event.target.value === 'PURCHASE_RETURN' ?
          'PURCHASE_RETURN' : 'SALES_RETURN'); setRefund(null) }}>
        <option value="SALES_RETURN">{t('salesReturn')}</option>
        <option value="PURCHASE_RETURN">{t('purchaseReturn')}</option>
      </select></label>
      <label>{t('returnId')}<input className={control} value={returnId}
        onChange={event => { setReturnId(event.target.value.trim()); setRefund(null) }}/></label>
      <button className={button} type="button" disabled={busy || !paymentId || !returnId}
        onClick={inspectRefund}>{t('inspectRefund')}</button>
      {refund && <div className="rounded-xl border border-line p-3 text-sm space-y-1">
        <p>{t('available')}: {refund.maximumUnreservedMinor} {refund.currencyCode}</p>
        <p>{t('refundReservations')}: {refund.activeRefundReservationsMinor}</p>
        <p>{t('blockers')}: {refund.blockers.join(' · ')}</p>
      </div>}
    </div>}
    {!canReconcile && !canInspect && !canRefund && <p>{t('permission')}</p>}
    <p className="text-xs text-content-secondary">{t('readOnlyReconciliation')}</p>
  </section>
}
