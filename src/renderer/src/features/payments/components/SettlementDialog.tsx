import { useRef,useState } from 'react'
import { ArrowDownLeft,ArrowUpRight,Check,HandCoins,ReceiptText,RefreshCw,X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PaymentBranchScope } from '../../../../../shared/contracts/payments/payment-common'
import { settlementDirection,settlementNormalDelta,isPartySettlementPost,type PartySettlementAccount,type PartySettlementTarget,type PartySettlementOperation,type PartySettlementPost,type PartySettlementReceipt } from '../../../../../shared/contracts/payments/party-settlements'
import { parseLocalizedMoney,formatExactMoney } from '../../../../../shared/contracts/money-input'
import { useSettlementOptions,postSettlement,paymentError } from '../hooks/usePartySettlements'
import AllocationEditor,{financeMoney,financialButton,financialInput} from './AllocationEditor'
export default function SettlementDialog({scope,account,revision,canManage,onClose,onPosted,initialInvoiceId,onPending}:{scope:PaymentBranchScope;account:PartySettlementAccount;revision:number;canManage:(direction:string)=>boolean;onClose:()=>void;onPosted:(r:PartySettlementReceipt)=>void;initialInvoiceId?:string;onPending:(v:boolean)=>void}):React.JSX.Element{
 const {t}=useTranslation('payments')
 const [operation,setOperation]=useState<PartySettlementOperation>('SETTLE'),[target,setTarget]=useState<PartySettlementTarget|null>(null),[amount,setAmount]=useState(''),[description,setDescription]=useState(''),[reference,setReference]=useState(''),[confirmed,setConfirmed]=useState(false),[pending,setPending]=useState<PartySettlementPost|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null)
 const mutex=useRef(false),direction=settlementDirection(account.accountType,operation)
 const linked=operation==='SETTLE'||operation==='REFUND'
 const q=linked&&!target?null:{...scope,accountId:account.id,operation,targetKind:linked?target!.kind:null,targetId:linked?target!.id:null}
 const options=useSettlementOptions(q,revision),data=options.data,minor=parseLocalizedMoney(amount,account.minorUnits),value=minor?BigInt(minor):0n
 const current=data?BigInt(data.account.balanceMinor):BigInt(account.balanceMinor)
 const limit=operation==='REFUND'?-current:current
 const max=data?linked?(BigInt(data.target?.outstandingMinor??'0')<limit?BigInt(data.target?.outstandingMinor??'0'):limit):9223372036854775807n:0n
 const disabled=busy||!!pending
 const after=current+settlementNormalDelta(operation,value)
 const valid=!!data&&!data.blocker&&value>0n&&value<=max&&after>= -9223372036854775807n&&after<=9223372036854775807n&&(direction==='RECEIPT'||value<=BigInt(data.cashMinor))&&description.trim().length>0&&reference.trim().length>0&&confirmed&&canManage(direction)
 function reset(){setConfirmed(false);setError(null)}
 async function commit(){
  if(mutex.current||!pending&&!valid||!canManage(direction))return
  const input:PartySettlementPost=pending??{...q!,amountMinor:minor!,expectedBalanceMinor:data!.account.balanceMinor,expectedOutstandingMinor:data!.target?.outstandingMinor??null,fingerprint:data!.fingerprint,description:description.trim().normalize('NFKC'),reference:reference.trim().normalize('NFKC'),idempotencyKey:crypto.randomUUID(),confirmed:true}
  if(!isPartySettlementPost(input)){setError('INVALID_PAYLOAD');return}
  mutex.current=true;setPending(input);onPending(true);setBusy(true);setError(null)
  try{const result=await postSettlement(input);setPending(null);onPending(false);onPosted(result)}
  catch(e){const code=paymentError(e);setError(code);if(['CONFLICT','ACCESS_DENIED','INVALID_PAYLOAD','INVALID_REQUEST','AUTH_REQUIRED'].includes(code)){setPending(null);onPending(false);setConfirmed(false);options.refresh()}}
  finally{mutex.current=false;setBusy(false)}
 }
 const Icon=direction==='RECEIPT'?ArrowDownLeft:ArrowUpRight
 return <section className="rounded-app-lg border border-brand/40 bg-surface p-3 space-y-3" aria-label={t('unified.newPayment')}>
  <header className="flex flex-wrap justify-between gap-2 items-center">
   <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon size={18}/>{t('unified.directions.'+direction)} · {account.partyName}</h3>
   <button type="button" className={financialButton} disabled={disabled} title={t('unified.close')} aria-label={t('unified.close')} onClick={onClose}><X size={16}/></button>
  </header>
  <div className="flex flex-wrap gap-1" role="group" aria-label={t('unified.purpose')}>
   {(['SETTLE','LOAN','ADVANCE','REFUND'] as const).map(op=><button key={op} type="button" disabled={disabled||!!initialInvoiceId&&op!=='SETTLE'&&op!=='REFUND'||!canManage(settlementDirection(account.accountType,op))} aria-pressed={operation===op} className={financialButton+(operation===op?' border-brand text-brand':'')} onClick={()=>{setOperation(op);setTarget(null);setAmount('');reset()}}>{op==='SETTLE'?<ReceiptText size={15}/>:<HandCoins size={15}/>} {t('unified.purposes.'+op)}</button>)}
  </div>
  <p className="text-xs font-medium">{t('unified.accountTypes.'+account.accountType)} · <bdi>{account.currencyCode}</bdi></p>
  {linked&&<AllocationEditor key={operation} refundOnly={operation==='REFUND'} scope={scope} account={account} revision={revision} selected={target} onChange={v=>{setTarget(v);setAmount('');reset()}} disabled={disabled} initialInvoiceId={initialInvoiceId}/>}
  {data&&<div className="grid gap-2 grid-cols-2 lg:grid-cols-4 rounded-app-md bg-surface-secondary p-2 text-xs">
   <div><span className="text-content-secondary">{t('unified.before')}</span><bdi className="block font-semibold">{financeMoney(data.account.balanceMinor,account.minorUnits,account.currencyCode)}</bdi></div>
   <div><span className="text-content-secondary">{t('unified.after')}</span><bdi className="block font-semibold">{financeMoney(after.toString(),account.minorUnits,account.currencyCode)}</bdi></div>
   <div><span className="text-content-secondary">{t('unified.cash')}</span><bdi className="block font-semibold">{financeMoney(data.cashMinor,account.minorUnits,account.currencyCode)}</bdi></div>
   <div><span className="text-content-secondary">{t('unified.rate')}</span><bdi className="block font-semibold">{data.currencyRate??'—'}</bdi></div>
  </div>}
  {options.loading&&<p role="status" className="text-xs">{t('unified.loading')}</p>}
  {options.error&&<p role="alert" className="text-xs text-danger">{t('unified.errors.'+options.error)}</p>}
  {data?.blocker&&<p role="alert" className="text-xs text-danger">{t('unified.blockers.'+data.blocker,{defaultValue:t('unified.blocked')})}</p>}
  <div className="grid gap-2 md:grid-cols-2">
   <label className="block text-xs">{t('unified.amount')} · {account.currencyCode}<div className="flex gap-1 mt-1"><input type="text" inputMode="decimal" dir="ltr" className={financialInput} value={amount} maxLength={32} disabled={disabled} onChange={e=>{setAmount(e.target.value);reset()}}/>{linked&&data&&<button type="button" className={financialButton} disabled={disabled||max<=0n} onClick={()=>{const capped=direction==='DISBURSEMENT'&&BigInt(data.cashMinor)<max?BigInt(data.cashMinor):max;setAmount(formatExactMoney(capped.toString(),account.minorUnits)??'');reset()}}>{t('unified.full')}</button>}</div></label>
   <label className="block text-xs">{t('unified.reference')}<input className={financialInput+' mt-1'} value={reference} maxLength={120} disabled={disabled} onChange={e=>{setReference(e.target.value);reset()}}/></label>
   <label className="block text-xs md:col-span-2">{t('unified.description')}<textarea className={financialInput+' mt-1 py-2'} rows={2} maxLength={500} value={description} disabled={disabled} onChange={e=>{setDescription(e.target.value);reset()}}/></label>
  </div>
  <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={disabled||!data} onChange={e=>setConfirmed(e.target.checked)}/>{t('unified.confirmCash')}</label>
  {error&&<p className="text-xs text-danger" role="alert">{t('unified.errors.'+error)} {pending?t('unified.retrySame'):''}</p>}
  <div className="flex justify-end"><button type="button" className={financialButton+' bg-brand text-on-brand'} disabled={busy||(!pending&&!valid)} onClick={()=>void commit()}>{pending?<RefreshCw size={16}/>:<Check size={16}/>} {pending?t('unified.retry'):t('unified.post')}</button></div>
 </section>
}
