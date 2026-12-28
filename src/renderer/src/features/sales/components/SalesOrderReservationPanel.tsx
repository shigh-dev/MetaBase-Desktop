import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesOrderReservationPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderReservationReadiness } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import { salesOrderApi, salesUiCard, salesUiButton,
  salesErrorKey } from '../hooks/useSalesOrderResources'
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
  const {t, i18n} = useTranslation('sales')
  const tr = (fa: string, ps: string, en: string): string =>
    i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('fa') ? fa : en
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
      if (!report || !Array.isArray(report.lines) || !Array.isArray(report.blockers) ||
        report.orderId !== summary.id || report.orderVersion !== summary.version ||
        report.legalEntityId !== scope.legalEntityId ||
        report.branchId !== scope.branchId || report.isPreviewOnly !== true ||
        report.canReserveNow !== false || report.lines.some(line => !line.lineId ||
          !Array.isArray(line.blockers) || line.availableQuantityScaled === undefined)) throw new Error('INVALID_RESPONSE')
      setState({key, report, error: null, loading: false})
    }).catch((error: unknown) => {
      if (active) setState({key, report: null, error: salesErrorKey(error), loading: false})
    })
    return () => {active = false}
  }, [key, scope.legalEntityId, scope.branchId, summary.id, summary.version, canInspect])
  if (!canInspect) return <p className="text-sm text-content-secondary">
    {t('messages.stockPermissionRequired', {defaultValue: 'Stock balance and reservation view permissions are required.'})}</p>
  const report = state.key === key ? state.report : null
  return <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.reservations', {defaultValue: 'Reservation readiness'})}</h3>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={state.key === key && state.loading}
        onClick={() => setRevision((v) => v + 1)}>
        {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading}
      error={state.key === key ? state.error : null}/>
    {report && <>
      <p className="text-xs text-content-secondary">{t('messages.previewOnly', {
        defaultValue: 'Read-only stock check. This view does not reserve inventory.'})}</p>
      {report.blockers.map((issue) => <p key={issue} className="text-sm text-content-secondary">
        {t(`reservationBlockers.${issue}`, {defaultValue: issue})}</p>)}
      <UiTable density="compact" bounded label={t('sections.reservations')}>
          <UiTableHead>
          <tr>
          <UiTh>{tr('قلم','توکی','Line')}</UiTh>
          <UiTh align="end">{t('fields.needed')}</UiTh>
          <UiTh align="end">{tr('رزروشده','رزرو شوې','Reserved')}</UiTh>
          <UiTh align="end">{tr('تخصیص‌یافته','تخصیص شوې','Allocated')}</UiTh>
          <UiTh align="end">{t('fields.available')}</UiTh>
          <UiTh>{tr('وضعیت','حالت','Status')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{report.lines.map((line,index)=><tr key={line.lineId}>
          <UiTd>{index+1}</UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.stillNeededQuantityScaled,line.quantityScale)}</bdi></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.alreadyReservedQuantityScaled,line.quantityScale)}</bdi></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.alreadyAllocatedQuantityScaled,line.quantityScale)}</bdi></UiTd>
          <UiTd numeric>{line.availableQuantityScaled===null?tr('نامشخص؛ بررسی لازم است','نامعلوم؛ کتنه اړینه ده','Unavailable; verification required'):<bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.availableQuantityScaled,line.quantityScale)}</bdi>}</UiTd>
          <UiTd>{line.blockers.map(issue=><p key={issue}>{t(`reservationBlockers.${issue}`,{defaultValue:issue})}</p>)}</UiTd>
          </tr>)}</tbody>
          </UiTable>
    </>}
  </section>
}
