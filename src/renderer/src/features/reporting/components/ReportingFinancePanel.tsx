// src\renderer\src\features\reporting\components\ReportingFinancePanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { REPORTING_ACCOUNTING_METHODS } from '../../../../../shared/contracts/reporting/report-accounting'
import type { ReportingAccountingSummary } from '../../../../../shared/contracts/reporting/report-accounting'
import { REPORTING_INTEGRITY_METHODS } from '../../../../../shared/contracts/reporting/report-integrity'
import type { ReportingIntegritySummary } from '../../../../../shared/contracts/reporting/report-integrity'
import type { ReportingPanelProps } from '../ReportingWorkspace'

export default function ReportingFinancePanel({ scope, period, permitted }: ReportingPanelProps): React.JSX.Element {
  const { t } = useTranslation('reporting')
  const canAccounting = permitted('reporting.accounting.view')
  const canIntegrity = permitted('reporting.integrity.view')
  const [accounting, setAccounting] = useState<ReportingAccountingSummary | null>(null)
  const [integrity, setIntegrity] = useState<ReportingIntegritySummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function load(kind: 'accounting' | 'integrity'): Promise<void> {
    if (busy || (kind === 'accounting' && !canAccounting) ||
        (kind === 'integrity' && !canIntegrity)) return
    setBusy(true); setError(null)
    if (kind === 'accounting') setAccounting(null)
    else setIntegrity(null)
    try {
      if (kind === 'accounting') {
        const result = await window.api.rpc.invoke<ReportingAccountingSummary>(REPORTING_ACCOUNTING_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.ledgerBalancesVerified !== false)
          throw new Error('INVALID_RESPONSE')
        setAccounting(result)
      } else {
        const result = await window.api.rpc.invoke<ReportingIntegritySummary>(REPORTING_INTEGRITY_METHODS.SUMMARY, period)
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.financialPostingPerformed !== false || result.crossModuleAmountsReconciled !== false)
          throw new Error('INVALID_RESPONSE')
        setIntegrity(result)
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('finance')}</h2>
    {error && <p role="alert" className="break-all text-red-600">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {canAccounting && <button disabled={busy} type="button" onClick={() => void load('accounting')}
        className="rounded-xl border border-line px-3 py-2 text-sm">{t('loadAccounting')}</button>}
      {canIntegrity && <button disabled={busy} type="button" onClick={() => void load('integrity')}
        className="rounded-xl border border-line px-3 py-2 text-sm">{t('loadIntegrity')}</button>}
    </div>
    {!canAccounting && !canIntegrity && <p>{t('permissionDenied')}</p>}
    {accounting && <div className="rounded-xl border border-line p-3 text-sm space-y-1">
      <h3 className="font-medium">{t('accounting')}</h3>
      <p>{t('journals')}: {accounting.journalsTotal} · {t('missingEvidence')}: {accounting.postedMissingBasicEvidence}</p>
      <p>{accounting.journalsByStatus.map(row => `${row.status}: ${row.count}`).join(' · ')}</p>
      <p className="text-content-secondary">{accounting.warnings.join(' · ')}</p>
    </div>}
    {integrity && <div className="rounded-xl border border-line p-3 text-sm space-y-1">
      <h3 className="font-medium">{t('integrity')}</h3>
      <p>{t('sales')}: {integrity.sales.postedSourceDocuments} · {t('purchases')}: {integrity.purchases.postedSourceDocuments}</p>
      <p>{t('payments')}: {integrity.payments.postedSourceDocuments}</p>
      <p>{t('unlinkedJournals')}: {integrity.sales.postedJournalsMissingSourceRelation +
        integrity.purchases.postedJournalsMissingSourceRelation +
        integrity.payments.postedJournalsMissingSourceRelation}</p>
      <p className="text-content-secondary">{integrity.warnings.join(' · ')}</p>
    </div>}
    <p className="text-xs text-content-secondary">{t('notReconciled')}</p>
  </section>
}
