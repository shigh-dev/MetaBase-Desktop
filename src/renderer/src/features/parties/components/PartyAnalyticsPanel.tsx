import { analyticsPrintSource,openPrintPreview } from '../../printing/printing.store'
import { useState } from 'react'
import { BarChart3,Printer,RefreshCw } from 'lucide-react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { DashboardPeriodSelection } from '../../../../../shared/contracts/dashboard/dashboard'
import { isDashboardPeriodSelection } from '../../../../../shared/contracts/dashboard/dashboard'
import type { InvoiceAnalyticsKind } from '../../../../../shared/contracts/invoice-analytics'
import { usePartyAnalytics } from '../hooks/usePartyAnalytics'
import { AnalyticsMoney } from '../../workspace/dashboard/components/DashboardLaborPanel'
import { AnalyticsInvoicesTable,AnalyticsSearch,analyticsButton,analyticsControl } from '../../workspace/dashboard/components/DashboardLaborInvoicesDialog'

interface Props {
  partyId:string; identityKey:string; scope:{legalEntityId:string;branchId:string}; branchName:string
}
export default function PartyAnalyticsPanel({partyId,identityKey,scope,branchName}:Props){
  const {t,i18n}=useTranslation('parties')
  const language=i18n.language.startsWith('en')?'en':i18n.language.startsWith('ps')?'ps':'fa'
  const text=(key:string)=>t(`invoiceAnalytics.${key}`)
  const [period,setPeriod]=useState<DashboardPeriodSelection>({kind:'THIS_YEAR'})
  const [draft,setDraft]=useState({fromDate:'',toDate:''})
  const [kind,setKind]=useState<InvoiceAnalyticsKind>('ALL')
  const [search,setSearch]=useState('')
  const [page,setPage]=useState(1)
  const query={...scope,partyId,period,kind,search,page,pageSize:10}
  const read=usePartyAnalytics(query,identityKey)
  const data=read.data
  const changePeriod=(v:DashboardPeriodSelection)=>{setPeriod(v);setPage(1)}
  const custom={kind:'CUSTOM' as const,...draft}
  return <section className="min-w-0 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 text-base font-semibold"><BarChart3 size={19} className="text-brand"/>{text('partyAnalytics')}</h3><p className="mt-1 text-xs text-content-secondary">{branchName}</p></div><div className="flex flex-wrap gap-2"><button type="button" className={analyticsButton} disabled={!data||read.loading||!!read.error} onClick={()=>{if(data)openPrintPreview(analyticsPrintSource('parties.analytics',query,data.period),{locale:language,direction:language==='en'?'ltr':'rtl',orientation:'landscape'})}}><Printer size={16}/>{language==='en'?'Print page':language==='ps'?'دا مخ چاپ':'چاپ این صفحه'}</button><Link to={'/payments?partyId='+encodeURIComponent(partyId)} className={analyticsButton}>{text('statement')}</Link></div></header>
    <div className="flex flex-wrap items-center gap-2">
      {(['TODAY','THIS_WEEK','THIS_MONTH','THIS_YEAR'] as const).map(value=><button key={value} type="button" aria-pressed={period.kind===value} className={analyticsButton+(period.kind===value?' bg-brand-soft! text-brand border-brand!':'')} onClick={()=>changePeriod({kind:value})}>{text(value)}</button>)}
      <form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();if(isDashboardPeriodSelection(custom))changePeriod(custom)}}>
        <label className="text-xs text-content-secondary">{text('from')} <input type="date" className={analyticsControl} value={draft.fromDate} onChange={e=>setDraft(v=>({...v,fromDate:e.target.value}))}/></label>
        <label className="text-xs text-content-secondary">{text('to')} <input type="date" className={analyticsControl} min={draft.fromDate||undefined} value={draft.toDate} onChange={e=>setDraft(v=>({...v,toDate:e.target.value}))}/></label>
        <button type="submit" disabled={!isDashboardPeriodSelection(custom)} className={analyticsButton}>{text('apply')}</button>
      </form>
    </div>
    {read.loading&&<p role="status" className="py-4 text-sm">{text('loading')}</p>}
    {read.error&&<p role="alert" className="flex gap-2 items-center text-sm">{text('error')}<button type="button" className={analyticsButton} onClick={read.refresh}><RefreshCw size={15}/>{text('retry')}</button></p>}
    {data&&<>
      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">{([{key:'receivables',values:data.receivables},{key:'payables',values:data.payables},{key:'salesTotal',values:data.sales,count:data.saleCount},{key:'purchasesTotal',values:data.purchases,count:data.purchaseCount},{key:'received',values:data.received},{key:'paid',values:data.paid},{key:'salesReturns',values:data.salesReturns},{key:'purchaseReturns',values:data.purchaseReturns},{key:'salesLabor',values:data.salesLabor},{key:'purchaseLabor',values:data.purchaseLabor}]).map(item=><div key={item.key} className="rounded-app-md border border-line bg-surface p-3 min-w-0"><h4 className="text-xs text-content-secondary">{text(item.key)}</h4><p className="mt-2 text-base font-semibold"><AnalyticsMoney amounts={item.values} language={language}/></p>{'count' in item&&<p className="mt-1 text-xs text-content-secondary">{item.count} {text('invoices')}</p>}</div>)}</div>
      <p className="text-xs text-content-secondary">{text('currentBalanceNote')}</p>
    </>}
    <div className="min-w-0 mb-pro-surface space-y-2.5"><h4 className="font-semibold">{text('history')}</h4><AnalyticsSearch search={search} kind={kind} text={text} setKind={v=>{setKind(v);setPage(1)}} setSearch={v=>{setSearch(v);setPage(1)}}/>{data&&<AnalyticsInvoicesTable data={data} language={language} text={text} onPage={setPage}/>}</div>
  </section>
}
