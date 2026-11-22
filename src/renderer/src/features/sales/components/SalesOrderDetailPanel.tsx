// src\renderer\src\features\sales\components\SalesOrderDetailPanel.tsx
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary } from
  '../../../../../shared/contracts/sales/sales-orders'
import { formatSalesScaled, useSalesOrderRecord, salesUiButton,
  salesUiCard } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'
import SalesOrderTotalsPanel from './SalesOrderTotalsPanel'
import SalesOrderLifecyclePanel from './SalesOrderLifecyclePanel'
import SalesOrderReservationPanel from './SalesOrderReservationPanel'

export interface SalesOrderDetailPanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly summary: SalesOrderSummary
  readonly canManage: boolean
  readonly canInspectStock: boolean
  readonly revision?: number
  readonly onEdit: (orderId: string) => void
  readonly onUpdated: () => void
}

export default function SalesOrderDetailPanel({identityKey, scope, summary,
  canManage, canInspectStock, revision = 0, onEdit,
  onUpdated}: SalesOrderDetailPanelProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const draft = summary.status === 'DRAFT'
  const result = useSalesOrderRecord(identityKey, draft ? {...scope, orderId: summary.id} : null,
    revision)
  const record = result.record && result.record.version === summary.version ? result.record : null
  return <div className="space-y-4">
    <section className={`${salesUiCard} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{summary.orderCode}</h2>
        {canManage && draft && record && <button type="button" className={salesUiButton}
          onClick={() => onEdit(record.id)}>{t('actions.edit', {defaultValue: 'Edit draft'})}</button>}
      </div>
      <p className="text-xs text-content-secondary">{summary.id}</p>
      <p className="text-sm">{t('fields.status', {defaultValue: 'Status'})}: {t(`statuses.${summary.status}`, {defaultValue: summary.status})}</p>
      <p className="text-sm">{t('fields.customerId', {defaultValue: 'Customer ID'})}: {summary.customerPartyId}</p>
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      {draft && !record && !result.loading && !result.error && <p className="text-sm text-content-secondary">
        {t('messages.staleRecord', {defaultValue: 'Order details changed. Refresh to continue.'})}</p>}
      {!draft && <p className="text-sm text-content-secondary">{t('messages.nonDraftDetails', {
        defaultValue: 'Only draft order details are exposed by the current backend contract.'})}</p>}
    </section>
    {record && <>
      <SalesOrderTotalsPanel record={record}/>
      <section className={`${salesUiCard} space-y-2`}>
        <h3 className="font-semibold">{t('fields.lines', {defaultValue: 'Order lines'})}</h3>
        {record.lines.map((line) => <div key={line.id} className="border-t border-line py-2 text-sm">
          <p className="font-semibold">{line.productNameSnapshot}</p>
          <p className="text-content-secondary">{line.lineKey}</p>
          <p>{t('fields.quantityScaled', {defaultValue: 'Quantity'})}: {formatSalesScaled(line.orderedQuantityScaled, line.quantityScale)}</p>
          <p>{t('fields.gross', {defaultValue: 'Gross'})}: {line.grossAmountMinor} {line.currencyCode} ({t('common.minorUnits', {defaultValue: 'minor units'})})</p>
        </div>)}
      </section>
    </>}
    <SalesOrderLifecyclePanel key={`${summary.id}:${summary.version}`}
      identityKey={identityKey} scope={scope} summary={summary}
      canManage={canManage} onUpdated={onUpdated}/>
    <SalesOrderReservationPanel key={`${summary.id}:${summary.version}:stock`}
      identityKey={identityKey} scope={scope} summary={summary}
      canInspect={canInspectStock}/>
  </div>
}
