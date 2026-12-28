import { formatDisplayScaled } from '../../../lib/number-format'
import { UiTable, UiTh, UiTd } from '../../../components/ui/UiTable'
// src\renderer\src\features\reporting\components\ReportingCommercialPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { REPORTING_SALES_METHODS } from '../../../../../shared/contracts/reporting/report-sales'
import type { ReportingSalesSummary } from '../../../../../shared/contracts/reporting/report-sales'
import { REPORTING_PURCHASES_METHODS } from '../../../../../shared/contracts/reporting/report-purchases'
import type { ReportingPurchasesSummary } from '../../../../../shared/contracts/reporting/report-purchases'
import type { ReportingPanelProps } from '../ReportingWorkspace'

export default function ReportingCommercialPanel({ scope, period, permitted }: ReportingPanelProps): React.JSX.Element {
  const { t } = useTranslation('reporting')
  const count=(value:number|string)=>formatDisplayScaled(String(value),0)
  const canSales = permitted('reporting.sales.view')
  const canPurchases = permitted('reporting.purchases.view')
  const [sales, setSales] = useState<ReportingSalesSummary | null>(null)
  const [purchases, setPurchases] = useState<ReportingPurchasesSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function load(kind: 'sales' | 'purchases'): Promise<void> {
    if (busy || (kind === 'sales' && !canSales) || (kind === 'purchases' && !canPurchases)) return
    setBusy(true); setError(null)
    if (kind === 'sales') setSales(null)
    else setPurchases(null)
    try {
      if (kind === 'sales') {
        const result = await window.api.rpc.invoke<ReportingSalesSummary>(REPORTING_SALES_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.monetaryTotalsVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setSales(result)
      } else {
        const result = await window.api.rpc.invoke<ReportingPurchasesSummary>(REPORTING_PURCHASES_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.monetaryTotalsVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setPurchases(result)
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('commercial')}</h2>
    {error && <p role="alert" className="break-all text-danger">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {canSales && <button disabled={busy} type="button" onClick={() => void load('sales')}
        className="rounded-app-md border border-line px-3 py-2 text-sm">{t('loadSales')}</button>}
      {canPurchases && <button disabled={busy} type="button" onClick={() => void load('purchases')}
        className="rounded-app-md border border-line px-3 py-2 text-sm">{t('loadPurchases')}</button>}
    </div>
    {!canSales && !canPurchases && <p>{t('permissionDenied')}</p>}
    {canSales && sales && <div className="rounded-app-md border border-line p-2.5 text-sm space-y-2">
      <h3 className="font-medium">{t('sales')}</h3>
      <UiTable density="compact" label={t('sales')}><tbody>{([[t('total'),sales.invoicesTotal],[t('draft'),sales.invoicesDraft],[t('posted'),sales.invoicesPosted],[t('pending'),sales.invoicesPendingApproval],[t('approved'),sales.invoicesApproved],[t('voided'),sales.invoicesVoided],[t('cancelled'),sales.invoicesCancelled],[t('missingEvidence'),sales.postedMissingBasicEvidence]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
      <p className="break-words text-xs text-content-secondary">{sales.warnings.join(' · ')}</p>
    </div>}
    {canPurchases && purchases && <div className="rounded-app-md border border-line p-2.5 text-sm space-y-2">
      <h3 className="font-medium">{t('purchases')}</h3>
      <UiTable density="compact" label={t('purchases')}><tbody>{([[t('total'),purchases.invoicesTotal],[t('draft'),purchases.invoicesDraft],[t('posted'),purchases.invoicesPosted],[t('pending'),purchases.invoicesPendingApproval],[t('approved'),purchases.invoicesApproved],[t('voided'),purchases.invoicesVoided],[t('cancelled'),purchases.invoicesCancelled],[t('missingEvidence'),purchases.postedMissingBasicEvidence]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
      <p className="break-words text-xs text-content-secondary">{purchases.warnings.join(' · ')}</p>
    </div>}
    <p className="text-xs text-content-secondary">{t('operationalOnly')}</p>
  </section>
}
