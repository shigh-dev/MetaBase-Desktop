import { useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,BookOpen,ChevronLeft,ChevronRight,History,Plus,Printer,RefreshCw,Search,Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PartySettlementAccount,PartySettlementAccountQuery,PartySettlementReceipt } from '../../../../../shared/contracts/payments/party-settlements'
import { usePartyStatement } from '../../parties/hooks/usePartyFinancialAccount'
import { useSettlementAccounts } from '../hooks/usePartySettlements'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
import SettlementDialog from './SettlementDialog'
import PaymentHistoryTable,{printPartyPayment} from './PaymentHistoryTable'
import { financeMoney,financialButton,financialInput } from './AllocationEditor'

export default function PartyAccountsPanel({scope,revision,refresh,permitted,partyId,invoiceId,side,onPending}:{partyId?:string;invoiceId?:string;side?:'RECEIVABLE'|'PAYABLE';onPending:(v:boolean)=>void}&PaymentsPanelProps):React.JSX.Element{
 const {t,i18n}=useTranslation('payments')
 const [search,setSearch]=useState(''),[role,setRole]=useState<PartySettlementAccountQuery['role']>('ALL'),[type,setType]=useState<PartySettlementAccountQuery['accountType']>(side??'ALL'),[page,setPage]=useState(1),[id,setId]=useState<string|null>(null)
 const [tab,setTab]=useState<'history'|'statement'>('history')
 const [newPayment,setNewPayment]=useState(!!invoiceId),[pending,setPending]=useState(false),[receipt,setReceipt]=useState<PartySettlementReceipt|null>(null)
 const read=useSettlementAccounts({...scope,search:search.trim(),role,accountType:type,page,pageSize:25,...(partyId?{partyId}:{}),...(invoiceId&&side?{invoiceId}: {})},revision)
 const account=read.data?.items.find(a=>a.id===id)??(!id&&(partyId||invoiceId)&&read.data?.items.length===1?read.data.items[0]:null)
 // Keep the selected account mounted when an invalidation arrives during an uncertain write.
 const [held,setHeld]=useState<PartySettlementAccount|null>(null)
 const selected=account??(pending?held:null)
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 const manage= ['payments.allocations.manage','payments.lifecycle.manage','payments.methods.manage','accounting.posting.manage','accounting.journals.manage','accounting.accounts.manage','accounting.periods.manage'].every(permitted)
 const canManage=(direction:string)=>manage&&permitted(direction==='RECEIPT'?'payments.receipts.manage':'payments.disbursements.manage')
 const canReverse=canManage('RECEIPT')&&canManage('DISBURSEMENT')&&permitted('payments.refunds.manage')
 function clear(){setId(null);setHeld(null);setReceipt(null);setNewPayment(!!invoiceId);setPage(1)}
 function lock(v:boolean){if(v&&selected)setHeld(selected);setPending(v);onPending(v)}
 function posted(r:PartySettlementReceipt){setReceipt(r);setNewPayment(false);refresh()}
 return <section className="grid gap-3 xl:grid-cols-[minmax(300px,0.9fr)_minmax(460px,1.5fr)]">
  <div className="space-y-2 rounded-app-lg border border-line bg-surface p-3">
   <header className="flex justify-between items-center"><h2 className="flex items-center gap-2 font-semibold text-sm"><Users size={18}/>{t('unified.accounts')}</h2><button type="button" className={financialButton} disabled={pending} title={t('unified.refresh')} aria-label={t('unified.refresh')} onClick={refresh}><RefreshCw size={15}/></button></header>
   <label className="flex items-center gap-2"><Search size={18} className="shrink-0 text-content-secondary"/><input className={financialInput} aria-label={t('unified.search')} placeholder={t('unified.search')} value={search} maxLength={120} disabled={pending} onChange={e=>{setSearch(e.target.value);clear()}}/></label>
   <div className="grid grid-cols-2 gap-2">
    <select aria-label={t('unified.role')} className={financialInput} disabled={pending} value={role} onChange={e=>{setRole(e.target.value as typeof role);clear()}}>{['ALL','CUSTOMER','SUPPLIER'].map(v=><option key={v} value={v}>{t('unified.roles.'+v)}</option>)}</select>
    <select aria-label={t('unified.accountType')} className={financialInput} disabled={pending||!!invoiceId} value={type} onChange={e=>{setType(e.target.value as typeof type);clear()}}>{['ALL','RECEIVABLE','PAYABLE'].map(v=><option key={v} value={v}>{t('unified.accountTypes.'+v)}</option>)}</select>
   </div>
   {read.loading&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
   {read.error&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+read.error)}</p>}
   <div className="space-y-1 max-h-[65vh] overflow-y-auto">
    {read.data?.items.map(a=>{const Icon=a.accountType==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight;return <button type="button" key={a.id} disabled={pending} aria-pressed={selected?.id===a.id} className={'flex w-full gap-2 items-center justify-between rounded-app-md border p-2 text-start '+(selected?.id===a.id?'border-brand bg-brand/5':'border-line hover:bg-surface-secondary')} onClick={()=>{setId(a.id);setHeld(a);setReceipt(null);setNewPayment(!!invoiceId)}}>
     <span className="min-w-0"><span className="flex gap-1 items-center text-sm font-semibold"><Icon size={15} className="shrink-0"/><span className="truncate">{a.partyName}</span></span><span className="block text-xs text-content-secondary">{t('unified.accountTypes.'+a.accountType)} · <bdi>{a.accountCode}</bdi></span></span>
     <bdi className="text-xs font-semibold whitespace-nowrap">{financeMoney(a.balanceMinor,a.minorUnits,a.currencyCode)}</bdi></button>})}
   </div>
   {read.data&&!read.data.items.length&&<p className="text-xs text-content-secondary">{t('empty')}</p>}
   {read.data&&read.data.total>25&&<div className="flex justify-between items-center text-xs"><span>{page} / {Math.ceil(read.data.total/25)}</span><div className="flex gap-1"><button type="button" className={financialButton} disabled={pending||page<=1} aria-label={t('unified.previous')} onClick={()=>{clear();setPage(page-1)}}><Prev size={16}/></button><button type="button" className={financialButton} disabled={pending||page*25>=read.data!.total} aria-label={t('unified.next')} onClick={()=>{clear();setPage(page+1)}}><Next size={16}/></button></div></div>}
  </div>
  <div className="space-y-3 min-w-0">{selected?<div key={selected.id} className="space-y-3">
   <header className="rounded-app-lg border border-line bg-surface p-3">
    <div className="flex justify-between items-start gap-2 flex-wrap"><h2 className="font-semibold">{selected.partyName} <bdi className="text-xs font-normal text-content-secondary">{selected.partyCode}</bdi></h2>{!newPayment&&(canManage('RECEIPT')||canManage('DISBURSEMENT'))&&<button type="button" className={financialButton+' bg-brand text-on-brand'} disabled={pending||selected.status!=='ACTIVE'} onClick={()=>setNewPayment(true)}><Plus size={16}/>{t('unified.newPayment')}</button>}</div>
    <div className="grid grid-cols-2 gap-2 mt-3"><div className="rounded-app-md bg-surface-secondary p-2"><span className="text-xs text-content-secondary flex items-center gap-1"><BookOpen size={14}/>{t('unified.opening')}</span><bdi className="block font-semibold">{financeMoney(selected.openingMinor,selected.minorUnits,selected.currencyCode)}</bdi></div><div className="rounded-app-md bg-surface-secondary p-2"><span className="text-xs text-content-secondary">{t('unified.balance')}</span><bdi className="block font-semibold">{financeMoney(selected.balanceMinor,selected.minorUnits,selected.currencyCode)}</bdi></div></div>
   </header>
   {receipt&&<div role="status" className="flex flex-wrap justify-between items-center gap-2 rounded-app-md border border-brand p-3 text-sm"><span>{t('unified.saved')} · <bdi>{receipt.code}</bdi></span><div className="flex flex-wrap gap-1">{(['80mm','58mm','A4','A5'] as const).map(p=><button key={p} type="button" className={financialButton} onClick={()=>printPartyPayment(scope,receipt,i18n.language,p)}><Printer size={15}/>{p}</button>)}</div></div>}
   {newPayment&&<SettlementDialog scope={scope} account={selected} revision={revision} canManage={canManage} onClose={()=>setNewPayment(false)} onPosted={posted} initialInvoiceId={invoiceId} onPending={lock}/>}
   <div className="rounded-app-lg border border-line bg-surface p-3 space-y-3"><nav className="flex gap-1" aria-label={t('unified.history')}><button type="button" className={financialButton+(tab==='history'?' border-brand text-brand':'')} disabled={pending} onClick={()=>setTab('history')}><History size={15}/>{t('unified.history')}</button><button type="button" className={financialButton+(tab==='statement'?' border-brand text-brand':'')} disabled={pending} onClick={()=>setTab('statement')}><BookOpen size={15}/>{t('unified.statement')}</button></nav>
   {tab==='history'?<PaymentHistoryTable scope={scope} account={selected} revision={revision} canReverse={canReverse&&!newPayment} onPosted={posted} onPending={lock}/>:<AccountStatement key={selected.id} account={selected} scope={scope} revision={revision}/>}</div>
  </div>:<div className="rounded-app-lg border border-line bg-surface p-7 text-center text-content-secondary text-sm"><History className="mx-auto mb-2" size={22}/>{t('unified.choose')}</div>}</div>
 </section>
}

