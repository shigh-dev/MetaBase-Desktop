import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesDeliveryCreateForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateSalesDeliveryDraftRequest, SALES_DELIVERY_METHODS } from '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { SalesDeliveryRecord, SalesDeliverySourceOption, CreateSalesDeliveryDraftRequest } from '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { salesDocumentApi, useSalesDeliverySources } from '../hooks/useSalesDocumentResources'
import { salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

const labels = {
  fa: {source:'سفارش تأییدشده', search:'جستجوی شماره سفارش یا نام مشتری', empty:'سفارش قابل انتخاب یافت نشد.', auto:'شماره تحویل خودکار است.', pending:'این سند پیش‌نویس تحویل گدام انتخاب‌شده است.', warehouse:'گدام', copy:'کپی خطا', failed:'کپی نشد؛ کد را دستی کپی کنید.', retry:'تازه‌سازی', locked:'درخواست ارسال شده است. برای جلوگیری از تکرار سند، همان درخواست را دوباره ارسال کنید یا ابتدا فهرست اسناد را بررسی کنید.'},
  ps: {source:'تایید شوی فرمایش', search:'د فرمایش شمېره یا د پېرودونکي نوم ولټوئ', empty:'د ټاکلو وړ فرمایش نشته.', auto:'د تحویل شمېره اتومات ده.', pending:'دا د ټاکلي ګدام د تحویل مسوده ده.', warehouse:'ګدام', copy:'تېروتنه کاپي کړئ', failed:'کاپي ونه شوه؛ کوډ په لاس کاپي کړئ.', retry:'تازه کول', locked:'غوښتنه لېږل شوې ده. هماغه غوښتنه بیا واستوئ یا لومړی د اسنادو لېست وګورئ.'},
  en: {source:'Confirmed order', search:'Search order number or customer', empty:'No available order found.', auto:'Delivery number is automatic.', pending:'Delivery draft for the selected warehouse.', warehouse:'Warehouse', copy:'Copy error', failed:'Copy failed; copy the code manually.', retry:'Refresh', locked:'The request has been sent. Retry the same request or review the delivery list first to avoid duplicates.'}
} as const

export interface SalesDeliveryCreateFormProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly onCreated: (record: SalesDeliveryRecord) => void
  readonly onCancel: () => void
}

