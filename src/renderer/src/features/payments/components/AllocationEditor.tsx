import { useState } from 'react'
import { BookOpen,ReceiptText,HandCoins,ChevronLeft,ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PaymentBranchScope } from '../../../../../shared/contracts/payments/payment-common'
import type { PartySettlementAccount,PartySettlementTarget,PartySettlementTargetKind } from '../../../../../shared/contracts/payments/party-settlements'
import { numericReceiptNumber,visibleInvoiceNumber } from '../../../../../shared/contracts/payments/payment-display'
import { formatExactMoney } from '../../../../../shared/contracts/money-input'
import { useSettlementTargets } from '../hooks/usePartySettlements'
export const financeMoney=(v:string,scale:number,code:string)=>`${formatExactMoney(v,scale)??'—'} ${code}`
export const financialButton='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-app-md border border-line px-3 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export const financialInput='w-full min-w-0 min-h-10 rounded-app-md border border-line bg-field px-3 text-sm focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export default function AllocationEditor({scope,account,revision,selected,onChange,disabled,initialInvoiceId,refundOnly=false}:{scope:PaymentBranchScope;account:PartySettlementAccount;revision:number;selected:PartySettlementTarget|null;onChange:(target:PartySettlementTarget|null)=>void;disabled:boolean;initialInvoiceId?:string;refundOnly?:boolean}):React.JSX.Element{
 const {t,i18n}=useTranslation('payments'),[kind,setKind]=useState<PartySettlementTargetKind>(refundOnly?'RETURN':'INVOICE'),[page,setPage]=useState(1)
 const read=useSettlementTargets({...scope,accountId:account.id,kind,page,pageSize:20,...((kind==='INVOICE'||kind==='RETURN')&&initialInvoiceId?{invoiceId:initialInvoiceId}:{})},revision)
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 const kinds: readonly (readonly [PartySettlementTargetKind, typeof ReceiptText])[] = refundOnly?([['RETURN',ReceiptText]] as const):([['OPENING',BookOpen],['CREDIT',HandCoins],['INVOICE',ReceiptText]] as const)
 return <section className="space-y-2" aria-busy={read.loading}>
  <div className="flex flex-wrap gap-1" role="group" aria-label={t('unified.target')}>
  {kinds.map(([k,Icon])=><button key={k} type="button" aria-pressed={kind===k} disabled={disabled||!!initialInvoiceId&&k!=='INVOICE'&&k!=='RETURN'} className={financialButton+(kind===k?' border-brand text-brand':'')} onClick={()=>{setKind(k);setPage(1);onChange(null)}}><Icon size={16} aria-hidden/>{t('unified.targets.'+k)}</button>)}
  </div>
  {read.error&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+read.error)}</p>}
  {read.loading&&<p role="status" className="text-xs text-content-secondary">{t('unified.loading')}</p>}
  {read.data&&<>
   <div className="max-h-52 overflow-auto space-y-1">
   {read.data.items.map(row=><button type="button" key={row.id} disabled={disabled||!row.verified||BigInt(row.outstandingMinor)<=0n||!!initialInvoiceId&&(row.kind==='INVOICE'||row.kind==='RETURN')&&row.id!==initialInvoiceId} aria-pressed={selected?.id===row.id&&selected.kind===row.kind} onClick={()=>onChange(row)} className={'flex w-full flex-wrap items-center justify-between gap-2 rounded-app-sm border p-2 text-start text-xs disabled:opacity-50 '+(selected?.id===row.id?'border-brand bg-brand/5':'border-line hover:bg-surface-secondary')}>
    <span className="min-w-0"><bdi className="block font-medium break-all">{(row.kind==='INVOICE'||row.kind==='RETURN'?visibleInvoiceNumber(row.code):numericReceiptNumber(row.code))??t('unified.targets.'+row.kind)}</bdi><span className="text-content-secondary">{row.date.slice(0,10)}{row.description?' · '+row.description:''}</span></span>
    <bdi className="font-semibold">{financeMoney(row.outstandingMinor,account.minorUnits,account.currencyCode)}</bdi>
   </button>)}
   {!read.data.items.length&&<p className="text-xs text-content-secondary">{t('empty')}</p>}
   </div>
   {read.data.total>20&&<div className="flex justify-between items-center"><span className="text-xs">{page} / {Math.max(1,Math.ceil(read.data.total/20))}</span><div className="flex gap-1"><button type="button" className={financialButton} title={t('unified.previous')} aria-label={t('unified.previous')} disabled={disabled||page<=1} onClick={()=>setPage(v=>v-1)}><Prev size={15}/></button><button type="button" className={financialButton} title={t('unified.next')} aria-label={t('unified.next')} disabled={disabled||page*20>=read.data.total} onClick={()=>setPage(v=>v+1)}><Next size={15}/></button></div></div>}
  </>}
 </section>
}
