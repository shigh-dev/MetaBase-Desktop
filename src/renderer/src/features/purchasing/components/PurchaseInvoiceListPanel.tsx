// src/renderer/src/features/purchasing/components/PurchaseInvoiceListPanel.tsx
import { useState } from 'react'
import { ArrowRight, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_INVOICE_STATUSES } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceListRequest, PurchaseInvoiceStatus, PurchaseInvoiceSummary } from '../../../../../shared/contracts/purchase-invoices'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingPanelProps } from '../hooks/usePurchasingResources'
import PurchaseResourcePicker from './PurchaseResourcePicker'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseInvoiceListPanelProps extends PurchasingPanelProps {
  readonly onSelect: (invoice: PurchaseInvoiceSummary) => void
}

export default function PurchaseInvoiceListPanel({ identityKey, scope, canView,
  onSelect, revision = 0 }: PurchaseInvoiceListPanelProps) {
  const { t } = useTranslation('purchasing')
  const [status, setStatus] = useState<PurchaseInvoiceStatus | ''>('')
  const [supplier, setSupplier] = useState('')
  const [page, setPage] = useState(1)
  const request: PurchaseInvoiceListRequest | null = scope && canView ? {
    ...scope, page, pageSize: 20, ...(status ? { status } : {}), ...(supplier ? { supplierPartyId: supplier } : {})
  } : null
  const { items, total, loading, error, refresh } = usePurchasingPage(identityKey, request,
    purchasingApi.invoices, (item, q) => item.legalEntityId === q.legalEntityId && item.branchId === q.branchId && (!q.supplierPartyId || item.supplierPartyId === q.supplierPartyId) && (!q.status || item.status === q.status), revision)
  return <section className={`${purchasingUiCard} space-y-3`} aria-label={t('sections.invoices')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{t('sections.invoices')}</h2>
      <button className={purchasingUiButton} type="button" disabled={!canView || loading} onClick={refresh}><RefreshCw size={16} aria-hidden className="inline me-2"/>{t('actions.refresh')}</button></header>
    <div className="grid gap-3 sm:grid-cols-2">
    {scope && canView && <PurchaseResourcePicker identityKey={identityKey} scope={scope} kind="SUPPLIER" label={t('fields.supplier')} value={supplier} disabled={!canView} optional onSelect={row => { setSupplier(row?.id ?? ''); setPage(1) }}/>}
    <label className="block text-sm">{t('fields.status')}
      <select className={purchasingUiControl} value={status} disabled={!canView}
        onChange={(e) => { setStatus(e.target.value as PurchaseInvoiceStatus | ''); setPage(1) }}>
        <option value="">{t('filters.allStatuses')}</option>
        {PURCHASE_INVOICE_STATUSES.map((value) => <option key={value} value={value}>{t(`invoiceStatuses.${value}`)}</option>)}
      </select></label></div>
    {(!scope || !canView) ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <><PurchasingWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.noRecords')}</p>}
      <ul className="divide-y divide-line">{!loading && !error && items.map(invoice => <li key={invoice.id}>
        <button type="button" className="w-full flex items-center justify-between gap-3 rounded-lg px-2 py-3 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand" onClick={() => onSelect(invoice)}>
          <span className="min-w-0 text-sm"><bdi className="font-semibold">{invoice.invoiceCode}</bdi>
            <span className="block truncate text-content-secondary">{invoice.supplierName} · <bdi>{invoice.invoiceDate.slice(0,10)}</bdi></span>
            <span className="block text-xs">{t(`invoiceStatuses.${invoice.status}`)} · {invoice.expectedLineCount} {t('fields.lines')}</span></span>
          <ArrowRight size={18} aria-hidden className="shrink-0 rtl:rotate-180"/>
        </button>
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
