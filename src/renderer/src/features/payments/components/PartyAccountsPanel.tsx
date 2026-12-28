import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
import { useEffect,useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,BookOpen,CheckCircle2,ChevronLeft,ChevronRight,Coins,History,Plus,Printer,RefreshCw,Search,Users,Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PARTY_SETTLEMENT_BALANCE_FILTERS,type PartySettlementBalanceFilter,type PartySettlementAccount,type PartySettlementAccountQuery,type PartySettlementReceipt } from '../../../../../shared/contracts/payments/party-settlements'
import AccountStatement from './AccountStatement'
import { visibleInvoiceNumber } from '../../../../../shared/contracts/payments/payment-display'
import { useSettlementAccounts } from '../hooks/usePartySettlements'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
import SettlementDialog from './SettlementDialog'
import PaymentHistoryTable,{printPartyPayment} from './PaymentHistoryTable'
import { financeMoney,financialButton,financialInput } from './AllocationEditor'

export default function PartyAccountsPanel({scope,revision,refresh,permitted,partyId,invoiceId,side,onPending}:{partyId?:string;invoiceId?:string;side?:'RECEIVABLE'|'PAYABLE';onPending:(v:boolean)=>void}&PaymentsPanelProps):React.JSX.Element{
 const {t,i18n}=useTranslation('payments')
 const [search,setSearch]=useState(''),[role,setRole]=useState<PartySettlementAccountQuery['role']>('ALL'),[type,setType]=useState<PartySettlementAccountQuery['accountType']>(side??'ALL'),[page,setPage]=useState(1),[id,setId]=useState<string|null>(null)
 const [balanceFilter,setBalanceFilter]=useState<PartySettlementBalanceFilter>(partyId||invoiceId?'ALL':'OUTSTANDING')
 const [tab,setTab]=useState<'history'|'statement'>('statement')
 const [newPayment,setNewPayment]=useState(!!invoiceId),[pending,setPending]=useState(false),[receipt,setReceipt]=useState<PartySettlementReceipt|null>(null)
 const [searchTerm,setSearchTerm]=useState('')
 useEffect(()=>{const timer=window.setTimeout(()=>setSearchTerm(search.trim()),250);return()=>window.clearTimeout(timer)},[search])
 const read=useSettlementAccounts({...scope,search:searchTerm,role,accountType:type,balanceFilter,page,pageSize:25,...(partyId?{partyId}:{}),...(invoiceId&&side?{invoiceId}: {})},revision)
 const details=useSettlementAccounts(id?{...scope,accountId:id,search:'',role:'ALL',accountType:side??'ALL',balanceFilter:'ALL',page:1,pageSize:1,...(partyId?{partyId}:{}),...(invoiceId&&side?{invoiceId}:{})}:null,revision)
 const account=read.data?.items.find(a=>a.id===id)??details.data?.items.find(a=>a.id===id)??(!id&&search.trim()===searchTerm&&!read.loading&&!read.error&&(partyId||invoiceId)&&read.data?.items.length===1?read.data.items[0]:null)
 // Keep the selected account mounted when an invalidation arrives during an uncertain write.
 const [held,setHeld]=useState<PartySettlementAccount|null>(null)
 const selected=account??(pending?held:null)
 useEffect(()=>{if(!pending&&read.data&&page>Math.max(1,Math.ceil(read.data.total/25)))setPage(Math.max(1,Math.ceil(read.data.total/25)))},[read.data,page,pending])
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 const manage= ['payments.allocations.manage','payments.lifecycle.manage','payments.methods.manage','accounting.posting.manage','accounting.journals.manage','accounting.accounts.manage','accounting.periods.manage'].every(permitted)
 const canManage=(direction:string)=>manage&&permitted(direction==='RECEIPT'?'payments.receipts.manage':'payments.disbursements.manage')
 const filterIcons={OUTSTANDING:Wallet,CREDIT:Coins,HISTORY:CheckCircle2,ALL:Users} as const
 const canReverse=canManage('RECEIPT')&&canManage('DISBURSEMENT')&&permitted('payments.refunds.manage')
 function clear(){setId(null);setHeld(null);setReceipt(null);setNewPayment(!!invoiceId);setPage(1)}
 function lock(v:boolean){if(v&&selected)setHeld(selected);setPending(v);onPending(v)}
 function posted(r:PartySettlementReceipt){
  setReceipt(r);setNewPayment(false);setId(r.partyAccountId);setTab('statement')
  if(r.afterMinor!==null&&!invoiceId&&balanceFilter!=='ALL'){const amount=BigInt(r.afterMinor);setBalanceFilter(amount>0n?'OUTSTANDING':amount<0n?'CREDIT':'HISTORY');setPage(1)}
  refresh()
 }
 return <section className="grid gap-3 2xl:grid-cols-[minmax(330px,0.8fr)_minmax(0,1.6fr)]">
  <div className="space-y-2 rounded-app-lg border border-line bg-surface p-3">
   <header className="flex justify-between items-center"><h2 className="flex items-center gap-2 font-semibold text-sm"><Users size={18}/>{t('unified.accounts')}</h2><button type="button" className={financialButton} disabled={pending} title={t('unified.refresh')} aria-label={t('unified.refresh')} onClick={refresh}><RefreshCw size={15}/></button></header>
   <label className="flex items-center gap-2"><Search size={18} className="shrink-0 text-content-secondary"/><input className={financialInput} aria-label={t('unified.search')} placeholder={t('unified.search')} value={search} maxLength={120} disabled={pending} onChange={e=>{setSearch(e.target.value);clear()}}/></label>
   <div role="group" aria-label={t('unified.balance')} className="grid grid-cols-2 gap-1">
    {PARTY_SETTLEMENT_BALANCE_FILTERS.map(value=>{const Icon=filterIcons[value];return <button key={value} type="button" disabled={pending||!!invoiceId} aria-pressed={balanceFilter===value} className={financialButton+' px-2 text-xs '+(balanceFilter===value?' border-brand text-brand':'')} onClick={()=>{setBalanceFilter(value);clear()}}><Icon size={16} aria-hidden/>{t('unified.balanceFilters.'+value)}</button>})}
   </div>
   <div className="grid grid-cols-2 gap-2">
    <select aria-label={t('unified.role')} className={financialInput} disabled={pending} value={role} onChange={e=>{setRole(e.target.value as typeof role);clear()}}>{['ALL','CUSTOMER','SUPPLIER'].map(v=><option key={v} value={v}>{t('unified.roles.'+v)}</option>)}</select>
    <select aria-label={t('unified.accountType')} className={financialInput} disabled={pending||!!invoiceId} value={type} onChange={e=>{setType(e.target.value as typeof type);clear()}}>{['ALL','RECEIVABLE','PAYABLE'].map(v=><option key={v} value={v}>{t('unified.accountTypes.'+v)}</option>)}</select>
   </div>
   {read.loading&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
   {read.error&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+read.error)}</p>}
   <div className="min-w-0" aria-busy={read.loading||search.trim()!==searchTerm}>
