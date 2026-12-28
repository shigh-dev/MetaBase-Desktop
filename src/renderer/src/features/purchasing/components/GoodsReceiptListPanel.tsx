import { UiPagination } from '../../../components/ui/UiPagination'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/purchasing/components/GoodsReceiptListPanel.tsx
import { useEffect, useState } from 'react'
import { ChevronRight, RefreshCw, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { GoodsReceiptDraftListRequest, GoodsReceiptDraftSummary } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { PurchaseOrderListRequest, PurchaseOrderSummary } from '../../../../../shared/contracts/purchase-orders'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingPanelProps } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface GoodsReceiptListPanelProps extends PurchasingPanelProps {
  readonly onSelect: (receipt: GoodsReceiptDraftSummary) => void
  readonly canManage: boolean
  readonly onCreate?: () => void
}

export default function GoodsReceiptListPanel({ identityKey, scope, canView, canManage,
  onSelect, onCreate, revision = 0 }: GoodsReceiptListPanelProps) {
  const { t, i18n } = useTranslation('purchasing')
  const [page, setPage] = useState(1)
  const [orderFilter, setOrderFilter] = useState('')
  const [term, setTerm] = useState('')
  const [appliedFilter, setAppliedFilter] = useState<PurchaseOrderSummary | null>(null)
  const [showFilter, setShowFilter] = useState(false)
  const [orderPage, setOrderPage] = useState(1)
  const text = i18n.language.startsWith('ps') ? 'فرمایش ولټوئ' : i18n.language.startsWith('en') ? 'Search purchase orders' : 'جستجوی سفارش خرید'
  useEffect(() => {
    if (!showFilter) return
    const timer = window.setTimeout(() => {setTerm(orderFilter.trim());setOrderPage(1)}, 250)
    return () => window.clearTimeout(timer)
  }, [showFilter, orderFilter])
  const ordersRequest: PurchaseOrderListRequest | null = canView && scope && showFilter && term ? {
    ...scope, page: orderPage, pageSize: 20, search: term
  } : null
  const orders = usePurchasingPage(identityKey, ordersRequest, purchasingApi.orders,
    (item, q) => item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  const selected = appliedFilter && scope && appliedFilter.legalEntityId === scope.legalEntityId &&
    appliedFilter.branchId === scope.branchId ? appliedFilter : null
  const request: GoodsReceiptDraftListRequest | null = canView && scope ? {
    ...scope, page, pageSize: 20, ...(selected ? { purchaseOrderId: selected.id } : {})
  } : null
  const { items, total, loading, error, refresh } = usePurchasingPage(identityKey, request,
    purchasingApi.receipts, (item, q) => item.legalEntityId === q.legalEntityId && item.branchId === q.branchId &&
      (!q.purchaseOrderId || item.purchaseOrderId === q.purchaseOrderId), revision)
  const pages = Math.max(1, Math.ceil(total / 20))
  useEffect(() => { if (request && !loading && !error && page > pages) setPage(pages) }, [request !== null, loading, error, page, pages])
  return <section className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} aria-label={t('sections.receipts')}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{t('sections.receipts')}</h2>
      <div className="flex gap-2"><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!canView || loading}
        onClick={refresh} title={t('actions.refresh')} aria-label={t('actions.refresh')}><RefreshCw size={16} aria-hidden="true"/></button>
      {canManage && onCreate && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={onCreate}>{t('actions.createReceipt')}</button>}</div>
    </header>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!canView || !scope} onClick={() => setShowFilter(old=>!old)} aria-expanded={showFilter}><span className="inline-flex items-center gap-2"><Search size={16} aria-hidden="true"/>{selected ? selected.orderCode : text}</span></button>
      {selected && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} title={t('actions.clear')} aria-label={t('actions.clear')} onClick={() => {setAppliedFilter(null);setOrderFilter('');setTerm('');setPage(1)}}><X size={16} aria-hidden="true"/></button>}
    </div>
    {showFilter && canView && scope && <div className="space-y-2 rounded-app-md border border-line p-3">
      <input type="search" aria-label={text} placeholder={text} maxLength={120} className={`${purchasingUiControl} rounded-app-md!`} value={orderFilter} onChange={e=>setOrderFilter(e.target.value)}/>
      <PurchasingWorkflowFeedback loading={orders.loading} error={orders.error}/>
      {term && !orders.loading && !orders.error && !orders.items.length && <p className="text-sm">{t('messages.noRecords')}</p>}
      <div className="max-h-52 overflow-y-auto divide-y divide-line">{orders.items.map(order=><button key={order.id} type="button" disabled={orders.loading || !!orders.error || term !== orderFilter.trim()} className="block w-full p-2 text-start text-sm hover:bg-surface-secondary" onClick={()=>{setAppliedFilter(order);setPage(1);setShowFilter(false)}}><bdi className="font-semibold">{order.orderCode}</bdi> · {order.supplierName ?? '—'}</button>)}</div>
      {term && <nav className="rounded-app-lg border border-line bg-surface p-1.5 flex items-center justify-between gap-2" aria-label={t('pagination.label')}>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={orders.loading || !!orders.error || term !== orderFilter.trim() || orderPage <= 1} onClick={()=>setOrderPage(n=>n-1)}>{t('pagination.previous')}</button>
        <bdi className="text-xs">{orderPage}/{Math.max(1,Math.ceil(orders.total/20))}</bdi>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={orders.loading || !!orders.error || term !== orderFilter.trim() || orderPage * 20 >= orders.total} onClick={()=>setOrderPage(n=>n+1)}>{t('pagination.next')}</button>
      </nav>}
    </div>}
    {(!scope || !canView) ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <><PurchasingWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.noRecords')}</p>}
      <UiTable density="compact" label={t('sections.receipts')}>
          <UiTableHead>
          <tr>
          <UiTh>{t('fields.receiptCode')}</UiTh>
          <UiTh>{t('fields.orderCode')}</UiTh>
          <UiTh>{t('fields.status')}</UiTh>
          <UiTh align="end">{t('fields.lines')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{items.map(receipt=><tr key={receipt.id}>
          <UiTd><button type="button" disabled={loading||!!error} className="mb-pro-row-button disabled:opacity-50" onClick={()=>onSelect(receipt)}><bdi>{receipt.receiptCode}</bdi><ChevronRight size={14} className="rtl:rotate-180" aria-hidden="true"/></button></UiTd>
          <UiTd><UiCellText value={receipt.purchaseOrderCode??selected?.orderCode??'—'}/><span className="block text-xs text-content-secondary"><UiCellText value={receipt.supplierName}/></span></UiTd>
          <UiTd>{t(`receiptStatuses.${receipt.status}`)}</UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{receipt.expectedLineCount}</bdi></UiTd>
          </tr>)}</tbody>
          </UiTable>
      <UiPagination label={t('pagination.label')} previous={t('pagination.previous')} next={t('pagination.next')}
        busy={loading||!!error} canPrevious={page>1} canNext={page<pages}
        onPrevious={()=>setPage(n=>Math.max(1,n-1))} onNext={()=>setPage(n=>n+1)}>
        <bdi>{page}/{pages} · {total}</bdi>
      </UiPagination></>}
  </section>
}
