// src/renderer/src/features/purchasing/components/PurchaseInvoiceListPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_INVOICE_STATUSES } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceListRequest, PurchaseInvoiceStatus, PurchaseInvoiceSummary } from '../../../../../shared/contracts/purchase-invoices'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingPanelProps } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseInvoiceListPanelProps extends PurchasingPanelProps {
  readonly onSelect: (invoice: PurchaseInvoiceSummary) => void
}

export default function PurchaseInvoiceListPanel({ identityKey, scope, canView,
  onSelect, revision = 0 }: PurchaseInvoiceListPanelProps) {
  const { t } = useTranslation('purchasing')
  const [status, setStatus] = useState<PurchaseInvoiceStatus | ''>('')
  const [page, setPage] = useState(1)
  const request: PurchaseInvoiceListRequest | null = scope && canView ? {
    ...scope, page, pageSize: 20, ...(status ? { status } : {})
  } : null
  const { items, total, loading, error, refresh } = usePurchasingPage(identityKey, request,
    purchasingApi.invoices, (item, q) => item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  return <section className={`${purchasingUiCard} space-y-3`} aria-label={t('sections.invoices')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{t('sections.invoices')}</h2>
      <button className={purchasingUiButton} type="button" disabled={!canView || loading} onClick={refresh}>{t('actions.refresh')}</button></header>
    <label className="block max-w-xs text-sm">{t('fields.status')}
      <select className={purchasingUiControl} value={status} disabled={!canView}
        onChange={(e) => { setStatus(e.target.value as PurchaseInvoiceStatus | ''); setPage(1) }}>
        <option value="">{t('filters.allStatuses')}</option>
        {PURCHASE_INVOICE_STATUSES.map((value) => <option key={value} value={value}>{t(`invoiceStatuses.${value}`)}</option>)}
      </select></label>
    {(!scope || !canView) ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <><PurchasingWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.noRecords')}</p>}
      <ul className="divide-y divide-line">{items.map((invoice) => <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="text-sm"><p className="font-semibold">{invoice.invoiceCode}</p>
          <p>{t(`invoiceStatuses.${invoice.status}`)} · {invoice.expectedLineCount} {t('fields.lines')}</p>
          <p className="text-content-secondary">{invoice.supplierName} · <bdi>{invoice.invoiceDate.slice(0,10)}</bdi></p></div>
        <button className={purchasingUiButton} type="button" onClick={() => onSelect(invoice)}>{t('actions.view')}</button>
      </li>)}</ul>
      <nav className="flex items-center justify-between gap-2" aria-label={t('pagination.label')}>
        <button className={purchasingUiButton} type="button" disabled={loading || page <= 1} onClick={() => setPage((n) => n - 1)}>
          {t('pagination.previous')}</button>
        <span className="text-sm">{page} · {total}</span>
        <button className={purchasingUiButton} type="button" disabled={loading || page * 20 >= total} onClick={() => setPage((n) => n + 1)}>
          {t('pagination.next')}</button>
      </nav></>}
  </section>
}
