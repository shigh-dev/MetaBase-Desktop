import { useEffect,useRef,useState } from 'react'
import { Wallet,ArrowDownLeft,ArrowUpRight,RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PaymentBranchScope } from '../../../../../shared/contracts/payments/payment-common'
import { CUSTOMER_DEBT_METHODS,isDebtCash,type DebtCash } from '../../../../../shared/contracts/payments/customer-debts'
import { movementKind,visibleInvoiceNumber } from '../../../../../shared/contracts/payments/payment-display'
import { financeMoney,financialButton } from './AllocationEditor'
export default function CashLedgerPanel({scope,revision,refresh}:{scope:PaymentBranchScope;revision:number;refresh:()=>void}):React.JSX.Element{
 const {t}=useTranslation('payments'),[data,setData]=useState<DebtCash|null>(null),[error,setError]=useState(false),[epoch,setEpoch]=useState(0)
 const generation=useRef(0)
 useEffect(()=>window.api.businessEvents.subscribe(({topics})=>{if(topics.some(x=>['*','auth','permissions','license','payments','accounting','sales','purchasing','sales-returns','purchase-returns','refunds'].includes(x))){generation.current++;setData(null);setEpoch(v=>v+1)}}),[])
 useEffect(()=>{
  let active=true;const requestGeneration=++generation.current;const current=()=>active&&requestGeneration===generation.current;setData(null);setError(false)
  void window.api.rpc.invoke<DebtCash>(CUSTOMER_DEBT_METHODS.CASH,scope).then(v=>{if(current()&&isDebtCash(v))setData(v);else if(current())setError(true)}).catch(()=>{if(current())setError(true)})
  return()=>{active=false}
 },[scope.legalEntityId,scope.branchId,revision,epoch])
 return <section className="rounded-app-lg border border-line bg-surface space-y-3 p-3">
  <header className="flex justify-between items-center"><h3 className="flex items-center gap-2 text-sm font-semibold"><Wallet size={17}/>{t('unified.cash')}</h3><button type="button" className={financialButton} aria-label={t('unified.refresh')} onClick={refresh}><RefreshCw size={15}/></button></header>
  {error&&<p role="alert" className="text-xs text-danger">{t('unified.blocked')}</p>}
  {!data&&!error&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
  {data&&data.balance.status!=='READY'&&<p className="text-xs text-content-secondary">{t('unified.cashUnverified')}</p>}
  {data?.balance.status==='READY'&&<>
   <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">{data.balance.value.map(row=><article key={row.currencyCode} className="rounded-app-md border border-line p-3"><span className="text-xs text-content-secondary">{row.currencyCode}</span><bdi className="block text-lg font-semibold">{financeMoney(row.amountMinor,row.minorUnits,row.currencyCode)}</bdi></article>)}</div>
   <div className="mb-pro-table-scroll max-h-96"><table className="mb-pro-table w-full text-xs"><thead className="bg-surface-secondary sticky top-0"><tr>{['date','purpose','document','received','paid'].map(k=><th key={k} className="p-2 text-start">{t('unified.'+k)}</th>)}</tr></thead><tbody className="divide-y divide-line">{data.movements.map(row=><tr key={row.id}><td className="p-2">{row.date.slice(0,10)}</td><td className="p-2">{t('unified.movements.'+(row.movementKind??movementKind(row.source,null,false)))}</td><td className="p-2"><bdi className="break-words">{visibleInvoiceNumber(row.invoiceCode)??'—'}</bdi></td><td className="p-2 whitespace-nowrap"><span className="flex items-center gap-1"><ArrowDownLeft size={14}/><bdi>{financeMoney(row.inMinor,row.minorUnits,row.currencyCode)}</bdi></span></td><td className="p-2 whitespace-nowrap"><span className="flex items-center gap-1"><ArrowUpRight size={14}/><bdi>{financeMoney(row.outMinor,row.minorUnits,row.currencyCode)}</bdi></span></td></tr>)}</tbody></table></div>
   {!data.movements.length&&<p className="text-xs text-content-secondary">{t('empty')}</p>}
   {data.more&&<p className="text-xs text-content-secondary">{t('debtsCashLimit')}</p>}
  </>}
 </section>
}
