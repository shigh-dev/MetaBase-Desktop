// src\renderer\src\features\sales\components\SalesOrderListPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_ORDER_STATUSES } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderSummary, SalesOrderStatus, SalesOrderListRequest } from
  '../../../../../shared/contracts/sales/sales-orders'
import { salesUiButton, salesUiCard, salesUiControl,
  useSalesOrderPage } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesOrderListPanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope | null
  readonly canView: boolean
  readonly canManage: boolean
  readonly selectedId: string | null
  readonly revision?: number
  readonly onSelect: (item: SalesOrderSummary) => void
  readonly onCreate: () => void
}

export default function SalesOrderListPanel({identityKey, scope, canView,
  canManage, selectedId, revision = 0, onSelect, onCreate}: SalesOrderListPanelProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<SalesOrderStatus | ''>('')
  const request: SalesOrderListRequest | null = scope && canView ? {
    ...scope, page, pageSize: 20, ...(status ? {status} : {})
  } : null
  const result = useSalesOrderPage(identityKey, request, revision)
  const pages = Math.max(1, Math.ceil(result.total / 20))
  return <section className={`${salesUiCard} space-y-3`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t('sections.orders', {defaultValue: 'Sales orders'})}</h2>
      {canManage && scope && <button type="button" className={salesUiButton}
        onClick={onCreate}>{t('actions.create', {defaultValue: 'New order'})}</button>}
    </div>
    <label className="block text-sm">{t('fields.status', {defaultValue: 'Status'})}
      <select className={salesUiControl} value={status} onChange={(event) => {
        setStatus(event.target.value as SalesOrderStatus | ''); setPage(1)
      }}>
        <option value="">{t('common.all', {defaultValue: 'All'})}</option>
        {SALES_ORDER_STATUSES.map((value) => <option key={value} value={value}>
          {t(`statuses.${value}`, {defaultValue: value})}</option>)}
      </select>
    </label>
    {!scope || !canView ? <p className="text-sm text-content-secondary">
      {t('errors.ACCESS_DENIED', {defaultValue: 'No access to this branch.'})}</p> : <>
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      <div className="space-y-2">{result.items.map((item) => <button
        type="button" key={item.id} onClick={() => onSelect(item)}
        aria-pressed={selectedId === item.id}
        className={`w-full rounded-xl border px-3 py-2 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand ${selectedId === item.id ?
          'border-brand bg-surface-secondary' : 'border-line bg-surface'}`}>
        <span className="font-semibold">{item.orderCode}</span>
        <span className="ms-2 text-content-secondary">{t(`statuses.${item.status}`, {defaultValue: item.status})}</span>
        <span className="block text-xs text-content-secondary">{item.id}</span>
      </button>)}</div>
      {!result.loading && result.items.length === 0 && !result.error && <p className="text-sm text-content-secondary">
        {t('states.empty', {defaultValue: 'No sales orders found.'})}</p>}
      <div className="flex items-center justify-between gap-3 text-sm">
        <button type="button" className={salesUiButton} disabled={page <= 1}
          onClick={() => setPage((value) => Math.max(1, value - 1))}>
          {t('actions.previous', {defaultValue: 'Previous'})}</button>
        <span>{t('common.page', {defaultValue: 'Page'})} {page} / {pages}</span>
        <button type="button" className={salesUiButton} disabled={result.loading || page >= pages}
          onClick={() => setPage((value) => Math.min(pages, value + 1))}>
          {t('actions.next', {defaultValue: 'Next'})}</button>
      </div>
    </>}
  </section>
}