<UiTable density="compact" bounded label={t('unified.accounts')}>
<UiTableHead><tr><UiTh>{t('unified.accounts')}</UiTh><UiTh>{t('unified.accountType')}</UiTh><UiTh align="end">{t('unified.balance')}</UiTh></tr></UiTableHead>
<tbody>{read.data?.items.map(a=>{const Icon=a.accountType==='RECEIVABLE'?ArrowDownLeft:ArrowUpRight;return <tr key={a.id} data-selected={selected?.id===a.id}><UiTd><button type="button" className="mb-pro-row-button disabled:opacity-50" disabled={pending||search.trim()!==searchTerm} aria-pressed={selected?.id===a.id} onClick={()=>{setId(a.id);setHeld(a);setReceipt(null);setNewPayment(!!invoiceId);setTab('statement')}}><Icon size={15} aria-hidden="true"/><span className="mb-pro-text" title={a.partyName}>{a.partyName}</span></button></UiTd><UiTd>{t('unified.accountTypes.'+a.accountType)}{BigInt(a.balanceMinor)<0n?' · '+t('unified.balanceFilters.CREDIT'):''}</UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{financeMoney(BigInt(a.balanceMinor)<0n?(-BigInt(a.balanceMinor)).toString():a.balanceMinor,a.minorUnits,a.currencyCode)}</bdi></UiTd></tr>})}</tbody></UiTable>
   </div>
   {read.data&&!read.data.items.length&&<p className="text-xs text-content-secondary">{t('empty')}</p>}
   {read.data&&read.data.total>25&&<div className="flex justify-between items-center text-xs"><span>{page} / {Math.ceil(read.data.total/25)}</span><div className="flex gap-1"><button type="button" className={financialButton} disabled={pending||search.trim()!==searchTerm||page<=1} aria-label={t('unified.previous')} onClick={()=>{clear();setPage(page-1)}}><Prev size={16}/></button><button type="button" className={financialButton} disabled={pending||search.trim()!==searchTerm||page*25>=read.data!.total} aria-label={t('unified.next')} onClick={()=>{clear();setPage(page+1)}}><Next size={16}/></button></div></div>}
  </div>
  <div className="space-y-3 min-w-0">{receipt&&<div role="status" className="flex flex-wrap justify-between items-center gap-2 rounded-app-md border border-brand p-3 text-sm"><span className="flex items-center gap-2"><CheckCircle2 size={17}/>{t('unified.saved')}{(receipt.targetKind==='INVOICE'||receipt.targetKind==='RETURN')&&visibleInvoiceNumber(receipt.targetCode)?<bdi> · {visibleInvoiceNumber(receipt.targetCode)}</bdi>:null}</span><div className="flex flex-wrap gap-1">{(['80mm','58mm','A4','A5'] as const).map(p=><button key={p} type="button" className={financialButton} onClick={()=>printPartyPayment(scope,receipt,i18n.language,p)}><Printer size={15}/>{p}</button>)}</div></div>}{details.error&&!selected&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+details.error)}</p>}{selected?<div key={selected.id} className="min-w-0 mb-pro-surface space-y-2.5">
   <header className="rounded-app-lg border border-line bg-surface p-3">
    <div className="flex justify-between items-start gap-2 flex-wrap"><h2 className="font-semibold">{selected.partyName}</h2>{!newPayment&&(canManage('RECEIPT')||canManage('DISBURSEMENT'))&&<button type="button" className={financialButton+' bg-brand text-on-brand'} disabled={pending||selected.status!=='ACTIVE'} onClick={()=>setNewPayment(true)}><Plus size={16}/>{t('unified.newPayment')}</button>}</div>
    <div className="grid grid-cols-2 gap-2 mt-3"><div className="rounded-app-md bg-surface-secondary p-2"><span className="text-xs text-content-secondary flex items-center gap-1"><BookOpen size={14}/>{t('unified.opening')}</span><bdi className="block font-semibold">{financeMoney(selected.openingMinor,selected.minorUnits,selected.currencyCode)}</bdi></div><div className="rounded-app-md bg-surface-secondary p-2"><span className="text-xs text-content-secondary">{BigInt(selected.balanceMinor)<0n?t('unified.balanceFilters.CREDIT'):t('unified.balance')}</span><bdi className="block font-semibold">{financeMoney(BigInt(selected.balanceMinor)<0n?(-BigInt(selected.balanceMinor)).toString():selected.balanceMinor,selected.minorUnits,selected.currencyCode)}</bdi></div></div>
   </header>

   {newPayment&&<SettlementDialog scope={scope} account={selected} revision={revision} canManage={canManage} onClose={()=>setNewPayment(false)} onPosted={posted} initialInvoiceId={invoiceId} onPending={lock}/>}
   <div className="rounded-app-lg border border-line bg-surface p-3 space-y-3"><nav className="flex gap-1" aria-label={t('unified.history')}><button type="button" className={financialButton+(tab==='history'?' border-brand text-brand':'')} aria-pressed={tab==='history'} disabled={pending} onClick={()=>setTab('history')}><History size={15}/>{t('unified.history')}</button><button type="button" className={financialButton+(tab==='statement'?' border-brand text-brand':'')} aria-pressed={tab==='statement'} disabled={pending} onClick={()=>setTab('statement')}><BookOpen size={15}/>{t('unified.statement')}</button></nav>
   {tab==='history'?<PaymentHistoryTable scope={scope} account={selected} revision={revision} canReverse={canReverse&&!newPayment} onPosted={posted} onPending={lock}/>:<AccountStatement key={selected.id} account={selected} scope={scope} revision={revision}/>}</div>
  </div>:<div className="rounded-app-lg border border-line bg-surface p-7 text-center text-content-secondary text-sm"><History className="mx-auto mb-2" size={22}/>{details.loading&&id?t('unified.loading'):t('unified.choose')}</div>}</div>
 </section>
}

