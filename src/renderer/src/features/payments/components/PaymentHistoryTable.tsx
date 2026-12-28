import { useEffect,useRef,useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,ChevronLeft,ChevronRight,Printer,RotateCcw,RefreshCw,X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PaymentBranchScope } from '../../../../../shared/contracts/payments/payment-common'
import type { PartySettlementAccount,PartySettlementReceipt,PartySettlementReverse } from '../../../../../shared/contracts/payments/party-settlements'
import { numericReceiptNumber,visibleInvoiceNumber } from '../../../../../shared/contracts/payments/payment-display'
import { openPrintPreview } from '../../printing/printing.store'
import { useSettlementHistory,reverseSettlement,paymentError } from '../hooks/usePartySettlements'
import { financeMoney,financialButton,financialInput } from './AllocationEditor'
export function printPartyPayment(scope:PaymentBranchScope,receipt:PartySettlementReceipt,locale:string,paper:'A4'|'A5'|'58mm'|'80mm'='80mm'){
 const lang=locale.startsWith('fa')?'fa':locale.startsWith('ps')?'ps':'en'
 openPrintPreview({documentType:'payments.receipt',legalEntityId:scope.legalEntityId,branchId:scope.branchId,documentId:receipt.id},{locale:lang,direction:lang==='en'?'ltr':'rtl',paper})
}
export default function PaymentHistoryTable({scope,account,revision,canReverse,onPosted,onPending}:{scope:PaymentBranchScope;account:PartySettlementAccount;revision:number;canReverse:boolean;onPosted:(r:PartySettlementReceipt)=>void;onPending:(v:boolean)=>void}):React.JSX.Element{
 const {t,i18n}=useTranslation('payments'),[page,setPage]=useState(1)
 const read=useSettlementHistory({...scope,accountId:account.id,page,pageSize:20},revision)
 const [correct,setCorrect]=useState<PartySettlementReceipt|null>(null),[reason,setReason]=useState(''),[confirm,setConfirm]=useState(false),[pending,setPending]=useState<PartySettlementReverse|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[paper,setPaper]=useState<'A4'|'A5'|'58mm'|'80mm'>('80mm')
 useEffect(()=>{if(read.data&&page>Math.max(1,Math.ceil(read.data.total/20)))setPage(Math.max(1,Math.ceil(read.data.total/20)))},[read.data,page])
 const lock=useRef(false)
 const rtl=!i18n.language.startsWith('en'),Prev=rtl?ChevronRight:ChevronLeft,Next=rtl?ChevronLeft:ChevronRight
 async function undo(){
  if(lock.current||!correct||!canReverse||!pending&&(!confirm||!reason.trim()))return
  const q=pending??{...scope,paymentId:correct.id,expectedBalanceMinor:account.balanceMinor,reason:reason.trim(),idempotencyKey:crypto.randomUUID(),confirmed:true as const}
  lock.current=true;setPending(q);onPending(true);setBusy(true);setError(null)
  try{const r=await reverseSettlement(q);setPending(null);onPending(false);setCorrect(null);setReason('');setConfirm(false);setPage(1);onPosted(r)}
  catch(e){const code=paymentError(e);setError(code);if(['CONFLICT','ACCESS_DENIED','INVALID_REQUEST','INVALID_PAYLOAD','AUTH_REQUIRED'].includes(code)){setPending(null);onPending(false);setConfirm(false);read.refresh()}}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="space-y-2" aria-busy={read.loading}>
  <div className="flex items-center justify-end gap-2">
   <label className="flex items-center gap-1.5 text-xs" title={t('unified.paper')}><Printer size={16}/><select className={financialInput+' w-auto'} aria-label={t('unified.paper')} value={paper} onChange={e=>setPaper(e.target.value as typeof paper)}>{['80mm','58mm','A4','A5'].map(v=><option key={v}>{v}</option>)}</select></label>
  </div>
  {read.error&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+read.error)}</p>}
  {read.loading&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
  {read.data&&<>
   <div className="mb-pro-table-scroll rounded-app-md border border-line"><table className="mb-pro-table w-full text-start text-xs"><thead className="bg-surface-secondary border-b border-line"><tr>{['date','document','purpose','amount','after','actions'].map(k=><th className="p-2 text-start whitespace-nowrap" key={k}>{t('unified.'+k)}</th>)}</tr></thead><tbody className="divide-y divide-line">
    {read.data.items.map(row=>{const Icon=row.direction==='RECEIPT'?ArrowDownLeft:ArrowUpRight;return <tr key={row.id}>
     <td className="p-2 whitespace-nowrap">{row.date.slice(0,10)}</td><td className="p-2"><bdi className="block max-w-44 break-all font-medium">{((row.targetKind==='INVOICE'||row.targetKind==='RETURN')?visibleInvoiceNumber(row.targetCode):null)??numericReceiptNumber(row.code)??'—'}</bdi>{row.description&&<span className="block max-w-48 truncate text-content-secondary" title={row.description}>{row.description}</span>}</td>
     <td className="p-2"><span className="flex items-center gap-1"><Icon size={14} aria-hidden/>{t('unified.directions.'+row.direction)}</span><span className="text-content-secondary">{t('unified.purposes.'+row.purpose)}</span>{row.reversed&&<span className="block text-warning">{t('unified.reversed')}</span>}</td>
     <td className="p-2 whitespace-nowrap"><bdi>{financeMoney(row.amountMinor,row.minorUnits,row.currencyCode)}</bdi></td><td className="p-2 font-medium whitespace-nowrap"><bdi>{row.afterMinor===null?'—':financeMoney(BigInt(row.afterMinor)<0n?(-BigInt(row.afterMinor)).toString():row.afterMinor,row.minorUnits,row.currencyCode)}</bdi>{row.afterMinor!==null&&BigInt(row.afterMinor)<0n&&<span className="block text-content-secondary">{t('unified.balanceFilters.CREDIT')}</span>}</td>
     <td className="p-2"><div className="flex items-center gap-1"><button type="button" className={financialButton} aria-label={t('unified.print')} title={t('unified.print')} onClick={()=>printPartyPayment(scope,row,i18n.language,paper)}><Printer size={15}/></button>{canReverse&&row.canReverse&&<button type="button" className={financialButton} disabled={!!pending||busy} aria-label={t('unified.correct')} title={t('unified.correct')} onClick={()=>{setCorrect(row);setReason('');setError(null);setConfirm(false)}}><RotateCcw size={15}/></button>}</div></td>
    </tr>})}
   </tbody></table>{!read.data.items.length&&<p className="p-3 text-xs text-content-secondary">{t('empty')}</p>}</div>
   {read.data.total>20&&<div className="flex items-center justify-between"><span className="text-xs">{page} / {Math.max(1,Math.ceil(read.data.total/20))}</span><div className="flex gap-1"><button type="button" className={financialButton} aria-label={t('unified.previous')} disabled={page===1||!!pending} onClick={()=>setPage(v=>v-1)}><Prev size={16}/></button><button type="button" className={financialButton} aria-label={t('unified.next')} disabled={page*20>=read.data.total||!!pending} onClick={()=>setPage(v=>v+1)}><Next size={16}/></button></div></div>}
  </>}
  {correct&&<section className="space-y-2 rounded-app-md border border-danger/40 p-3">
   <div className="flex items-center justify-between"><h4 className="text-sm font-semibold">{t('unified.correct')} · <bdi>{((correct.targetKind==='INVOICE'||correct.targetKind==='RETURN')?visibleInvoiceNumber(correct.targetCode):null)??numericReceiptNumber(correct.code)??'—'}</bdi></h4><button type="button" className={financialButton} disabled={busy||!!pending} aria-label={t('unified.close')} onClick={()=>setCorrect(null)}><X size={16}/></button></div>
   <p className="text-xs">{t('unified.correctHint')} · <bdi>{financeMoney(correct.amountMinor,correct.minorUnits,correct.currencyCode)}</bdi></p>
   <label className="block text-xs">{t('unified.reason')}<input value={reason} maxLength={500} disabled={busy||!!pending} className={financialInput+' mt-1'} onChange={e=>{setReason(e.target.value);setConfirm(false)}}/></label>
   <label className="flex gap-2 text-xs"><input type="checkbox" disabled={busy||!!pending} checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>{t('unified.confirmCorrection')}</label>
   {error&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+error)} {pending?t('unified.retrySame'):''}</p>}
   <button type="button" className={financialButton+' text-danger'} disabled={busy||!pending&&(!reason.trim()||!confirm)} onClick={()=>void undo()}>{pending?<RefreshCw size={15}/>:<RotateCcw size={15}/>} {pending?t('unified.retry'):t('unified.correct')}</button>
  </section>}
 </section>
}
