// src/renderer/src/features/sales/components/SalesInvoiceCreateForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateSalesInvoiceDraftRequest, SALES_INVOICE_METHODS } from '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import type { SalesInvoiceRecord, SalesInvoiceSourceOption } from '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { parseLaborMinor } from '../../../../../shared/contracts/invoice-labor'
import { salesDocumentApi, useSalesInvoiceSources } from '../hooks/useSalesDocumentResources'
import { salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

const labels = {
  fa: {source:'رسید تحویل ثبت‌شده', search:'جستجوی شماره رسید، سفارش یا مشتری', empty:'رسید قابل انتخاب یافت نشد.', choose:'رسید را انتخاب کنید.', auto:'شماره فاکتور خودکار ایجاد می‌شود.', pending:'فاکتور فعلاً پیش‌نویس است؛ ثبت مالی و مالیات نهایی نشده‌اند.', copy:'کپی خطا', failed:'کپی نشد؛ کد را دستی کپی کنید.', retry:'تازه‌سازی', locked:'نتیجه ذخیره نامشخص است؛ همان درخواست را دوباره ارسال کنید یا ابتدا فهرست فاکتورها را بررسی کنید.'},
  ps: {source:'ثبت شوی تحویلي سند', search:'د تحویل، فرمایش یا پېرودونکي لټون', empty:'د ټاکلو وړ سند نشته.', choose:'د تحویل سند وټاکئ.', auto:'د بل شمېره په اتومات ډول جوړېږي.', pending:'بل اوس مسوده ده؛ مالي ثبت او مالیه نهايي شوي نه دي.', copy:'تېروتنه کاپي کړئ', failed:'کاپي ونه شوه؛ کوډ په لاس کاپي کړئ.', retry:'تازه کول', locked:'د ثبت پایله نامعلومه ده؛ هماغه غوښتنه بیا واستوئ یا لومړی د بلونو لېست وګورئ.'},
  en: {source:'Posted delivery', search:'Search delivery, order or customer', empty:'No available delivery found.', choose:'Select a delivery.', auto:'Invoice number is generated automatically.', pending:'This is a draft; financial posting and tax are not finalized.', copy:'Copy error', failed:'Copy failed; copy the code manually.', retry:'Refresh', locked:'Save outcome is uncertain; retry the same request or review the invoice list first.'}
} as const
export interface SalesInvoiceCreateFormProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly onCreated: (record: SalesInvoiceRecord) => void
  readonly onCancel: () => void
}
export default function SalesInvoiceCreateForm({identityKey, scope, onCreated, onCancel}: SalesInvoiceCreateFormProps): React.JSX.Element {
  const {t,i18n} = useTranslation('sales')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const [selected,setSelected] = useState<SalesInvoiceSourceOption|null>(null)
  const [search,setSearch] = useState('')
  const [laborInput,setLaborInput] = useState('')
  const [laborCurrency,setLaborCurrency] = useState('')
  const [query,setQuery] = useState({search:'',page:1})
  const [requestKey,setRequestKey] = useState(() => crypto.randomUUID())
  const [saving,setSaving] = useState(false)
  const [attempted,setAttempted] = useState(false)
  const [error,setError] = useState<string|null>(null)
  const [copyFailed,setCopyFailed] = useState(false)
  const busy = useRef(false)
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}`
  const active = useRef(key)
  useEffect(() => { active.current=key; return () => { active.current='' } }, [key])
  useEffect(() => { const timer=window.setTimeout(()=>setQuery(old=>old.search===search.trim()?old:{search:search.trim(),page:1}),250);return ()=>window.clearTimeout(timer) },[search])
  const sources=useSalesInvoiceSources(identityKey,attempted?null:{...scope,...query,pageSize:25})
  const pages=Math.max(1,Math.ceil(sources.total/25))
  const choose=(row:SalesInvoiceSourceOption):void=>{
    if(busy.current||attempted||row.legalEntityId!==scope.legalEntityId||row.branchId!==scope.branchId||
      sources.loading||!!sources.error||query.search!==search.trim())return
    setSelected(row);setLaborInput('');setLaborCurrency(row.currencies?.[0]?.currencyCode ?? '');setRequestKey(crypto.randomUUID());setError(null);setCopyFailed(false)
  }
  const submit=async(event:FormEvent<HTMLFormElement>):Promise<void>=>{
    event.preventDefault()
    if(busy.current||!selected||selected.legalEntityId!==scope.legalEntityId||selected.branchId!==scope.branchId)return
    const currency = selected.currencies?.find(row=>row.currencyCode===laborCurrency)
    const fee = laborInput.trim() ? (currency ? parseLaborMinor(laborInput,currency.minorUnits) : null) : 0n
    if (fee === null) {setError('errors.invalidForm');return}
    const input={...scope,deliveryId:selected.id,idempotencyKey:requestKey,...(fee>0n?{labor:{currencyCode:laborCurrency,amountMinor:fee.toString()}}:{})}
    if(!isCreateSalesInvoiceDraftRequest(input)){setError('errors.invalidForm');return}
    busy.current=true;setSaving(true);setAttempted(true);setError(null)
    const submittedIdentity=key
    try {
      const record=await salesDocumentApi.invoices.create(input)
      if(active.current!==submittedIdentity)return
      if(!record||record.legalEntityId!==scope.legalEntityId||record.branchId!==scope.branchId||record.deliveryNoteId!==input.deliveryId||
        typeof record.invoiceCode!=='string'||!record.invoiceCode||record.status!=='DRAFT'||record.financialPostingEnabled!==false)throw new Error('INVALID_RESPONSE')
      onCreated(record)
    }catch(problem:unknown){if(active.current===submittedIdentity)setError(salesErrorKey(problem))}
    finally{busy.current=false;if(active.current===submittedIdentity)setSaving(false)}
  }
  const diagnostic=error?`${SALES_INVOICE_METHODS.CREATE_DRAFT} · ${error}`:sources.error?`${SALES_INVOICE_METHODS.SOURCES} · ${sources.error}`:null
  return <form onSubmit={event=>void submit(event)} className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <h3 className="font-semibold">{t('actions.createInvoice')}</h3>
    <p className="text-xs text-content-secondary">{text.auto} {text.pending}</p>
    <label className="block text-sm">{text.source}<input type="search" maxLength={120} className={`${salesUiControl} rounded-app-md!`} value={search} disabled={saving||attempted} placeholder={text.search} onChange={e=>{setSearch(e.target.value);setSelected(null);setError(null)}}/></label>
    {selected&&<p className="rounded-app-sm border border-line p-2 text-sm"><bdi>{selected.deliveryCode}</bdi> · {selected.customerName}</p>}
    {!attempted&&<>
      <SalesOrderWorkflowFeedback loading={sources.loading} error={sources.error}/>
      <div className="max-h-60 overflow-y-auto divide-y divide-line">
        {sources.items.map(row=><button type="button" key={row.id} aria-pressed={selected?.id===row.id} disabled={saving||sources.loading||!!sources.error||query.search!==search.trim()} className="block w-full rounded-app-sm p-2 text-start text-sm hover:bg-surface-secondary" onClick={()=>choose(row)}>
          <strong><bdi>{row.deliveryCode}</bdi></strong> · {row.customerName}<span className="block text-xs text-content-secondary"><bdi>{row.orderCode}</bdi> · {new Date(row.postedAt).toLocaleDateString(i18n.language)}</span></button>)}
      </div>
      {!sources.loading&&!sources.error&&!sources.items.length&&<p className="text-sm">{text.empty}</p>}
      <div className="flex items-center justify-between gap-2"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={query.page<=1||sources.loading} onClick={()=>setQuery(q=>({...q,page:q.page-1}))}>{t('actions.previous')}</button><span>{query.page} / {pages}</span><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={query.page>=pages||sources.loading} onClick={()=>setQuery(q=>({...q,page:q.page+1}))}>{t('actions.next')}</button><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={sources.loading} onClick={sources.refresh}>{text.retry}</button></div>
    </>}
    {selected && !!selected.currencies?.length && <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">{t('labor.optional')}<input className={`${salesUiControl} rounded-app-md!`} dir="ltr" inputMode="decimal" placeholder="0" maxLength={30} disabled={saving||attempted} value={laborInput} onChange={e=>setLaborInput(e.target.value)}/></label><label className="text-sm">{t('fields.currencyCode')}<select className={`${salesUiControl} rounded-app-md!`} value={laborCurrency} disabled={saving||attempted} onChange={e=>{setLaborCurrency(e.target.value);setLaborInput('')}}>{selected.currencies.map(c=><option key={c.currencyCode}>{c.currencyCode}</option>)}</select></label></div>}
    {!selected&&<p className="text-xs">{text.choose}</p>}
    <SalesOrderWorkflowFeedback loading={saving} error={error}/>
    {attempted&&error&&<p role="alert" className="text-xs">{text.locked}</p>}
    {diagnostic&&<div className="space-y-1 text-xs text-danger"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={()=>{void navigator.clipboard.writeText(diagnostic).then(()=>setCopyFailed(false)).catch(()=>setCopyFailed(true))}}>{text.copy}</button>{copyFailed&&<p>{text.failed}</p>}</div>}
    <div className="flex gap-2"><button type="submit" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={saving||!selected}>{t('actions.save')}</button><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={saving} onClick={onCancel}>{t('actions.close')}</button></div>
  </form>
}
