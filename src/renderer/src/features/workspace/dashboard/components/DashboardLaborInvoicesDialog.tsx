import { formatDisplayScaled } from '../../../../lib/number-format'
import { analyticsPrintSource,openPrintPreview } from '../../../printing/printing.store'
import { useEffect,useRef,useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight,ChevronLeft,ChevronRight,Printer,RefreshCw,Search,X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardContextRequest } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { InvoiceAnalyticsKind,InvoiceAnalyticsResult } from '../../../../../../shared/contracts/invoice-analytics'
import type { DashboardLanguage } from '../lib/dashboard-formatters'
import { formatDashboardAmount,formatDashboardCount,formatDashboardDate } from '../lib/dashboard-formatters'
import { useDashboardLabor } from '../hooks/useDashboardLabor'

export const analyticsControl='min-h-9 rounded-app-md border border-line bg-field px-3 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand'
export const analyticsButton='inline-flex min-h-9 items-center justify-center gap-2 rounded-app-md border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-hover disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-brand'
export type AnalyticsText=(key:string)=>string
interface TableProps {
  data:InvoiceAnalyticsResult; language:DashboardLanguage; text:AnalyticsText; onPage:(page:number)=>void
}
export function AnalyticsInvoicesTable({data,language,text,onPage}:TableProps):React.JSX.Element{
  const columns=['invoice','date','branch','party','items','goods','labor','total','settled','returned','refunded','outstanding','credit']
  const pages=Math.max(1,Math.ceil(data.total/data.pageSize))
  return <div className="space-y-3 min-w-0">
    <div className="mb-pro-table-scroll" role="region" aria-label={text('laborInvoices')} tabIndex={0}>
      <table className="mb-pro-table w-full min-w-[1080px]" data-density="compact">
        <thead className="bg-surface-secondary text-xs text-content-secondary"><tr>{columns.map(col=><th key={col} scope="col" data-align={columns.indexOf(col)>=4?'end':undefined} className="font-medium whitespace-nowrap">{text(col)}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{data.rows.map(row=>{
          const money=(amount:string|null)=>amount===null?<span title={text('unverified')}>—</span>:<bdi className="mb-pro-number">{formatDashboardAmount({currencyCode:row.currencyCode,minorUnits:row.minorUnits,amountMinor:amount},language)}</bdi>
          const target=`/${row.kind==='SALE'?'sales':'purchasing'}/invoices?branch=${encodeURIComponent(row.branchId)}&invoice=${encodeURIComponent(row.id)}`
          return <tr key={row.kind+row.id} className="hover:bg-surface-hover">
            <td className="px-2 py-1.5"><Link className="inline-flex items-center gap-1 font-semibold text-brand hover:underline" to={target}><bdi>{row.invoiceCode}</bdi><ArrowRight size={13} className="rtl:rotate-180" aria-hidden/></Link><div className="text-xs text-content-secondary">{text(row.kind==='SALE'?'sale':'purchase')}</div></td>
            <td className="px-2 py-1.5 whitespace-nowrap">{formatDashboardDate(row.date,language,data.period.timeZone)}</td><td className="px-2 py-1.5">{row.branchName}</td><td className="max-w-52"><span className="mb-pro-text" title={row.partyName} tabIndex={row.partyName.length>24?0:undefined}>{row.partyName}</span></td><td data-numeric="true" className="mb-pro-number">{formatDashboardCount(row.itemCount,language)}{row.quantities.map((item,i)=><div key={i} className="text-xs text-content-secondary whitespace-nowrap"><bdi>{formatDisplayScaled(item.scaled,item.scale)}</bdi> {item.unit}</div>)}</td>
            <td data-numeric="true">{money(row.goodsMinor)}</td><td data-numeric="true" className="font-semibold">{money(row.laborMinor)}</td><td data-numeric="true" className="font-semibold">{money(row.totalMinor)}</td><td data-numeric="true">{money(row.paidMinor)}</td><td data-numeric="true">{money(row.returnedMinor)}</td><td data-numeric="true">{money(row.refundedMinor)}</td><td data-numeric="true">{money(row.outstandingMinor)}</td><td data-numeric="true">{money(row.creditMinor)}</td>
          </tr>
        })}{!data.rows.length&&<tr><td colSpan={columns.length} className="py-10 text-center text-content-secondary">{text('empty')}</td></tr>}</tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-content-secondary">
      <p>{text('itemsCount')}: <bdi>{formatDashboardCount(data.total,language)}</bdi> · <bdi>{data.page} / {pages}</bdi></p>
      <div className="flex gap-2"><button type="button" className={analyticsButton} disabled={data.page<=1} onClick={()=>onPage(data.page-1)} aria-label={text('previous')}><ChevronLeft size={16} className="rtl:rotate-180"/></button>
      <button type="button" className={analyticsButton} disabled={data.page>=pages} onClick={()=>onPage(data.page+1)} aria-label={text('next')}><ChevronRight size={16} className="rtl:rotate-180"/></button></div>
    </div>
    {data.rows.some(r=>r.outstandingMinor===null)&&<p role="status" className="text-xs text-content-secondary">{text('unverified')}</p>}
  </div>
}
export function AnalyticsSearch({kind,setKind,search,setSearch,text}:{kind:InvoiceAnalyticsKind;setKind:(v:InvoiceAnalyticsKind)=>void;search:string;setSearch:(v:string)=>void;text:AnalyticsText}){
  const [draft,setDraft]=useState(search)
  return <form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();setSearch(draft.trim())}}>
    <select className={analyticsControl} aria-label={text('type')} value={kind} onChange={e=>setKind(e.target.value as InvoiceAnalyticsKind)}><option value="ALL">{text('all')}</option><option value="SALE">{text('sale')}</option><option value="PURCHASE">{text('purchase')}</option></select>
    <input className={analyticsControl+' flex-1 min-w-36'} type="search" aria-label={text('search')} placeholder={text('search')} value={draft} maxLength={100} onChange={e=>setDraft(e.target.value)}/>
    <button type="submit" className={analyticsButton}><Search size={16}/>{text('searchAction')}</button>
  </form>
}
export default function DashboardLaborInvoicesDialog({request,identity,language,onClose}:{request:DashboardContextRequest;identity:string;language:DashboardLanguage;onClose:()=>void}){
  const {t}=useTranslation('dashboard')
  const text:AnalyticsText=key=>t(`invoiceAnalytics.${key}`)
  const ref=useRef<HTMLDialogElement>(null)
  const [kind,setKind]=useState<InvoiceAnalyticsKind>('ALL')
  const [search,setSearch]=useState('')
  const [page,setPage]=useState(1)
  const result=useDashboardLabor({...request,kind,search,page,pageSize:10},identity)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[])
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();onClose()}} className="m-auto w-[min(96vw,1400px)] max-h-[90vh] rounded-app-md border border-line bg-surface p-4 text-content shadow-xl backdrop:bg-black/40" dir={language==='en'?'ltr':'rtl'}>
    <header className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{text('laborInvoices')}</h2><div className="flex flex-wrap gap-2"><button type="button" className={analyticsButton} disabled={!result.data||result.loading||!!result.error} onClick={()=>{if(result.data)openPrintPreview(analyticsPrintSource('dashboard.labor',{...request,kind,search,page,pageSize:10},result.data.period),{locale:language,direction:language==='en'?'ltr':'rtl',orientation:'landscape'})}}><Printer size={16}/>{language==='en'?'Print page':language==='ps'?'دا مخ چاپ':'چاپ این صفحه'}</button><button type="button" className={analyticsButton} onClick={onClose} aria-label={text('close')}><X size={18}/></button></div></header>
    <div className="space-y-4">
      <AnalyticsSearch kind={kind} search={search} text={text} setKind={v=>{setKind(v);setPage(1)}} setSearch={v=>{setSearch(v);setPage(1)}}/>
      {result.loading&&<p role="status" className="py-6 text-sm">{text('loading')}</p>}
      {result.error&&<p role="alert" className="flex items-center gap-2 text-sm">{text('error')}<button type="button" className={analyticsButton} onClick={result.refresh}><RefreshCw size={15}/>{text('retry')}</button></p>}
      {result.data&&<AnalyticsInvoicesTable data={result.data} language={language} text={text} onPage={setPage}/>}
    </div>
  </dialog>
}
