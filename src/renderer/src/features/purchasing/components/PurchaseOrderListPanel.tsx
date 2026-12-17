// src/renderer/src/features/purchasing/components/PurchaseOrderListPanel.tsx
import { useEffect, useState } from 'react'
import { ChevronLeft, Plus, RefreshCw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_STATUSES } from '../../../../../shared/contracts/purchase-orders'
import type { PurchaseOrderListRequest, PurchaseOrderStatus, PurchaseOrderSummary } from '../../../../../shared/contracts/purchase-orders'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingPanelProps } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

import PurchaseOrderTable from './PurchaseOrderTable'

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
  const blocked = loading || !!error || term !== search.trim()
  useEffect(() => { if (request && !loading && !error && page > Math.max(1, Math.ceil(total / 20))) setPage(Math.max(1, Math.ceil(total / 20))) }, [page, total, loading, error])
  return <section className={`${purchasingUiCard} mb-panel p-3! space-y-3`} aria-label={t('sections.orders')}>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
      <h2 className="text-lg font-bold">{t('sections.orders')}</h2>
      <div className="flex gap-2"><button className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} type="button" disabled={!canView || loading}
        onClick={refresh} aria-label={t('actions.refresh')} title={t('actions.refresh')}><RefreshCw size={16} aria-hidden="true"/></button>
      {canManage && onCreate && <button className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5! bg-brand! text-on-brand! hover:bg-brand-hover!`} type="button" onClick={onCreate}>
        <span className="inline-flex items-center gap-2"><Plus size={16} aria-hidden="true"/>{t('actions.createOrder')}</span></button>}</div>
    </div>
    <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,18rem)]">
    <div className="flex items-center gap-2"><Search size={18} aria-hidden="true"/><input type="search" className={`${purchasingUiControl} rounded-app-md!`} value={search} maxLength={120} placeholder={searchLabel} aria-label={searchLabel} disabled={!canView} onChange={e => setSearch(e.target.value)} /></div>
    <label className="block min-w-0 text-xs font-medium text-content-secondary">{t('fields.status')}
      <select className={`${purchasingUiControl} rounded-app-md!`} value={status} disabled={!canView}
        onChange={(e) => { setStatus(e.target.value as PurchaseOrderStatus | ''); setPage(1) }}>
        <option value="">{t('filters.allStatuses')}</option>
        {PURCHASE_ORDER_STATUSES.map((value) => <option key={value} value={value}>{t(`orderStatuses.${value}`)}</option>)}
      </select></label>
    </div>
    {!canView || !scope ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <><PurchasingWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.noRecords')}</p>}
      <PurchaseOrderTable items={items} blocked={blocked} onSelect={onSelect}/>
      <nav className="rounded-app-lg border border-line bg-surface p-1.5 flex items-center justify-between gap-3" aria-label={t('pagination.label')}>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={blocked || page <= 1}
          onClick={() => setPage((n) => n - 1)}><span className="inline-flex items-center gap-2"><ChevronLeft size={16} className="rtl:rotate-180" aria-hidden="true"/>{t('pagination.previous')}</span></button>
        <span className="text-sm">{page}/{Math.max(1,Math.ceil(total/20))} · {total}</span>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={blocked || page * 20 >= total}
          onClick={() => setPage((n) => n + 1)}>{t('pagination.next')}</button>
      </nav></>}
  </section>
}
