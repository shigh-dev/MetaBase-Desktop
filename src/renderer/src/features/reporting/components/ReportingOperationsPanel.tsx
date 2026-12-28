import { formatDisplayScaled } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
// src\renderer\src\features\reporting\components\ReportingOperationsPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { REPORTING_INVENTORY_METHODS } from '../../../../../shared/contracts/reporting/report-inventory'
import type { ReportingInventorySummary } from '../../../../../shared/contracts/reporting/report-inventory'
import { REPORTING_PAYMENTS_METHODS } from '../../../../../shared/contracts/reporting/report-payments'
import type { ReportingPaymentsSummary } from '../../../../../shared/contracts/reporting/report-payments'
import type { ReportingPanelProps } from '../ReportingWorkspace'

export default function ReportingOperationsPanel({ scope, period, permitted }: ReportingPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('reporting')
  const count=(value:number|string)=>formatDisplayScaled(String(value),0)
  const en=i18n.language.startsWith('en'),ps=i18n.language.startsWith('ps')
  const cols=en?{type:'Type',count:'Count',currency:'Currency',direction:'Direction',amount:'Amount',status:'Status'}:ps?{type:'ډول',count:'شمېر',currency:'اسعار',direction:'لوری',amount:'مبلغ',status:'حالت'}:{type:'نوع',count:'تعداد',currency:'ارز',direction:'جهت',amount:'مبلغ',status:'وضعیت'}
  const pt=i18n.language.startsWith('fa')?{title:'پرداخت طرف‌های تجاری',unavailable:'ناموجود یا نیازمند بررسی',SETTLE:'تسویه',LOAN:'قرض',ADVANCE:'پیش‌پرداخت',REFUND:'بازپرداخت',REVERSAL:'اصلاح',RECEIPT:'دریافت',DISBURSEMENT:'پرداخت'}:i18n.language.startsWith('ps')?{title:'سوداګریزې تادیې',unavailable:'ناشته یا کتنې ته اړتیا',SETTLE:'تصفیه',LOAN:'پور',ADVANCE:'مخکینۍ تادیه',REFUND:'بېرته تادیه',REVERSAL:'اصلاح',RECEIPT:'ترلاسه کول',DISBURSEMENT:'تادیه'}:{title:'Party payments',unavailable:'Unavailable or requires review',SETTLE:'Settlement',LOAN:'Loan',ADVANCE:'Advance',REFUND:'Refund',REVERSAL:'Correction',RECEIPT:'Receipt',DISBURSEMENT:'Disbursement'}
  const [inventory, setInventory] = useState<ReportingInventorySummary | null>(null)
  const [payments, setPayments] = useState<ReportingPaymentsSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const kinds = [
    { code: 'reporting.inventory.view', value: 'inventory', label: t('loadInventory') },
    { code: 'reporting.payments.view', value: 'payments', label: t('loadPayments') }
  ] as const
  async function load(kind: 'inventory' | 'payments'): Promise<void> {
    const entry = kinds.find(x => x.value === kind)
    if (!entry || !permitted(entry.code) || busy) return
    setBusy(true); setError(null)
    if (kind === 'inventory') setInventory(null)
    if (kind === 'payments') setPayments(null)
    try {
      if (kind === 'inventory') {
        const result = await window.api.rpc.invoke<ReportingInventorySummary>(REPORTING_INVENTORY_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.inventoryValuationVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setInventory(result)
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
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('operations')}</h2>
    {error && <p role="alert" className="break-all text-danger">{error}</p>}
    <div className="flex flex-wrap gap-2">{kinds.filter(x => permitted(x.code)).map(x =>
      <button type="button" key={x.value} disabled={busy} onClick={() => void load(x.value)}
        className="rounded-app-md border border-line px-3 py-2 text-sm">{x.label}</button>)}</div>
    {!kinds.some(x => permitted(x.code)) && <p>{t('permissionDenied')}</p>}
    {permitted('reporting.inventory.view') && inventory && <div className="rounded-app-md border border-line p-3 space-y-1 text-sm">
      <h3 className="font-medium">{t('inventory')}</h3>
      <UiTable density="compact" label={t('inventory')}><tbody>{([[t('movements'),inventory.movementsTotal],[t('balances'),inventory.balanceRowsTotal],[t('reviewRows'),inventory.balanceRowsRequiringReview],[t('unlinkedReversals'),inventory.unlinkedReversalMovements]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
      <UiTable density="compact" label={t('movements')}><UiTableHead><tr><UiTh>{cols.type}</UiTh><UiTh align="end">{cols.count}</UiTh></tr></UiTableHead><tbody>{inventory.movementsByType.map(row=><tr key={row.type}><UiTd>{row.type}</UiTd><UiTd numeric>{count(row.count)}</UiTd></tr>)}</tbody></UiTable>
      <p className="text-content-secondary">{inventory.warnings.join(' · ')}</p>
    </div>}
    {permitted('reporting.payments.view') && payments && <div className="rounded-app-md border border-line p-3 space-y-1 text-sm">
      <h3 className="font-medium">{t('payments')}</h3>
      <UiTable density="compact" label={t('payments')}><tbody>{([[t('total'),payments.paymentsTotal],[t('cashMethod'),payments.cashMethodPaymentsTotal],[t('missingEvidence'),payments.postedMissingBasicEvidence]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
      <UiTable density="compact" label={t('payments')}><UiTableHead><tr><UiTh>{cols.status}</UiTh><UiTh align="end">{cols.count}</UiTh></tr></UiTableHead><tbody>{payments.paymentsByStatus.map(row=><tr key={row.status}><UiTd>{row.status}</UiTd><UiTd numeric>{count(row.count)}</UiTd></tr>)}</tbody></UiTable>
      <h4 className="font-medium">{pt.title}</h4>
      {payments.partySettlementTotals===null?<p className="text-content-secondary">{pt.unavailable}</p>:<UiTable density="compact" label={pt.title}><UiTableHead><tr><UiTh>{cols.type}</UiTh><UiTh>{cols.direction}</UiTh><UiTh>{cols.currency}</UiTh><UiTh align="end">{cols.count}</UiTh><UiTh align="end">{cols.amount}</UiTh></tr></UiTableHead><tbody>{payments.partySettlementTotals.map(row=><tr key={[row.currencyCode,row.purpose,row.direction].join(':')}><UiTd>{pt[row.purpose]}</UiTd><UiTd>{pt[row.direction]}</UiTd><UiTd><bdi>{row.currencyCode}</bdi></UiTd><UiTd numeric>{count(row.count)}</UiTd><UiTd numeric><bdi dir="ltr">{formatDisplayScaled(row.amountMinor,row.minorUnits)}</bdi></UiTd></tr>)}</tbody></UiTable>}
      <p className="text-content-secondary">{payments.warnings.join(' · ')}</p>
    </div>}
    <p className="text-xs text-content-secondary">{t('operationalOnly')}</p>
  </section>
}
