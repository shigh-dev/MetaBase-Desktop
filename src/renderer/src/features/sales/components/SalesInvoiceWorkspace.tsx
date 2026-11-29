// src/renderer/src/features/sales/components/SalesInvoiceWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesInvoiceSummary, SalesInvoiceListRequest } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { salesUiButton, salesUiCard, formatSalesScaled } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { useSalesInvoicePage, useSalesInvoiceRecord } from '../hooks/useSalesDocumentResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'
import SalesInvoiceCreateForm from './SalesInvoiceCreateForm'
import SalesInvoiceReadinessPanel from './SalesInvoiceReadinessPanel'
import SalesAccountingSetupPanel from './SalesAccountingSetupPanel'
import SalesSettlementPanel from './SalesSettlementPanel'

export interface SalesInvoiceWorkspaceProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly canInspectFinancial: boolean
  readonly canSetupAccounting: boolean
  readonly canReceive: boolean
  readonly canSetupReceipt: boolean
  readonly initialInvoiceId: string | null
}
export default function SalesInvoiceWorkspace({identityKey, scope, canView,
  canManage, canInspectFinancial, canSetupAccounting, canReceive, canSetupReceipt, initialInvoiceId}: SalesInvoiceWorkspaceProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [listRevision, setListRevision] = useState(0)
  const [readinessRevision, setReadinessRevision] = useState(0)
  const [selection, setSelected] = useState<SalesInvoiceSummary | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(initialInvoiceId)
  const select = (item: SalesInvoiceSummary) => { setSelected(item); setSelectedId(item.id) }
  const [creating, setCreating] = useState(false)
  const request: SalesInvoiceListRequest | null = canView ? {...scope, page, pageSize: 20} : null
  const result = useSalesInvoicePage(identityKey, request, revision + listRevision)
  const detail = useSalesInvoiceRecord(identityKey, canView ? scope : null,
    selectedId, revision)
  const record = detail.record && detail.record.id === selectedId ? detail.record : null
  const selected = record ?? (selection?.id === selectedId ? selection : null)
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
        aria-pressed={selectedId === item.id} onClick={() => select(item)}
        className="w-full rounded-xl border border-line px-3 py-2 text-start text-sm hover:bg-surface-secondary">
        <strong>{item.invoiceCode}</strong>
        <span className="ms-2">{t(`statuses.${item.status}`, {defaultValue: item.status})}</span>
        <span className="block text-xs text-content-secondary">{item.customerNameSnapshot}</span>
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
          select(created); setCreating(false); setPage(1); setRevision((v) => v + 1)
        }} onCancel={() => setCreating(false)}/>}
      {selectedId && <section className={`${salesUiCard} space-y-3`}>
        <h3 className="font-semibold">{selected?.invoiceCode ?? t('sections.invoices')}</h3>
        {selected && <p>{t('fields.status')}: {t(`statuses.${selected.status}`, {defaultValue: selected.status})}</p>}
        <SalesOrderWorkflowFeedback loading={detail.loading} error={detail.error}/>
        {record && <>
          <p className="text-sm">{t('fields.taxState')}: {record.taxCalculationStatus === 'FINAL' ? t('common.yes') : t('messages.invoiceTaxPending', {defaultValue: 'Invoice tax recalculation remains pending.'})}</p>
          <h4 className="font-semibold">{t('sections.currencyTotals')}</h4>
          {record.currencyTotals.map((total) => <p key={total.currencyCode} className="text-sm">
            {total.currencyCode}: {total.totalAmountMinor} {t('common.minorUnits')}</p>)}
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          {record.lines.map((line) => <div key={line.id} className="rounded-xl border border-line p-3 text-sm">
            <p>{line.productName}</p>
            <p>{t('fields.quantityScaled')}: {formatSalesScaled(line.invoicedQuantityScaled, line.quantityScale)} {line.unitName}</p>
            <p>{t('fields.totalMinor')}: {line.lineTotalMinor} {line.currencyCode}</p>
          </div>)}
        </>}
        {!record && !detail.loading && !detail.error && <p>{t('messages.staleRecord')}</p>}
        {record && canInspectFinancial && <SalesInvoiceReadinessPanel key={`${identityKey}:${record.id}:readiness:${revision}:${readinessRevision}`}
          identityKey={identityKey} scope={scope} invoiceId={record.id} onApproved={invoice => { select(invoice); setRevision(v => v + 1) }}/>}
        {record?.status === 'APPROVED' && canSetupAccounting && <SalesAccountingSetupPanel
          identityKey={identityKey} scope={{...scope, invoiceId: record.id, version: record.version}}
          onApplied={() => setReadinessRevision(v => v + 1)}/>}
        {record?.status === 'POSTED' && canReceive && <SalesSettlementPanel
          identityKey={identityKey} scope={{...scope, invoiceId: record.id}}
          canReceive={canReceive} canSetup={canSetupReceipt} onPosted={() => setListRevision(v => v + 1)}/>}
        {!canInspectFinancial && <p className="text-xs text-content-secondary">
          {t('messages.financialRestricted', {defaultValue: 'Financial readiness requires sensitive customer permissions.'})}</p>}
      </section>}
    </div>
  </div>
}
