import { formatDisplayScaled } from '../../../lib/number-format'
import { UiTable, UiTh, UiTd } from '../../../components/ui/UiTable'
// src/renderer/src/features/reporting/components/ReportingFinancePanel.tsx
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, BookOpenText, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { REPORTING_ACCOUNTING_METHODS, isReportingAccountingSummaryForRequest } from
  '../../../../../shared/contracts/reporting/report-accounting'
import type { ReportingAccountingSummary } from '../../../../../shared/contracts/reporting/report-accounting'
import { REPORTING_INTEGRITY_METHODS } from '../../../../../shared/contracts/reporting/report-integrity'
import type { ReportingIntegritySummary } from '../../../../../shared/contracts/reporting/report-integrity'
import type { ReportingPanelProps } from '../ReportingWorkspace'

type Loaded<T> = { readonly key: string; readonly value: T }

/** Both reports are user-initiated. Never read the ledger on every render. */
export default function ReportingFinancePanel({ scope, period, permitted }: ReportingPanelProps): React.JSX.Element {
  const { t } = useTranslation('reporting')
  const count=(value:number|string)=>formatDisplayScaled(String(value),0)
  const canAccounting = permitted('reporting.accounting.view')
  const canIntegrity = permitted('reporting.integrity.view')
  const key = `${scope.legalEntityId}:${scope.branchId}:${period.fromInclusive}:${period.toExclusive}`
  const requestVersion = useRef(0)
  const pending = useRef(false)
  const [accounting, setAccounting] = useState<Loaded<ReportingAccountingSummary> | null>(null)
  const [integrity, setIntegrity] = useState<Loaded<ReportingIntegritySummary> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    requestVersion.current += 1
    pending.current = false
    setBusy(false)
    setError(null)
    setAccounting(null)
    setIntegrity(null)
    return () => { requestVersion.current += 1; pending.current = false }
  }, [key])

  async function load(kind: 'accounting' | 'integrity'): Promise<void> {
    if (pending.current || (kind === 'accounting' && !canAccounting) ||
        (kind === 'integrity' && !canIntegrity)) return
    pending.current = true
    const version = ++requestVersion.current
    setBusy(true)
    setError(null)
    if (kind === 'accounting') setAccounting(null)
    else setIntegrity(null)
    try {
      if (kind === 'accounting') {
        const result = await window.api.rpc.invoke<ReportingAccountingSummary>(
          REPORTING_ACCOUNTING_METHODS.SUMMARY, period
        )
        if (version !== requestVersion.current) return
        if (!isReportingAccountingSummaryForRequest(result, period)) throw new Error('INVALID_RESPONSE')
        setAccounting({ key, value: result })
      } else {
        const result = await window.api.rpc.invoke<ReportingIntegritySummary>(
          REPORTING_INTEGRITY_METHODS.SUMMARY, period
        )
        if (version !== requestVersion.current) return
        if (result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
            result.fromInclusive !== period.fromInclusive || result.toExclusive !== period.toExclusive ||
            result.financialPostingPerformed !== false ||
            result.crossModuleAmountsReconciled !== false) throw new Error('INVALID_RESPONSE')
        setIntegrity({ key, value: result })
      }
    } catch (err: unknown) {
      if (version === requestVersion.current) setError(err instanceof Error ? err.message : 'RPC_ERROR')
    } finally {
      if (version === requestVersion.current) {
        pending.current = false
        setBusy(false)
      }
    }
  }

  const shownAccounting = canAccounting && accounting?.key === key ? accounting.value : null
  const shownIntegrity = canIntegrity && integrity?.key === key ? integrity.value : null
  const missingLinks = shownIntegrity ?
    shownIntegrity.sales.postedJournalsMissingSourceRelation +
    shownIntegrity.purchases.postedJournalsMissingSourceRelation +
    shownIntegrity.payments.postedJournalsMissingSourceRelation : 0

  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="flex items-center gap-2 font-semibold">
      <BookOpenText size={18} aria-hidden="true" />{t('finance')}
    </h2>
    <div className="flex flex-wrap gap-2">
      {canAccounting && <button disabled={busy} type="button" onClick={() => void load('accounting')}
        className="hover:bg-surface-secondary inline-flex items-center gap-2 rounded-app-md border border-line px-3 py-2 text-sm disabled:opacity-50">
        <BookOpenText size={16} aria-hidden="true" />{t('loadAccounting')}
      </button>}
      {canIntegrity && <button disabled={busy} type="button" onClick={() => void load('integrity')}
        className="hover:bg-surface-secondary inline-flex items-center gap-2 rounded-app-md border border-line px-3 py-2 text-sm disabled:opacity-50">
        <ShieldCheck size={16} aria-hidden="true" />{t('loadIntegrity')}
      </button>}
    </div>
    {!canAccounting && !canIntegrity && <p>{t('permissionDenied')}</p>}
    {error && <p role="alert" className="break-words text-sm text-danger">{error}</p>}
    {shownAccounting && <div className="rounded-app-md border border-line p-3 space-y-2 text-sm">
      <h3 className="font-medium">{t('accounting')}</h3>
      <UiTable density="compact" label={t('accounting')}><tbody>{([[t('journals'),shownAccounting.journalsTotal],[t('posted'),shownAccounting.journalsByStatus.find(row=>row.status==='POSTED')?.count??0],[t('missingEvidence'),shownAccounting.postedMissingBasicEvidence]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
      <p className="flex items-start gap-2 text-xs text-content-secondary">
        <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
        {t('notReconciled')}
      </p>
    </div>}
    {shownIntegrity && <div className="rounded-app-md border border-line p-3 space-y-2 text-sm">
      <h3 className="font-medium">{t('integrity')}</h3>
      <UiTable density="compact" label={t('integrity')}><tbody>{([[t('sales'),shownIntegrity.sales.postedSourceDocuments],[t('purchases'),shownIntegrity.purchases.postedSourceDocuments],[t('payments'),shownIntegrity.payments.postedSourceDocuments],[t('unlinkedJournals'),missingLinks]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
      <p className="flex items-start gap-2 text-xs text-content-secondary">
        <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
        {t('notReconciled')}
      </p>
    </div>}
  </section>
}
