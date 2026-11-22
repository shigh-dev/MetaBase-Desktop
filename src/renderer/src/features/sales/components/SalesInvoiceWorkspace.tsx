// src\renderer\src\features\sales\components\SalesInvoiceWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesInvoiceSummary, SalesInvoiceListRequest } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { salesUiButton, salesUiCard } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { useSalesInvoicePage, useSalesInvoiceRecord } from '../hooks/useSalesDocumentResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'
import SalesInvoiceCreateForm from './SalesInvoiceCreateForm'
import SalesInvoiceReadinessPanel from './SalesInvoiceReadinessPanel'

export interface SalesInvoiceWorkspaceProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly canInspectFinancial: boolean
}
export default function SalesInvoiceWorkspace({identityKey, scope, canView,
  canManage, canInspectFinancial}: SalesInvoiceWorkspaceProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<SalesInvoiceSummary | null>(null)
  const [creating, setCreating] = useState(false)
  const request: SalesInvoiceListRequest | null = canView ? {...scope, page, pageSize: 20} : null
  const result = useSalesInvoicePage(identityKey, request, revision)
  const detail = useSalesInvoiceRecord(identityKey, canView ? scope : null,
    selected?.id ?? null, revision)
  const record = detail.record && detail.record.version === selected?.version ?
    detail.record : null
  const pages = Math.max(1, Math.ceil(result.total / 20))
  return <div className="grid gap-4 xl:grid-cols-[minmax(300px,1fr)_minmax(0,1.5fr)]">
    <section className={`${salesUiCard} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.invoices', {defaultValue: 'Sales invoices'})}</h2>
        <button type="button" className={salesUiButton} onClick={() => setRevision((v) => v + 1)}>
          {t('actions.refresh')}</button>
      </div>
      {canManage && <button type="button" className={salesUiButton}
        onClick={() => setCreating((v) => !v)}>{t('actions.createInvoice', {defaultValue: 'Create invoice draft'})}</button>}
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      <div className="space-y-2">{result.items.map((item) => <button key={item.id} type="button"
        aria-pressed={selected?.id === item.id} onClick={() => setSelected(item)}
        className="w-full rounded-xl border border-line px-3 py-2 text-start text-sm hover:bg-surface-secondary">
        <strong>{item.invoiceCode}</strong>
        <span className="ms-2">{t(`statuses.${item.status}`, {defaultValue: item.status})}</span>
        <span className="block text-xs text-content-secondary" dir="ltr">{item.id}</span>
      </button>)}</div>
      {!result.loading && !result.items.length && !result.error && <p>{t('states.emptyInvoices', {
        defaultValue: 'No sales invoices found.'})}</p>}
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" className={salesUiButton} disabled={page <= 1}
          onClick={() => setPage((v) => Math.max(1, v - 1))}>{t('actions.previous')}</button>
        <span>{t('common.page')} {page} / {pages}</span>
        <button type="button" className={salesUiButton} disabled={result.loading || page >= pages}
          onClick={() => setPage((v) => Math.min(pages, v + 1))}>{t('actions.next')}</button>
      </div>
    </section>
    <div className="space-y-4">
      {creating && canManage && <SalesInvoiceCreateForm key={`${identityKey}:create-invoice`}
        identityKey={identityKey} scope={scope} onCreated={(created) => {
          if (created.legalEntityId !== scope.legalEntityId || created.branchId !== scope.branchId) return
          setSelected(created); setCreating(false); setPage(1); setRevision((v) => v + 1)
        }} onCancel={() => setCreating(false)}/>}
      {selected && <section className={`${salesUiCard} space-y-3`}>
        <h3 className="font-semibold">{selected.invoiceCode}</h3>
        <p>{t('fields.status')}: {t(`statuses.${selected.status}`, {defaultValue: selected.status})}</p>
        <SalesOrderWorkflowFeedback loading={detail.loading} error={detail.error}/>
        {record && <>
          <p className="text-sm">{t('fields.taxState')}: {t('messages.invoiceTaxPending', {
            defaultValue: 'Invoice tax recalculation remains pending.'})}</p>
          <h4 className="font-semibold">{t('sections.currencyTotals')}</h4>
          {record.currencyTotals.map((total) => <p key={total.currencyCode} className="text-sm">
            {total.currencyCode}: {total.totalAmountMinor} {t('common.minorUnits')}</p>)}
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          {record.lines.map((line) => <div key={line.id} className="rounded-xl border border-line p-3 text-sm">
            <p dir="ltr">{line.productId}</p>
            <p>{t('fields.quantityScaled')}: {line.invoicedQuantityScaled}</p>
            <p>{t('fields.totalMinor')}: {line.lineTotalMinor} {line.currencyCode}</p>
          </div>)}
        </>}
        {!record && !detail.loading && !detail.error && <p>{t('messages.staleRecord')}</p>}
        {canInspectFinancial && <SalesInvoiceReadinessPanel key={`${identityKey}:${selected.id}:readiness`}
          identityKey={identityKey} scope={scope} invoiceId={selected.id}/>}
        {!canInspectFinancial && <p className="text-xs text-content-secondary">
          {t('messages.financialRestricted', {defaultValue: 'Financial readiness requires sensitive customer permissions.'})}</p>}
      </section>}
    </div>
  </div>
}
