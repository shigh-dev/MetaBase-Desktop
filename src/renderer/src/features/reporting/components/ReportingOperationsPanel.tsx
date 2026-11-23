// src\renderer\src\features\reporting\components\ReportingOperationsPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { REPORTING_INVENTORY_METHODS } from '../../../../../shared/contracts/reporting/report-inventory'
import type { ReportingInventorySummary } from '../../../../../shared/contracts/reporting/report-inventory'
import { REPORTING_POS_METHODS } from '../../../../../shared/contracts/reporting/report-pos'
import type { ReportingPosSummary } from '../../../../../shared/contracts/reporting/report-pos'
import { REPORTING_PAYMENTS_METHODS } from '../../../../../shared/contracts/reporting/report-payments'
import type { ReportingPaymentsSummary } from '../../../../../shared/contracts/reporting/report-payments'
import type { ReportingPanelProps } from '../ReportingWorkspace'

export default function ReportingOperationsPanel({ scope, period, permitted }: ReportingPanelProps): React.JSX.Element {
  const { t } = useTranslation('reporting')
  const [inventory, setInventory] = useState<ReportingInventorySummary | null>(null)
  const [pos, setPos] = useState<ReportingPosSummary | null>(null)
  const [payments, setPayments] = useState<ReportingPaymentsSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const kinds = [
    { code: 'reporting.inventory.view', value: 'inventory', label: t('loadInventory') },
    { code: 'reporting.pos.view', value: 'pos', label: t('loadPos') },
    { code: 'reporting.payments.view', value: 'payments', label: t('loadPayments') }
  ] as const
  async function load(kind: 'inventory' | 'pos' | 'payments'): Promise<void> {
    const entry = kinds.find(x => x.value === kind)
    if (!entry || !permitted(entry.code) || busy) return
    setBusy(true); setError(null)
    if (kind === 'inventory') setInventory(null)
    if (kind === 'pos') setPos(null)
    if (kind === 'payments') setPayments(null)
    try {
      if (kind === 'inventory') {
        const result = await window.api.rpc.invoke<ReportingInventorySummary>(REPORTING_INVENTORY_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.inventoryValuationVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setInventory(result)
      } else if (kind === 'pos') {
        const result = await window.api.rpc.invoke<ReportingPosSummary>(REPORTING_POS_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.cashBalanceVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setPos(result)
      } else {
        const result = await window.api.rpc.invoke<ReportingPaymentsSummary>(REPORTING_PAYMENTS_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.settlementVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setPayments(result)
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('operations')}</h2>
    {error && <p role="alert" className="break-all text-red-600">{error}</p>}
    <div className="flex flex-wrap gap-2">{kinds.filter(x => permitted(x.code)).map(x =>
      <button type="button" key={x.value} disabled={busy} onClick={() => void load(x.value)}
        className="rounded-xl border border-line px-3 py-2 text-sm">{x.label}</button>)}</div>
    {!kinds.some(x => permitted(x.code)) && <p>{t('permissionDenied')}</p>}
    {inventory && <div className="rounded-xl border border-line p-3 space-y-1 text-sm">
      <h3 className="font-medium">{t('inventory')}</h3>
      <p>{t('movements')}: {inventory.movementsTotal} · {t('balances')}: {inventory.balanceRowsTotal}</p>
      <p>{t('reviewRows')}: {inventory.balanceRowsRequiringReview} · {t('unlinkedReversals')}: {inventory.unlinkedReversalMovements}</p>
      <p>{inventory.movementsByType.map(row => `${row.type}: ${row.count}`).join(' · ')}</p>
      <p className="text-content-secondary">{inventory.warnings.join(' · ')}</p>
    </div>}
    {pos && <div className="rounded-xl border border-line p-3 space-y-1 text-sm">
      <h3 className="font-medium">{t('pos')}</h3>
      <p>{t('sessions')}: {pos.sessionsTotal} · {t('movements')}: {pos.cashMovementsTotal}</p>
      <p>{t('missingEvidence')}: {pos.postedCashMissingTimestamp}</p>
      <p>{pos.sessionsByStatus.map(row => `${row.status}: ${row.count}`).join(' · ')}</p>
      <p className="text-content-secondary">{pos.warnings.join(' · ')}</p>
    </div>}
    {payments && <div className="rounded-xl border border-line p-3 space-y-1 text-sm">
      <h3 className="font-medium">{t('payments')}</h3>
      <p>{t('total')}: {payments.paymentsTotal} · {t('cashMethod')}: {payments.cashMethodPaymentsTotal}</p>
      <p>{t('missingEvidence')}: {payments.postedMissingBasicEvidence}</p>
      <p>{payments.paymentsByStatus.map(row => `${row.status}: ${row.count}`).join(' · ')}</p>
      <p className="text-content-secondary">{payments.warnings.join(' · ')}</p>
    </div>}
    <p className="text-xs text-content-secondary">{t('operationalOnly')}</p>
  </section>
}
