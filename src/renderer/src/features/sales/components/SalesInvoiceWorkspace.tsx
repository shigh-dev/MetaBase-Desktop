import { UiPagination } from '../../../components/ui/UiPagination'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
import { formatDisplayScaled, formatDocumentMoney, useDocumentCurrencyScales } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesInvoiceWorkspace.tsx
import PrintButton from '../../printing/components/PrintButton'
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
  const scales = useDocumentCurrencyScales(identityKey, scope, record?.currencyTotals.map(total=>total.currencyCode) ?? [], revision)
  const money = (raw:string,code:string) => formatDocumentMoney(raw,code,scales,t('common.minorUnits'))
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
  return <div className="grid gap-3 2xl:grid-cols-[minmax(340px,0.8fr)_minmax(0,1.6fr)]">
    <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.invoices', {defaultValue: 'Sales invoices'})}</h2>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={refresh} disabled={!canView}>
          {t('actions.refresh')}</button>
      </div>
      {canManage && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`}
        aria-expanded={creating} onClick={() => setCreating(value => !value)}>
        {t('actions.createInvoice', {defaultValue: 'Create invoice draft'})}</button>}
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      <UiTable density="compact" label={t('sections.invoices')}>
          <UiTableHead>
          <tr>
          <UiTh>{t('fields.invoiceCode')}</UiTh>
          <UiTh>{tr('مشتری','پېرودونکی','Customer')}</UiTh>
          <UiTh>{t('fields.status')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{result.items.map(item=><tr key={item.id} data-selected={selectedId===item.id}>
          <UiTd><button type="button" className="mb-pro-row-button" aria-pressed={selectedId===item.id} onClick={()=>select(item)}><bdi>{item.invoiceCode}</bdi></button></UiTd>
          <UiTd><UiCellText value={item.customerNameSnapshot}/></UiTd>
          <UiTd>{t(`statuses.${item.status}`,{defaultValue:item.status})}</UiTd>
          </tr>)}</tbody>
          </UiTable>
      {!result.loading && !result.items.length && !result.error && <p className="text-sm text-content-secondary">
        {t('states.emptyInvoices', {defaultValue: 'No sales invoices found.'})}</p>}
      <UiPagination label={t('common.page')} previous={t('actions.previous')} next={t('actions.next')}
        busy={result.loading || !canView} canPrevious={page>1} canNext={page<pages}
        onPrevious={()=>setPage(value=>Math.max(1,value-1))} onNext={()=>setPage(value=>Math.min(pages,value+1))}>
        <bdi>{page} / {pages}</bdi>
      </UiPagination>
    </section>
    <div className="min-w-0 space-y-3">
      {creating && canManage && <SalesInvoiceCreateForm key={`${identityKey}:create-invoice`}
        identityKey={identityKey} scope={scope} onCreated={created => {
          if (created.legalEntityId !== scope.legalEntityId || created.branchId !== scope.branchId) return
          select(created)
          setCreating(false)
          setPage(1)
          refresh()
        }} onCancel={() => setCreating(false)}/>}
      {selectedId && <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
        <h3 className="font-semibold"><bdi>{selected?.invoiceCode ?? t('sections.invoices')}</bdi></h3>
        {selected && <p className="text-sm">{t('fields.status')}: {t(`statuses.${selected.status}`, {defaultValue: selected.status})}</p>}
        <SalesOrderWorkflowFeedback loading={detail.loading} error={detail.error}/>
        {record && <>
          {record.status==='POSTED'&&<PrintButton source={{documentType:'sales.invoice',documentId:record.id,legalEntityId:scope.legalEntityId,branchId:scope.branchId}} className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`}/>}
          <p className="text-sm">{t('fields.taxState')}: {record.taxCalculationStatus === 'FINAL' ? t('common.yes') :
            t('messages.invoiceTaxPending', {defaultValue: 'Invoice tax recalculation remains pending.'})}</p>
          <h4 className="font-semibold">{t('sections.currencyTotals')}</h4>
          <UiTable density="compact" label={t('sections.currencyTotals')}>
          <UiTableHead>
          <tr>
          <UiTh>{t('fields.currency')}</UiTh>
          <UiTh align="end">{tr('جمع اجناس','د توکو ټول','Gross')}</UiTh>
          <UiTh align="end">{tr('تخفیف','تخفیف','Discount')}</UiTh>
          <UiTh align="end">{tr('مالیات','مالیه','Tax')}</UiTh>
          <UiTh align="end">{t('labor.label')}</UiTh>
          <UiTh align="end">{tr('مجموع','ټول','Total')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{record.currencyTotals.map(total=><tr key={total.currencyCode}>
          <UiTd><bdi dir="ltr" className="mb-pro-number">{total.currencyCode}</bdi></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(total.grossAmountMinor,total.currencyCode)}</bdi></UiTd>
 <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(total.discountMinor,total.currencyCode)}</bdi></UiTd>
 <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(total.taxAmountMinor,total.currencyCode)}</bdi></UiTd>
 <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{total.laborFeeMinor ? money(total.laborFeeMinor,total.currencyCode) : '—'}</bdi></UiTd>
          <UiTd numeric><strong><bdi dir="ltr" className="mb-pro-number">{money(total.totalAmountMinor,total.currencyCode)}</bdi></strong></UiTd>
          </tr>)}</tbody>
          </UiTable>
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          <UiTable density="compact" bounded label={t('fields.lines')}>
          <UiTableHead>
          <tr>
          <UiTh>{tr('جنس','توکی','Product')}</UiTh>
          <UiTh align="end">{tr('تعداد','مقدار','Quantity')}</UiTh>
          <UiTh>{tr('واحد','واحد','Unit')}</UiTh>
          <UiTh align="end">{tr('مجموع','ټول','Total')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{record.lines.map(line=><tr key={line.id}>
          <UiTd><UiCellText value={line.productName}/></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.invoicedQuantityScaled,line.quantityScale)}</bdi></UiTd>
          <UiTd><UiCellText value={line.unitName}/></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(line.lineTotalMinor,line.currencyCode)}</bdi></UiTd>
          </tr>)}</tbody>
          </UiTable>
          {canInspectFinancial && <div className="border-t border-line pt-3 space-y-3">
            <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} aria-expanded={readinessOpen}
              onClick={() => setReadinessOpen(value => !value)}>
              {tr('بررسی آمادگی مالی', 'د مالي چمتووالي کتنه', 'Inspect financial readiness')}</button>
            {readinessOpen && <SalesInvoiceReadinessPanel
              key={`${identityKey}:${record.id}:${record.version}:${revision}:${readinessRevision}`}
              identityKey={identityKey} scope={scope} invoiceId={record.id} onApproved={onFinancialUpdate}/>}
          </div>}
          {record.status === 'APPROVED' && canSetupAccounting && <div className="space-y-2">
            <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} aria-expanded={accountingOpen}
              onClick={() => setAccountingOpen(value => !value)}>
              {tr('تنظیمات حسابداری', 'د حسابدارۍ امستنې', 'Accounting setup')}</button>
            {accountingOpen && <SalesAccountingSetupPanel identityKey={identityKey}
              scope={{...scope, invoiceId: record.id, version: record.version}}
              onApplied={() => {setReadinessOpen(false); setReadinessRevision(value => value + 1)}}/>}
          </div>}
          {record.status === 'POSTED' && canReceive && <div className="space-y-2">
            <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} aria-expanded={receiptOpen}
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
