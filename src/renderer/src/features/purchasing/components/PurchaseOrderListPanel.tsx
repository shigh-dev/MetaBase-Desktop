// src/renderer/src/features/purchasing/components/PurchaseOrderListPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_STATUSES } from '../../../../../shared/contracts/purchase-orders'
import type { PurchaseOrderListRequest, PurchaseOrderStatus, PurchaseOrderSummary } from '../../../../../shared/contracts/purchase-orders'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingPanelProps } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseOrderListPanelProps extends PurchasingPanelProps {
  readonly onSelect: (order: PurchaseOrderSummary) => void
  readonly onCreate?: () => void
  readonly canManage: boolean
}

export default function PurchaseOrderListPanel({ identityKey, scope, canView, canManage,
  revision = 0, onSelect, onCreate }: PurchaseOrderListPanelProps) {
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const searchLabel = {fa:'جستجوی شماره سفارش یا نام فروشنده...',ps:'د فرمایش شمېره یا د پلورونکي نوم...',en:'Search order number or supplier...'}[lang]
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => { const timer = window.setTimeout(() => {setTerm(search.trim());setPage(1)},250); return () => window.clearTimeout(timer) }, [search])
  const [status, setStatus] = useState<PurchaseOrderStatus | ''>('')
  const [page, setPage] = useState(1)
  const request: PurchaseOrderListRequest | null = canView && scope ? {
    ...scope, page, pageSize: 20, ...(status ? { status } : {}), ...(term ? { search: term } : {})
  } : null
  const { items, total, loading, error, refresh } = usePurchasingPage(identityKey, request,
    purchasingApi.orders, (item, q) => item.legalEntityId === q.legalEntityId && item.branchId === q.branchId,
    revision)
  useEffect(() => { if (!loading && !error && page > Math.max(1, Math.ceil(total / 20))) setPage(Math.max(1, Math.ceil(total / 20))) }, [page, total, loading, error])
  return <section className={`${purchasingUiCard} space-y-3`} aria-label={t('sections.orders')}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{t('sections.orders')}</h2>
      <div className="flex gap-2"><button className={purchasingUiButton} type="button" disabled={!canView || loading}
        onClick={refresh}>{t('actions.refresh')}</button>
      {canManage && onCreate && <button className={purchasingUiButton} type="button" onClick={onCreate}>
        {t('actions.createOrder')}</button>}</div>
    </div>
    <input type="search" className={purchasingUiControl} value={search} maxLength={120} placeholder={searchLabel} aria-label={searchLabel} disabled={!canView} onChange={e => setSearch(e.target.value)} />
    <label className="block max-w-sm text-sm">{t('fields.status')}
      <select className={purchasingUiControl} value={status} disabled={!canView}
        onChange={(e) => { setStatus(e.target.value as PurchaseOrderStatus | ''); setPage(1) }}>
        <option value="">{t('filters.allStatuses')}</option>
        {PURCHASE_ORDER_STATUSES.map((value) => <option key={value} value={value}>{t(`orderStatuses.${value}`)}</option>)}
      </select></label>
    {!canView || !scope ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <><PurchasingWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.noRecords')}</p>}
      <ul className="divide-y divide-line">{items.map((order) => <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="min-w-0 text-sm"><p className="font-semibold">{order.orderCode}</p>
          <p className="text-content-secondary">{t(`orderStatuses.${order.status}`)} · {order.expectedLineCount} {t('fields.lines')}</p>
          <p className="text-sm">{order.supplierName ?? '—'}</p>
          <p className="text-xs text-content-secondary">{order.warehouseName ?? '—'} · {new Date(order.orderDate).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ps' ? 'ps-AF' : 'fa-AF')}</p></div>
        <button type="button" className={purchasingUiButton} disabled={loading || !!error || term !== search.trim()} onClick={() => onSelect(order)}>{t('actions.view')}</button>
      </li>)}</ul>
      <nav className="flex items-center justify-between gap-3" aria-label={t('pagination.label')}>
        <button type="button" className={purchasingUiButton} disabled={loading || page <= 1}
          onClick={() => setPage((n) => n - 1)}>{t('pagination.previous')}</button>
        <span className="text-sm">{page} · {total}</span>
        <button type="button" className={purchasingUiButton} disabled={loading || page * 20 >= total}
          onClick={() => setPage((n) => n + 1)}>{t('pagination.next')}</button>
      </nav></>}
  </section>
}
