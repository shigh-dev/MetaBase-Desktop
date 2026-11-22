// src\renderer\src\features\sales\components\SalesOrderReservationPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderReservationReadiness } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import { salesOrderApi, salesUiCard, salesUiButton,
  formatSalesScaled, salesErrorKey } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesOrderReservationPanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly summary: SalesOrderSummary
  readonly canInspect: boolean
}

export default function SalesOrderReservationPanel({identityKey, scope,
  summary, canInspect}: SalesOrderReservationPanelProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{key: string; report: SalesOrderReservationReadiness | null;
    error: string | null; loading: boolean}>({key: '', report: null, error: null, loading: false})
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${summary.id}:${summary.version}:${revision}:${canInspect}`
  useEffect(() => {
    if (!canInspect) return
    let active = true
    setState({key, report: null, error: null, loading: true})
    void salesOrderApi.reservationReadiness({...scope, orderId: summary.id}).then((report) => {
      if (!active) return
      if (report.orderId !== summary.id || report.orderVersion !== summary.version ||
        report.legalEntityId !== scope.legalEntityId ||
        report.branchId !== scope.branchId || report.isPreviewOnly !== true ||
        report.canReserveNow !== false) throw new Error('INVALID_RESPONSE')
      setState({key, report, error: null, loading: false})
    }).catch((error: unknown) => {
      if (active) setState({key, report: null, error: salesErrorKey(error), loading: false})
    })
    return () => {active = false}
  }, [key, scope.legalEntityId, scope.branchId, summary.id, summary.version, canInspect])
  if (!canInspect) return <p className="text-sm text-content-secondary">
    {t('messages.stockPermissionRequired', {defaultValue: 'Stock balance and reservation view permissions are required.'})}</p>
  const report = state.key === key ? state.report : null
  return <section className={`${salesUiCard} space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.reservations', {defaultValue: 'Reservation readiness'})}</h3>
      <button type="button" className={salesUiButton} onClick={() => setRevision((v) => v + 1)}>
        {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading}
      error={state.key === key ? state.error : null}/>
    {report && <>
      <p className="text-xs text-content-secondary">{t('messages.previewOnly', {
        defaultValue: 'Read-only stock check. This view does not reserve inventory.'})}</p>
      {report.blockers.map((issue) => <p key={issue} className="text-sm text-content-secondary">
        {t(`reservationBlockers.${issue}`, {defaultValue: issue})}</p>)}
      {report.lines.map((line) => <div key={line.lineId} className="border-t border-line pt-2 text-sm">
        <p className="font-medium">{line.lineKey}</p>
        <p>{t('fields.needed', {defaultValue: 'Needed'})}: {formatSalesScaled(line.stillNeededQuantityScaled, line.quantityScale)}</p>
        <p>{t('fields.available', {defaultValue: 'Available'})}: {formatSalesScaled(line.availableQuantityScaled, line.quantityScale)}</p>
        {line.blockers.map((issue) => <p key={issue} className="text-content-secondary">
          {t(`reservationBlockers.${issue}`, {defaultValue: issue})}</p>)}
      </div>)}
    </>}
  </section>
}