function AccountStatement({account,scope,revision}:{account:PartySettlementAccount;scope:PaymentsPanelProps['scope'];revision:number}){
 const {t,i18n}=useTranslation('payments'),[page,setPage]=useState(1)
 const read=usePartyStatement({...scope,partyId:account.partyId,accountId:account.id,page,pageSize:20},JSON.stringify([scope,account.id,revision]))
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 return <div className="space-y-2" aria-busy={read.loading}>
  {read.loading&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
  {read.error&&<p role="alert" className="text-xs text-danger">{t('unified.blocked')}</p>}
  {read.data&&<><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-surface-secondary"><tr>{['date','document','debit','credit','balance'].map(k=><th key={k} className="p-2 text-start whitespace-nowrap">{t('unified.'+k)}</th>)}</tr></thead><tbody className="divide-y divide-line">{read.data.items.map(r=><tr key={r.id}><td className="p-2 whitespace-nowrap">{r.accountingDate.slice(0,10)}</td><td className="p-2"><bdi className="break-all">{r.documentNumber??r.journalId}</bdi></td>{[r.debitMinor,r.creditMinor,r.balanceAfterMinor].map((v,i)=><td key={i} className="p-2 whitespace-nowrap"><bdi>{financeMoney(v,account.minorUnits,account.currencyCode)}</bdi></td>)}</tr>)}</tbody></table></div>{!read.data.items.length&&<p className="text-xs">{t('empty')}</p>}
   {read.data.total>20&&<div className="flex items-center justify-between text-xs"><span>{page} / {Math.ceil(read.data.total/20)}</span><div className="flex gap-1"><button type="button" className={financialButton} aria-label={t('unified.previous')} disabled={page<=1} onClick={()=>setPage(v=>v-1)}><Prev size={16}/></button><button type="button" className={financialButton} aria-label={t('unified.next')} disabled={page*20>=read.data!.total} onClick={()=>setPage(v=>v+1)}><Next size={16}/></button></div></div>}</>}
 </div>
}
