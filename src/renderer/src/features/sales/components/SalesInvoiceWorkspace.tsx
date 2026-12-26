// src/renderer/src/features/sales/components/SalesInvoiceWorkspace.tsx
import PrintButton from '../../printing/components/PrintButton'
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
  canManage, canInspectFinancial, canSetupAccounting, canReceive, canSetupReceipt,
  initialInvoiceId}: SalesInvoiceWorkspaceProps): React.JSX.Element {
  const {t, i18n} = useTranslation('sales')
  const tr = (fa: string, ps: string, en: string): string =>
    i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('fa') ? fa : en
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [readinessRevision, setReadinessRevision] = useState(0)
  const [selection, setSelection] = useState<SalesInvoiceSummary | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(initialInvoiceId)
  const [creating, setCreating] = useState(false)
  const [readinessOpen, setReadinessOpen] = useState(false)
  const [accountingOpen, setAccountingOpen] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const select = (item: SalesInvoiceSummary): void => {
    setSelection(item)
    setSelectedId(item.id)
    setReadinessOpen(false)
    setAccountingOpen(false)
    setReceiptOpen(false)
  }
  const request: SalesInvoiceListRequest | null = canView ? {...scope, page, pageSize: 20} : null
  const result = useSalesInvoicePage(identityKey, request, revision)
  const detail = useSalesInvoiceRecord(identityKey, canView ? scope : null, selectedId, revision)
  const record = detail.record?.id === selectedId ? detail.record : null
  const selected = record ?? (selection?.id === selectedId ? selection : null)
  const pages = Math.max(1, Math.ceil(result.total / 20))
  const refresh = (): void => {
    setRevision(value => value + 1)
    setReadinessRevision(value => value + 1)
    setReadinessOpen(false)
    setAccountingOpen(false)
    setReceiptOpen(false)
  }
  const onFinancialUpdate = (invoice: SalesInvoiceSummary): void => {
    if (invoice.id !== selectedId || invoice.legalEntityId !== scope.legalEntityId ||
      invoice.branchId !== scope.branchId) return
    select(invoice)
    refresh()
  }
  return <div className="grid gap-3 xl:grid-cols-[minmax(300px,1fr)_minmax(0,1.5fr)]">
    <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.invoices', {defaultValue: 'Sales invoices'})}</h2>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={refresh} disabled={!canView}>
          {t('actions.refresh')}</button>
      </div>
      {canManage && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`}
        aria-expanded={creating} onClick={() => setCreating(value => !value)}>
        {t('actions.createInvoice', {defaultValue: 'Create invoice draft'})}</button>}
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      <div className="space-y-2">{result.items.map(item => <button key={item.id} type="button"
        aria-pressed={selectedId === item.id} onClick={() => select(item)}
        className={`w-full rounded-app-md border px-3 py-2 text-start text-sm hover:bg-surface-secondary ${selectedId === item.id ? 'border-brand' : 'border-line'}`}>
        <strong><bdi>{item.invoiceCode}</bdi></strong>
        <span className="ms-2">{t(`statuses.${item.status}`, {defaultValue: item.status})}</span>
        <span className="block text-xs text-content-secondary">{item.customerNameSnapshot}</span>
      </button>)}</div>
      {!result.loading && !result.items.length && !result.error && <p className="text-sm text-content-secondary">
        {t('states.emptyInvoices', {defaultValue: 'No sales invoices found.'})}</p>}
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={result.loading || page <= 1}
          onClick={() => setPage(value => Math.max(1, value - 1))}>{t('actions.previous')}</button>
        <span>{t('common.page')} {page} / {pages}</span>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={result.loading || page >= pages}
          onClick={() => setPage(value => Math.min(pages, value + 1))}>{t('actions.next')}</button>
      </div>
    </section>
    <div className="space-y-3">
      {creating && canManage && <SalesInvoiceCreateForm key={`${identityKey}:create-invoice`}
        identityKey={identityKey} scope={scope} onCreated={created => {
          if (created.legalEntityId !== scope.legalEntityId || created.branchId !== scope.branchId) return
          select(created)
          setCreating(false)
          setPage(1)
          refresh()
        }} onCancel={() => setCreating(false)}/>}
      {selectedId && <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
        <h3 className="font-semibold"><bdi>{selected?.invoiceCode ?? t('sections.invoices')}</bdi></h3>
        {selected && <p className="text-sm">{t('fields.status')}: {t(`statuses.${selected.status}`, {defaultValue: selected.status})}</p>}
        <SalesOrderWorkflowFeedback loading={detail.loading} error={detail.error}/>
        {record && <>
          {record.status==='POSTED'&&<PrintButton source={{documentType:'sales.invoice',documentId:record.id,legalEntityId:scope.legalEntityId,branchId:scope.branchId}} className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`}/>}
          <p className="text-sm">{t('fields.taxState')}: {record.taxCalculationStatus === 'FINAL' ? t('common.yes') :
            t('messages.invoiceTaxPending', {defaultValue: 'Invoice tax recalculation remains pending.'})}</p>
          <h4 className="font-semibold">{t('sections.currencyTotals')}</h4>
          <div className="grid gap-2 sm:grid-cols-2">{record.currencyTotals.map(total => <div key={total.currencyCode} className="rounded-app-sm border border-line p-3 text-sm">
            <span className="text-xs text-content-secondary">{total.currencyCode}</span>
            {total.laborFeeMinor && <p className="flex gap-2 text-xs"><span>{t('labor.label')}:</span><bdi>{total.laborFeeMinor}</bdi> {t('common.minorUnits')}</p>}
            <p className="font-semibold tabular-nums" dir="ltr"><bdi>{total.totalAmountMinor}</bdi> {t('common.minorUnits')}</p>
          </div>)}</div>
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          <div className="max-h-96 space-y-2 overflow-y-auto">{record.lines.map(line => <div key={line.id}
            className="rounded-app-md border border-line p-3 text-sm">
            <p className="font-medium">{line.productName}</p>
            <p>{t('fields.quantityScaled')}: <bdi>{formatSalesScaled(line.invoicedQuantityScaled, line.quantityScale)}</bdi> {line.unitName}</p>
            <p>{t('fields.totalMinor')}: <bdi>{line.lineTotalMinor}</bdi> {line.currencyCode} {t('common.minorUnits')}</p>
          </div>)}</div>
          {canInspectFinancial && <div className="border-t border-line pt-3 space-y-3">
            <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={readinessOpen}
              onClick={() => setReadinessOpen(value => !value)}>
              {tr('بررسی آمادگی مالی', 'د مالي چمتووالي کتنه', 'Inspect financial readiness')}</button>
            {readinessOpen && <SalesInvoiceReadinessPanel
              key={`${identityKey}:${record.id}:${record.version}:${revision}:${readinessRevision}`}
              identityKey={identityKey} scope={scope} invoiceId={record.id} onApproved={onFinancialUpdate}/>}
          </div>}
          {record.status === 'APPROVED' && canSetupAccounting && <div className="space-y-2">
            <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={accountingOpen}
              onClick={() => setAccountingOpen(value => !value)}>
              {tr('تنظیمات حسابداری', 'د حسابدارۍ امستنې', 'Accounting setup')}</button>
            {accountingOpen && <SalesAccountingSetupPanel identityKey={identityKey}
              scope={{...scope, invoiceId: record.id, version: record.version}}
              onApplied={() => {setReadinessOpen(false); setReadinessRevision(value => value + 1)}}/>}
          </div>}
          {record.status === 'POSTED' && canReceive && <div className="space-y-2">
            <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={receiptOpen}
              onClick={() => setReceiptOpen(value => !value)}>
              {tr('دریافت وجه', 'د پیسو ترلاسه کول', 'Receive payment')}</button>
            {receiptOpen && <SalesSettlementPanel identityKey={identityKey}
              scope={{...scope, invoiceId: record.id}}
              canReceive={canReceive} canSetup={canSetupReceipt} onPosted={() => setRevision(value => value + 1)}/>}
          </div>}
        </>}
        {!record && !detail.loading && !detail.error && <p className="text-sm text-content-secondary">
          {t('messages.staleRecord')}</p>}
        {!canInspectFinancial && <p className="text-xs text-content-secondary">
          {t('messages.financialRestricted', {defaultValue: 'Financial readiness requires sensitive customer permissions.'})}</p>}
      </section>}
    </div>
  </div>
}
