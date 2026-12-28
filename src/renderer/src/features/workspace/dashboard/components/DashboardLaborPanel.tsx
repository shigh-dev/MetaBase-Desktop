import { analyticsPrintSource,openPrintPreview } from '../../../printing/printing.store'
import { useMemo,useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,ChevronRight,HandCoins,Printer,RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DashboardContextRequest,DashboardCurrencyAmount } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardLanguage } from '../lib/dashboard-formatters'
import { formatDashboardAmount,formatDashboardCount } from '../lib/dashboard-formatters'
import { useDashboardLabor } from '../hooks/useDashboardLabor'
import DashboardLaborInvoicesDialog,{analyticsButton} from './DashboardLaborInvoicesDialog'

export function AnalyticsMoney({amounts,language}:{amounts:readonly DashboardCurrencyAmount[];language:DashboardLanguage}){
  return amounts.length?<span className="flex flex-wrap gap-x-3 gap-y-1">{amounts.map(value=><bdi key={value.currencyCode} className="mb-pro-number">{formatDashboardAmount(value,language)}</bdi>)}</span>:<bdi>0</bdi>
}
export default function DashboardLaborPanel({request,identity,language,enabled}:{request:DashboardContextRequest|null;identity:string;language:DashboardLanguage;enabled:boolean}){
  const {t}=useTranslation('dashboard')
  const text=(key:string)=>t(`invoiceAnalytics.${key}`)
  const [open,setOpen]=useState(false)
  const read=useDashboardLabor(enabled&&request?{...request,kind:'ALL',page:1,pageSize:1,search:''}:null,identity)
  const data=read.data
  const total=useMemo(()=>{
    const amounts=new Map<string,DashboardCurrencyAmount>()
    for(const value of [...(data?.salesLabor??[]),...(data?.purchaseLabor??[])]){
      const old=amounts.get(value.currencyCode)
      if(old&&old.minorUnits!==value.minorUnits)return null
      amounts.set(value.currencyCode,{...value,amountMinor:(BigInt(value.amountMinor)+BigInt(old?.amountMinor??'0')).toString()})
    }
    return [...amounts.values()]
  },[data])
  if(!enabled||!request)return null
  return <section className="mb-panel rounded-app-md border border-line min-w-0 p-3 space-y-2.5" aria-label={text('labor')}>
    <header className="flex items-center justify-between gap-2"><div className="flex gap-2 items-center"><div className="size-9 grid place-items-center rounded-app-md bg-brand-soft text-brand"><HandCoins size={19}/></div><div><h2 className="font-semibold">{text('labor')}</h2><p className="text-xs text-content-secondary">{text('scope')}{data?` · ${formatDashboardCount(data.branchCount,language)}`:''}</p></div></div>
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className={analyticsButton} disabled={!data||read.loading||!!read.error} onClick={()=>{if(data)openPrintPreview(analyticsPrintSource('dashboard.labor',{...request,kind:'ALL',page:1,pageSize:20,search:''},data.period),{locale:language,direction:language==='en'?'ltr':'rtl',orientation:'landscape'})}}><Printer size={16}/>{language==='en'?'Print report':language==='ps'?'راپور چاپ':'چاپ گزارش'}</button><button type="button" className={analyticsButton} disabled={!data} onClick={()=>setOpen(true)}>{text('laborInvoices')}<ChevronRight size={15} className="rtl:rotate-180"/></button></div>
    </header>
    {read.loading&&<p role="status" className="text-sm text-content-secondary">{text('loading')}</p>}
    {read.error&&<p role="alert" className="text-sm flex gap-2 items-center">{text('error')}<button type="button" className={analyticsButton} onClick={read.refresh}><RefreshCw size={15}/>{text('retry')}</button></p>}
    {data&&<div className="grid gap-2 sm:grid-cols-3">
      <button type="button" className="min-w-0 rounded-app-md border border-line p-2.5 text-start hover:border-brand focus-visible:outline-2 focus-visible:outline-brand" onClick={()=>setOpen(true)}><span className="text-sm text-content-secondary">{text('totalLabor')}</span><span className="mt-1 block text-base font-semibold">{total===null?<span title={text('unverified')}>—</span>:<AnalyticsMoney amounts={total} language={language}/>}</span><span className="mt-1 block text-xs text-content-secondary">{formatDashboardCount(data.saleCount+data.purchaseCount,language)} {text('invoices')}</span></button>
      {([{label:'salesLabor',icon:ArrowDownLeft,amounts:data.salesLabor,count:data.saleCount},{label:'purchaseLabor',icon:ArrowUpRight,amounts:data.purchaseLabor,count:data.purchaseCount}]).map(item=><button type="button" key={item.label} className="min-w-0 rounded-app-md border border-line bg-surface-secondary/50 p-2.5 text-start hover:border-brand focus-visible:outline-2 focus-visible:outline-brand" onClick={()=>setOpen(true)}><span className="flex justify-between gap-2 text-sm text-content-secondary"><span>{text(item.label)}</span><item.icon size={18} className="text-brand"/></span><span className="mt-1 block text-base font-semibold"><AnalyticsMoney amounts={item.amounts} language={language}/></span><span className="mt-1 block text-xs text-content-secondary">{formatDashboardCount(item.count,language)} {text('invoices')}</span></button>)}
    </div>}
    {open&&data&&<DashboardLaborInvoicesDialog request={request} identity={identity} language={language} onClose={()=>setOpen(false)}/>}
  </section>
}
