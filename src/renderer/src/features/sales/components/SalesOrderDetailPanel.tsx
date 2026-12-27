// src/renderer/src/features/sales/components/SalesOrderDetailPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary } from '../../../../../shared/contracts/sales/sales-orders'
import { formatSalesScaled, useSalesOrderRecord, salesUiButton, salesUiCard } from '../hooks/useSalesOrderResources'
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
  const {t, i18n} = useTranslation('sales')
  const tr = (fa: string, ps: string, en: string): string =>
    i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('fa') ? fa : en
  const [lifecycleOpen, setLifecycleOpen] = useState(false)
  const [stockOpen, setStockOpen] = useState(false)
  const draft = summary.status === 'DRAFT'
  const result = useSalesOrderRecord(identityKey,
    draft ? {...scope, orderId: summary.id} : null, revision)
  const record = result.record && result.record.version === summary.version ? result.record : null
  return <div className="space-y-3">
    <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold"><bdi>{summary.orderCode}</bdi></h2>
        {canManage && draft && record && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`}
          onClick={() => onEdit(record.id)}>{t('actions.edit', {defaultValue: 'Edit draft'})}</button>}
      </div>
      <p className="text-sm">{t('fields.status', {defaultValue: 'Status'})}: {t(`statuses.${summary.status}`, {defaultValue: summary.status})}</p>
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      {draft && !record && !result.loading && !result.error && <p className="text-sm text-content-secondary">
        {t('messages.staleRecord', {defaultValue: 'Order details changed. Refresh to continue.'})}</p>}
      {!draft && <p className="text-sm text-content-secondary">{t('messages.nonDraftDetails', {
        defaultValue: 'Only draft order details are available through the current backend contract.'})}</p>}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={lifecycleOpen}
          onClick={() => setLifecycleOpen(value => !value)}>
          {tr('بررسی و تأیید سفارش', 'د فرمایش کتنه او تایید', 'Review order workflow')}</button>
        {canInspectStock && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={stockOpen}
          onClick={() => setStockOpen(value => !value)}>
          {tr('بررسی موجودی', 'د موجودۍ کتنه', 'Inspect stock')}</button>}
      </div>
    </section>
    {record && <>
      <SalesOrderTotalsPanel record={record}/>
      <section className={`${salesUiCard} mb-panel p-3! space-y-2`}>
        <h3 className="font-semibold">{t('fields.lines', {defaultValue: 'Order lines'})}</h3>
        <div className="max-h-96 space-y-2 overflow-y-auto">{record.lines.map(line => <div key={line.id}
          className="rounded-app-sm border border-line p-3 text-sm">
          <p className="font-medium">{line.productNameSnapshot}</p>
          <p>{t('fields.priceList')}: {line.priceSelectionMode==='MANUAL'?t('fields.manualPrice',{defaultValue:'Discount / custom price'}):line.priceListName ?? t('messages.priceListUnavailable')}</p>
          <p>{t('fields.unitPrice', {defaultValue: 'Unit price'})}: <bdi>{formatSalesScaled(line.unitPriceScaled, line.unitPriceScale)} {line.currencyCode}</bdi></p>
          <p>{t('fields.quantityScaled', {defaultValue: 'Quantity'})}: <bdi>{formatSalesScaled(line.orderedQuantityScaled, line.quantityScale)}</bdi></p>
          {line.warehouseName&&<p className="text-content-secondary">{line.warehouseName}</p>}
        </div>)}</div>
      </section>
    </>}
    {lifecycleOpen && <SalesOrderLifecyclePanel
      key={`${identityKey}:${summary.id}:${summary.version}:workflow`}
      identityKey={identityKey} scope={scope} summary={summary} canManage={canManage}
      onUpdated={onUpdated}/>}
    {stockOpen && canInspectStock && <SalesOrderReservationPanel
      key={`${identityKey}:${summary.id}:${summary.version}:stock`}
      identityKey={identityKey} scope={scope} summary={summary} canInspect={canInspectStock}/>}
  </div>
}
