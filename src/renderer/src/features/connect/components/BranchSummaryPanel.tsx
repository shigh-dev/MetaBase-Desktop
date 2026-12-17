// src/renderer/src/features/connect/components/BranchSummaryPanel.tsx
import { useEffect,useState } from 'react'
import { Package,Receipt,Truck,Boxes,Wallet,BookOpenText } from 'lucide-react'
import { isBranchSummary,type BranchSummary } from '../../../../../shared/contracts/connect/connect.business'
import { BRANCH_WORKSPACE_METHODS as M } from '../../../../../shared/contracts/connect/connect.workspace'
import DashboardInfoCard from '../../workspace/dashboard/DashboardInfoCard'
import {formatDashboardCount} from '../../workspace/dashboard/lib/dashboard-formatters'
import {useConnectText,connectErrorText} from '../hooks/useConnectText'
import {actionClass} from '../connect.ui'
const metrics=[['Product','summaryProducts',Package],['SalesInvoice','summarySales',Receipt],['PurchaseInvoice','summaryPurchases',Truck],['StockBalance','summaryStock',Boxes],['Payment','summaryPayments',Wallet],['JournalEntry','summaryJournals',BookOpenText]] as const
export default function BranchSummaryPanel({revision,expiresAt}:{revision:string;expiresAt:number}):React.JSX.Element{
 const {t,locale}=useConnectText(),[data,setData]=useState<BranchSummary|null>(null),[error,setError]=useState<string|null>(null),[retry,setRetry]=useState(0)
 useEffect(()=>{let active=true;setData(null);setError(null)
  void window.api.rpc.invoke<unknown>(M.SUMMARY,revision).then(v=>{if(!active)return;if(Date.now()>=expiresAt||!isBranchSummary(v,revision))throw new Error('CONNECT_CACHE_INVALID');setData(v)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'UNAVAILABLE')})
  return()=>{active=false}
 },[revision,expiresAt,retry])
 const current=data?.revision===revision&&Date.now()<expiresAt?data:null
 return <section className="space-y-3"><h2 className="font-semibold">{t.summaryTitle}</h2><p className="text-xs text-content-secondary">{t.summaryHint}</p>
 {error?<div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">{connectErrorText(t,error)}<button type="button" className={actionClass} onClick={()=>setRetry(v=>v+1)}>{t.refresh}</button></div>:!current?<p role="status" className="text-sm text-content-secondary">{t.summaryLoading}</p>:<div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(([dataset,label,Icon])=><DashboardInfoCard compact key={dataset} icon={Icon} title={t[label]} value={<bdi>{current.counts[dataset]===null?'—':formatDashboardCount(current.counts[dataset]!,locale)}</bdi>} description={t.summaryCount}/>)}</div>}
 </section>
}
