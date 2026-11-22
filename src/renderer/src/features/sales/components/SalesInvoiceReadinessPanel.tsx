// src\renderer\src\features\sales\components\SalesInvoiceReadinessPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesInvoiceReadinessReport } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { salesDocumentApi } from '../hooks/useSalesDocumentResources'
import { salesErrorKey, salesUiButton, salesUiCard } from
  '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesInvoiceReadinessPanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly invoiceId: string
}
export default function SalesInvoiceReadinessPanel({identityKey, scope,
  invoiceId}: SalesInvoiceReadinessPanelProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{key: string; report: SalesInvoiceReadinessReport | null;
    error: string | null; loading: boolean}>({key: '', report: null, loading: false, error: null})
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${invoiceId}:${revision}`
  useEffect(() => {
    let active = true
    setState({key, report: null, error: null, loading: true})
    void salesDocumentApi.invoices.readiness({...scope, invoiceId}).then((report) => {
      if (!active) return
      if (!report || report.invoiceId !== invoiceId ||
        report.invoiceTaxFinalized !== false || report.canPostNow !== false ||
        report.financialPostingPerformed !== false) throw new Error('INVALID_RESPONSE')
      setState({key, report, error: null, loading: false})
    }).catch((problem: unknown) => {
      if (active) setState({key, report: null, loading: false,
        error: salesErrorKey(problem)})
    })
    return () => {active = false}
  }, [key, scope.legalEntityId, scope.branchId, invoiceId])
  const report = state.key === key ? state.report : null
  return <section className={`${salesUiCard} space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h4 className="font-semibold">{t('sections.readiness', {defaultValue: 'Invoice readiness'})}</h4>
      <button className={salesUiButton} type="button" onClick={() => setRevision((v) => v + 1)}>
        {t('actions.refresh')}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading}
      error={state.key === key ? state.error : null}/>
    {report && <>
      <p>{t('fields.taxState')}: {t('messages.invoiceTaxPending')}</p>
      {report.currencies.map((currency) => <div key={currency.currencyCode}
        className="rounded-xl border border-line p-3 text-sm">
        <strong>{currency.currencyCode}</strong>
        <p>{t('fields.totalMinor')}: {currency.totalAmountMinor}</p>
        <p>{t('fields.receivableAccount')}: {t(currency.receivableAccountReady ? 'common.yes' : 'common.no')}</p>
      </div>)}
      {report.issues.length > 0 && <ul className="list-inside list-disc text-sm text-content-secondary">
        {report.issues.map((issue) => <li key={issue}>
          {t(`readinessIssues.${issue}`, {defaultValue: issue})}</li>)}
      </ul>}
      <p className="text-xs text-content-secondary">{t('messages.financialPostingBlocked', {
        defaultValue: 'Approval, invoice tax, customer credit and receivables posting are not implemented and remain blocked.'})}</p>
    </>}
  </section>
}
