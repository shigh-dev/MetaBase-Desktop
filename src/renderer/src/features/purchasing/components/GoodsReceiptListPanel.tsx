// src\renderer\src\features\purchasing\components\GoodsReceiptListPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GoodsReceiptDraftListRequest, GoodsReceiptDraftSummary } from '../../../../../shared/contracts/goods-receipt-drafts'
import { isInventoryUuid } from '../../../../../shared/contracts/purchasing-validation'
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
  const { t } = useTranslation('purchasing')
  const [page, setPage] = useState(1)
  const [orderFilter, setOrderFilter] = useState('')
  const [appliedFilter, setAppliedFilter] = useState('')
  const invalidFilter = appliedFilter.length > 0 && !isInventoryUuid(appliedFilter)
  const request: GoodsReceiptDraftListRequest | null = canView && scope && !invalidFilter ? {
    ...scope, page, pageSize: 20, ...(appliedFilter ? { purchaseOrderId: appliedFilter } : {})
  } : null
  const { items, total, loading, error, refresh } = usePurchasingPage(identityKey, request,
    purchasingApi.receipts, (item, q) => item.legalEntityId === q.legalEntityId && item.branchId === q.branchId,
    revision)
  return <section className={`${purchasingUiCard} space-y-3`} aria-label={t('sections.receipts')}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{t('sections.receipts')}</h2>
      <div className="flex gap-2"><button type="button" className={purchasingUiButton} disabled={!canView || loading}
        onClick={refresh}>{t('actions.refresh')}</button>
      {canManage && onCreate && <button type="button" className={purchasingUiButton} onClick={onCreate}>{t('actions.createReceipt')}</button>}</div>
    </header>
    <form onSubmit={(e) => { e.preventDefault(); setPage(1); setAppliedFilter(orderFilter.trim()) }} className="flex flex-wrap items-end gap-2">
      <label className="text-sm">{t('fields.purchaseOrderId')}
        <input className={purchasingUiControl} dir="ltr" maxLength={36} value={orderFilter}
          onChange={(e) => setOrderFilter(e.target.value)}/></label>
      <button className={purchasingUiButton} type="submit">{t('actions.filter')}</button>
      <button className={purchasingUiButton} type="button" onClick={() => { setOrderFilter(''); setAppliedFilter(''); setPage(1) }}>
        {t('actions.clear')}</button></form>
    {(!scope || !canView) ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <><PurchasingWorkflowFeedback loading={loading} error={invalidFilter ? 'errors.invalidForm' : error}/>
      {!invalidFilter && !loading && !error && items.length === 0 && <p>{t('messages.noRecords')}</p>}
      <ul className="divide-y divide-line">{items.map((receipt) => <li key={receipt.id} className="flex items-center justify-between gap-3 py-3">
        <div className="text-sm"><p className="font-semibold">{receipt.receiptCode}</p>
          <p>{t(`receiptStatuses.${receipt.status}`)} · {receipt.expectedLineCount} {t('fields.lines')}</p></div>
        <button className={purchasingUiButton} type="button" onClick={() => onSelect(receipt)}>{t('actions.view')}</button>
      </li>)}</ul>
      <nav className="flex items-center justify-between gap-2" aria-label={t('pagination.label')}>
        <button className={purchasingUiButton} type="button" disabled={loading || page <= 1} onClick={() => setPage((n) => n - 1)}>
          {t('pagination.previous')}</button><span className="text-sm">{page} · {total}</span>
        <button className={purchasingUiButton} type="button" disabled={loading || page * 20 >= total} onClick={() => setPage((n) => n + 1)}>
          {t('pagination.next')}</button></nav></>}
  </section>
}