export default function SalesDeliveryCreateForm({identityKey, scope, onCreated, onCancel}: SalesDeliveryCreateFormProps): React.JSX.Element {
  const {t,i18n} = useTranslation('sales')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const [selected,setSelected] = useState<SalesDeliverySourceOption|null>(null)
  const [warehouseId,setWarehouseId]=useState('')
  const groups=selected?[...new Map(selected.lines.map(line=>[line.warehouseId??selected.warehouseId,line.warehouseName??selected.warehouseName])).entries()]:[]
  const selectedLines=selected?.lines.filter(line=>(line.warehouseId??selected.warehouseId)===warehouseId)??[]
  const [search,setSearch] = useState('')
  const [query,setQuery] = useState({search:'',page:1})
  const [method,setMethod] = useState<CreateSalesDeliveryDraftRequest['deliveryMethod']>('CUSTOMER_PICKUP')
  const [requestKey,setRequestKey] = useState(() => crypto.randomUUID())
  const [saving,setSaving] = useState(false)
  const [attempted,setAttempted] = useState(false)
  const [error,setError] = useState<string|null>(null)
  const [copyFailed,setCopyFailed] = useState(false)
  const busy=useRef(false)
  const key=`${identityKey}:${scope.legalEntityId}:${scope.branchId}`
  const active=useRef(key)
  useEffect(()=>{active.current=key;return ()=>{active.current=''}},[key])
  useEffect(()=>{const timer=window.setTimeout(()=>setQuery(old=>old.search===search.trim()?old:{search:search.trim(),page:1}),250);return ()=>window.clearTimeout(timer)},[search])
  const sources=useSalesDeliverySources(identityKey,attempted?null:{...scope,...query,pageSize:25})
  const pages=Math.max(1,Math.ceil(sources.total/25))
  const choose=(row:SalesDeliverySourceOption):void=>{
    if(busy.current||attempted||row.legalEntityId!==scope.legalEntityId||row.branchId!==scope.branchId||
      sources.loading||!!sources.error||query.search!==search.trim())return
    setSelected(row);setWarehouseId(row.lines[0]?.warehouseId??row.warehouseId);setRequestKey(crypto.randomUUID());setError(null);setCopyFailed(false)
  }
  const submit=async(event:FormEvent<HTMLFormElement>):Promise<void>=>{
    event.preventDefault()
    if(busy.current||!selected||selected.legalEntityId!==scope.legalEntityId||selected.branchId!==scope.branchId)return
    const input:CreateSalesDeliveryDraftRequest={...scope,orderId:selected.id,orderVersion:selected.version,
      warehouseId,deliveryMethod:method,idempotencyKey:requestKey,
      lines:selectedLines.map(line=>({salesOrderLineId:line.id,requestedQuantityScaled:line.quantityScaled}))}
    if(!isCreateSalesDeliveryDraftRequest(input)){setError('errors.invalidForm');return}
    busy.current=true;setSaving(true);setAttempted(true);setError(null)
    try {
      const record=await salesDocumentApi.deliveries.create(input)
      if(active.current!==key)return
      if(!record||record.legalEntityId!==scope.legalEntityId||record.branchId!==scope.branchId||record.salesOrderId!==input.orderId||
        record.warehouseId!==input.warehouseId||typeof record.deliveryCode!=='string'||!record.deliveryCode||record.status!=='DRAFT'||
        !Array.isArray(record.lines)||record.lines.length!==input.lines.length||input.lines.some(line=>!record.lines.some(saved=>saved.salesOrderLineId===line.salesOrderLineId&&saved.requestedQuantityScaled===line.requestedQuantityScaled)))throw new Error('INVALID_RESPONSE')
      onCreated(record)
    }catch(problem:unknown){if(active.current===key)setError(salesErrorKey(problem))}
    finally{busy.current=false;if(active.current===key)setSaving(false)}
  }
  const diagnostic=error?`${SALES_DELIVERY_METHODS.CREATE_DRAFT} · ${error}`:sources.error?`${SALES_DELIVERY_METHODS.SOURCES} · ${sources.error}`:null
  return <form onSubmit={event=>void submit(event)} className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <h3 className="font-semibold">{t('actions.createDelivery')}</h3>
    <p className="text-xs text-content-secondary">{text.auto} {text.pending}</p>
    {!attempted&&<>
      <label className="block text-sm">{text.source}<input type="search" maxLength={120} className={`${salesUiControl} rounded-app-md!`} value={search} disabled={saving} placeholder={text.search} onChange={event=>{setSearch(event.target.value);setSelected(null);setError(null)}}/></label>
      <SalesOrderWorkflowFeedback loading={sources.loading} error={sources.error}/>
      <div className="max-h-60 overflow-y-auto divide-y divide-line">{sources.items.map(row=><button type="button" key={row.id} aria-pressed={selected?.id===row.id} disabled={saving||sources.loading||!!sources.error||query.search!==search.trim()} className="block w-full rounded-app-sm p-2 text-start text-sm hover:bg-surface-secondary" onClick={()=>choose(row)}><strong><bdi>{row.orderCode}</bdi></strong> · {row.customerName}<span className="block text-xs text-content-secondary">{[...new Set(row.lines.map(line=>line.warehouseName??row.warehouseName))].join(' · ')} · {row.lines.length}</span></button>)}</div>
      {!sources.loading&&!sources.error&&!sources.items.length&&<p className="text-sm">{text.empty}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={query.page<=1||sources.loading} onClick={()=>setQuery(q=>({...q,page:q.page-1}))}>{t('actions.previous')}</button><span>{query.page} / {pages}</span><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={query.page>=pages||sources.loading} onClick={()=>setQuery(q=>({...q,page:q.page+1}))}>{t('actions.next')}</button><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={sources.loading} onClick={sources.refresh}>{text.retry}</button></div>
    </>}
    {selected&&<section className="rounded-app-sm border border-line p-3 space-y-2"><p className="font-semibold"><bdi>{selected.orderCode}</bdi> · {selected.customerName}</p><label className="block text-sm">{text.warehouse}<select className={salesUiControl} value={warehouseId} disabled={saving||attempted} onChange={e=>{setWarehouseId(e.target.value);setRequestKey(crypto.randomUUID());setError(null)}}>{groups.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><div className="max-h-60 overflow-y-auto divide-y divide-line">{selectedLines.map(line=><div key={line.id} className="flex justify-between gap-3 py-2 text-sm"><span>{line.productName}</span><span><bdi>{formatDisplayScaled(line.quantityScaled,line.quantityScale)}</bdi> {line.unitName}</span></div>)}</div></section>}
    <label className="block text-sm">{t('fields.deliveryMethod')}<select className={`${salesUiControl} rounded-app-md!`} value={method} disabled={saving||attempted} onChange={event=>{setMethod(event.target.value as typeof method);setRequestKey(crypto.randomUUID());setError(null)}}>{(['CUSTOMER_PICKUP','OWN_DELIVERY','THIRD_PARTY_CARRIER','COURIER'] as const).map(value=><option key={value} value={value}>{t(`deliveryMethods.${value}`,{defaultValue:value})}</option>)}</select></label>
    <SalesOrderWorkflowFeedback loading={saving} error={error}/>
    {attempted&&error&&<p role="alert" className="text-xs">{text.locked}</p>}
    {diagnostic&&<div className="space-y-1 text-xs text-danger"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={()=>{void navigator.clipboard.writeText(diagnostic).then(()=>setCopyFailed(false)).catch(()=>setCopyFailed(true))}}>{text.copy}</button>{copyFailed&&<p>{text.failed}</p>}</div>}
    <div className="flex gap-2"><button type="submit" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={saving||!selected||!selectedLines.length}>{t('actions.save')}</button><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={saving} onClick={onCancel}>{t('actions.close')}</button></div>
  </form>
}
