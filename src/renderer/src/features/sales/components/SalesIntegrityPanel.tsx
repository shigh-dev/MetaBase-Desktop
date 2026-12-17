// src\renderer\src\features\sales\components\SalesIntegrityPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesIntegrityReport } from
  '../../../../../shared/contracts/sales/sales-integrity/sales-integrity'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { salesErrorKey, salesOrderApi, salesUiButton, salesUiCard } from
  '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesIntegrityPanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly orderId: string
  readonly canInspect: boolean
}

export default function SalesIntegrityPanel({identityKey, scope,
  orderId, canInspect}: SalesIntegrityPanelProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{key: string; report: SalesIntegrityReport | null;
    error: string | null; loading: boolean}>({key: '', report: null, error: null, loading: false})
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${orderId}:${revision}`
  useEffect(() => {
    if (!canInspect) return
    let active = true
    setState({key, report: null, error: null, loading: true})
    void salesOrderApi.integrity({...scope, orderId}).then((report) => {
      if (!active) return
      if (!report || report.orderId !== orderId || report.readOnly !== true ||
        report.verifiesAuditCryptographicHashes !== false) throw new Error('INVALID_RESPONSE')
      setState({key, report, error: null, loading: false})
    }).catch((error: unknown) => {
      if (active) setState({key, report: null, loading: false, error: salesErrorKey(error)})
    })
    return () => {active = false}
  }, [key, scope.legalEntityId, scope.branchId, orderId, canInspect])
  if (!canInspect) return <p className="text-sm text-content-secondary">
    {t('messages.integrityRestricted', {defaultValue: 'Additional integrity and customer-data permissions required.'})}</p>
  const report = state.key === key ? state.report : null
  return <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.integrity', {defaultValue: 'Sales integrity'})}</h3>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={() => setRevision((n) => n + 1)}>
        {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading}
      error={state.key === key ? state.error : null}/>
    {report && <>
      <p className="text-sm">{t('fields.consistent', {defaultValue: 'Evidence consistent'})}: {t(report.consistentWithInspectedEvidence ? 'common.yes' : 'common.no')}</p>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        {(['order', 'deliveries', 'invoices', 'audit'] as const).map((segment) =>
          <div key={segment} className="rounded-app-md border border-line p-3">
            <strong>{t(`sections.${segment}`, {defaultValue: segment})}</strong>
            <p>{t('fields.examined', {defaultValue: 'Examined'})}: {report[segment].examined}</p>
            <p>{t('fields.issues', {defaultValue: 'Issues'})}: {report[segment].issues.length}</p>
          </div>)}
      </div>
      {report.issues.length > 0 && <ul className="list-inside list-disc text-sm text-content-secondary">
        {report.issues.map((issue) => <li key={issue}>
          {t(`integrityIssues.${issue}`, {defaultValue: issue})}</li>)}
      </ul>}
      <p className="text-xs text-content-secondary">{t('messages.auditLimit', {
        defaultValue: 'Evidence inspection is read-only and does not verify cryptographic audit hashes or post financial entries.'})}</p>
    </>}
  </section>
}
