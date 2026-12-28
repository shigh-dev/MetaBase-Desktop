import { formatDisplayScaled } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText, UiTableEmpty } from '../../../components/ui/UiTable'
import { useState } from 'react'
import { BookOpen,ReceiptText,HandCoins,ChevronLeft,ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PaymentBranchScope } from '../../../../../shared/contracts/payments/payment-common'
import type { PartySettlementAccount,PartySettlementTarget,PartySettlementTargetKind } from '../../../../../shared/contracts/payments/party-settlements'
import { numericReceiptNumber,visibleInvoiceNumber } from '../../../../../shared/contracts/payments/payment-display'
import { useSettlementTargets } from '../hooks/usePartySettlements'
export const financeMoney=(v:string,scale:number,code:string)=>`${formatDisplayScaled(v,scale)} ${code}`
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
   <UiTable density="compact" bounded label={t('unified.target')}>
<UiTableHead><tr><UiTh>{t('unified.target')}</UiTh><UiTh>{t('unified.date')}</UiTh><UiTh align="end">{t('unified.balance')}</UiTh></tr></UiTableHead>
<tbody>{read.data.items.map(row=><tr key={row.id} data-selected={selected?.id===row.id&&selected.kind===row.kind}><UiTd><button type="button" className="mb-pro-row-button disabled:opacity-50" disabled={disabled||!row.verified||BigInt(row.outstandingMinor)<=0n||!!initialInvoiceId&&(row.kind==='INVOICE'||row.kind==='RETURN')&&row.id!==initialInvoiceId} aria-pressed={selected?.id===row.id&&selected.kind===row.kind} onClick={()=>onChange(row)}><bdi>{(row.kind==='INVOICE'||row.kind==='RETURN'?visibleInvoiceNumber(row.code):numericReceiptNumber(row.code))??t('unified.targets.'+row.kind)}</bdi></button><UiCellText value={row.description}/></UiTd><UiTd><bdi dir="ltr" className="mb-pro-number">{row.date.slice(0,10)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{financeMoney(row.outstandingMinor,account.minorUnits,account.currencyCode)}</bdi></UiTd></tr>)}{!read.data.items.length&&<UiTableEmpty columns={3}>{t('empty')}</UiTableEmpty>}</tbody></UiTable>
   {read.data.total>20&&<div className="flex justify-between items-center"><span className="text-xs">{page} / {Math.max(1,Math.ceil(read.data.total/20))}</span><div className="flex gap-1"><button type="button" className={financialButton} title={t('unified.previous')} aria-label={t('unified.previous')} disabled={disabled||page<=1} onClick={()=>setPage(v=>v-1)}><Prev size={15}/></button><button type="button" className={financialButton} title={t('unified.next')} aria-label={t('unified.next')} disabled={disabled||page*20>=read.data.total} onClick={()=>setPage(v=>v+1)}><Next size={15}/></button></div></div>}
  </>}
 </section>
}
