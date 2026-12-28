import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesSettlementPanel.tsx
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SALES_SETTLEMENT_METHODS, isMatchingSalesSettlementState, isMatchingSalesSettlementResult, isSalesSettlementRequest } from '../../../../../shared/contracts/sales/sales-invoices/sales-settlement'
import type { SalesSettlementScope, SalesSettlementState, SalesSettlementRequest, SalesSettlementResult, SettlementBlocker } from '../../../../../shared/contracts/sales/sales-invoices/sales-settlement'
import { SALES_SETTLEMENT_SETUP_METHODS, isMatchingSalesSettlementSetupResult } from '../../../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
import type { SalesSettlementSetupResult, SalesSettlementSetupAction, SalesSettlementSetupBlocker } from '../../../../../shared/contracts/sales/sales-invoices/sales-settlement-setup'
import { formatSalesScaled, salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from '../hooks/useSalesOrderResources'
interface SalesSettlementPanelProps {
  readonly identityKey: string
  readonly scope: SalesSettlementScope
  readonly canReceive: boolean
  readonly canSetup: boolean
  readonly onPosted: () => void
}
export function parseSalesReceiptAmount(input: string, scale: number): string | null {
  if (!Number.isInteger(scale) || scale < 0 || scale > 6 || input.length > 32) return null
  const s=input.trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace('٫','.')
  if (!/^\d+(?:\.\d+)?$/.test(s)) return null
  const [whole,fraction='']=s.split('.')
  if (fraction.length>scale) return null
  const amount=BigInt(whole)*10n**BigInt(scale)+BigInt(fraction.padEnd(scale,'0')||'0')
  return amount>0n && amount<=9223372036854775807n ? amount.toString() : null
}
export default function SalesSettlementPanel(props:SalesSettlementPanelProps):React.JSX.Element {
  const {identityKey,scope,canReceive,canSetup}=props
  return <SettlementPanel key={`${identityKey}:${scope.legalEntityId}:${scope.branchId}:${scope.invoiceId}:${canReceive}:${canSetup}`} {...props}/>
}
function SettlementPanel({scope,canReceive,canSetup,onPosted}:SalesSettlementPanelProps):React.JSX.Element {
  const {t,i18n}=useTranslation('sales')
  const tr=(fa:string,ps:string,en:string):string=>i18n.language.startsWith('fa')?fa:i18n.language.startsWith('ps')?ps:en
  const [state,setState]=useState<SalesSettlementState|null>(null)
  const [setup,setSetup]=useState<SalesSettlementSetupResult|null>(null)
  const [amount,setAmount]=useState(''),[confirmed,setConfirmed]=useState(false),[setupConfirmed,setSetupConfirmed]=useState(false)
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState<string|null>(null),[copyFailed,setCopyFailed]=useState(false)
  const [receipt,setReceipt]=useState<SalesSettlementResult|null>(null),[retry,setRetry]=useState<SalesSettlementRequest|null>(null)
  const [balanceError,setBalanceError]=useState<string|null>(null)
  const mounted=useRef(false),pending=useRef(false)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const actions:Record<SalesSettlementSetupAction,string>={EXPAND_CASH_CURRENCY:tr('فعال‌سازی دریافت چندارزی صندوق','د صندوق څو اسعار فعالول','Enable multiple currencies on cash ledger'),CREATE_CASH_ACCOUNT:tr('ایجاد حساب صندوق','د نغدو پیسو حساب جوړول','Create cash ledger'),CREATE_RECEIPT_METHOD:tr('ایجاد روش دریافت نقدی','د نغدو ترلاسه کولو لاره جوړول','Create cash receipt method'),CREATE_RECEIPT_RULES:tr('ایجاد دو قاعده دریافت وجه','د ترلاسه کولو دوه قاعدې جوړول','Create two receipt posting rules')}
  const setupBlockers:Record<SalesSettlementSetupBlocker,string>={NO_OUTSTANDING:tr('فاکتور بدهی ندارد.','بل پور نه لري.','No outstanding balance.'),PERIOD_NOT_READY:tr('دوره مالی معتبر و باز لازم است.','پرانیستې مالي دوره اړینه ده.','Open accounting period required.'),RULE_CONFLICT:tr('قواعد موجود ناسازگارند؛ بررسی حسابداری لازم است.','موجودې قاعدې سمون نه لري.','Existing rules conflict; accounting review required.'),CASH_ACCOUNT_CONFLICT:tr('حساب صندوق نامعتبر یا چندگانه است.','د نغدو حساب نامعتبر یا څوګونی دی.','Cash ledger missing or ambiguous.'),PAYMENT_METHOD_CONFLICT:tr('روش دریافت نقدی ناسازگار یا چندگانه است.','د نغدو ترلاسه کولو لاره ناسمه یا څوګونې ده.','Receipt method incompatible or ambiguous.'),RECEIVABLE_CONFLICT:tr('حساب دریافتنی معتبر نیست.','د ترلاسه کېدونکو پیسو حساب معتبر نه دی.','Invalid receivable ledger.')}
  const blockers:Record<SettlementBlocker,string>={RULES_NOT_READY:tr('قواعد دریافت وجه آماده نیستند.','د ترلاسه کولو قاعدې چمتو نه دي.','Receipt rules are not ready.'),CASH_ACCOUNT_NOT_READY:setupBlockers.CASH_ACCOUNT_CONFLICT,PERIOD_NOT_READY:setupBlockers.PERIOD_NOT_READY,PAYMENT_METHOD_NOT_READY:setupBlockers.PAYMENT_METHOD_CONFLICT,FULLY_PAID:tr('مانده قابل دریافت صفر است.','د ترلاسه کولو پاتې پیسې صفر دي.','No outstanding amount.')}
  async function run(task:()=>Promise<void>):Promise<void>{
    if(pending.current)return
    pending.current=true;setBusy(true);setFailure(null);setCopyFailed(false);setBalanceError(null)
    try{await task()}catch(error:unknown){if(mounted.current)setFailure(salesErrorKey(error))}finally{pending.current=false;if(mounted.current)setBusy(false)}
  }
  async function read():Promise<void>{
    const response:unknown=await window.api.rpc.invoke(SALES_SETTLEMENT_METHODS.GET,scope)
    if(!isMatchingSalesSettlementState(response,scope))throw new Error('INVALID_RESPONSE')
    if(mounted.current){setState(response);setConfirmed(false);setSetup(null);setSetupConfirmed(false)}
  }
  async function refresh():Promise<void>{await run(async()=>{setState(null);setSetup(null);await read()})}
  async function configure(apply:boolean):Promise<void>{
    if(!canSetup||retry|| (apply&&(!setupConfirmed||setup?.status!=='PREVIEW'||!!setup.blocker||!setup.fingerprint)))return
    const fingerprint=setup?.fingerprint
    await run(async()=>{
      setSetupConfirmed(false);setSetup(null)
      const response:unknown=await window.api.rpc.invoke(apply?SALES_SETTLEMENT_SETUP_METHODS.APPLY:SALES_SETTLEMENT_SETUP_METHODS.PREVIEW,apply?{...scope,fingerprint,confirmed:true}:scope)
      if(!isMatchingSalesSettlementSetupResult(response,scope)||(apply?response.status==='PREVIEW':response.status==='APPLIED'))throw new Error('INVALID_RESPONSE')
      if(mounted.current){setSetup(response);if(apply&&(response.status==='APPLIED'||response.status==='READY')){setState(null);await read()}}
    })
  }
  const minor=state?parseSalesReceiptAmount(amount,state.minorUnits):null
  const valid=!!state && state.blocker===null && !!minor && BigInt(minor)<=BigInt(state.outstandingMinor) && (state.allowPartial||minor===state.outstandingMinor)
  async function post():Promise<void>{
    if(!canReceive||(!retry&&(!valid||!state||!minor||!confirmed||!state.configurationFingerprint)))return
    const request:SalesSettlementRequest|null=retry??(state&&minor&&state.configurationFingerprint?{...scope,version:state.version,currencyCode:state.currencyCode,amountMinor:minor,expectedOutstandingMinor:state.outstandingMinor,configurationFingerprint:state.configurationFingerprint,idempotencyKey:crypto.randomUUID(),confirmed:true}:null)
    if(!request||!isSalesSettlementRequest(request))return
    await run(async()=>{
      setRetry(request);setConfirmed(false)
      const response:unknown=await window.api.rpc.invoke(SALES_SETTLEMENT_METHODS.POST,request)
      if(!isMatchingSalesSettlementResult(response,request))throw new Error('INVALID_RESPONSE')
      if(mounted.current){
        setRetry(null)
        setReceipt(response)
        setAmount('')
        setState(null)
        onPosted()
        try{await read()}catch(error:unknown){
          if(mounted.current)setBalanceError(salesErrorKey(error))
        }
      }
    })
  }
  const diagnostic=failure??setup?.blocker??state?.blocker??null
  return <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{tr('دریافت وجه فاکتور','د بل پیسې ترلاسه کول','Invoice receipt')}</h4>{canReceive&&<Link className={salesUiButton} to={'/payments?side=RECEIVABLE&invoiceId='+encodeURIComponent(scope.invoiceId)}><Wallet size={15}/>{tr('حساب و پرداخت','حساب او تادیه','Account & payment')}</Link>}<button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy||!canReceive} onClick={()=>void refresh()}>{tr('بررسی مانده','پاتې پور وګورئ','Refresh balance')}</button></div>
    {!canReceive&&<p role="status">{tr('مجوز دریافت وجه لازم است.','د پیسو ترلاسه کولو اجازه اړینه ده.','Receipt permission required.')}</p>}
    {busy&&<p role="status">{tr('در حال بررسی...','د کتنې په حال کې...','Processing…')}</p>}
    {receipt&&<p role="status" className="break-words">{tr('دریافت ثبت شد','ترلاسه کول ثبت شول','Receipt posted')}: {receipt.paymentCode} · {receipt.journalCode}</p>}
    {failure&&<p role="alert" className="text-danger break-words">{t(failure,{defaultValue:t('errors.INTERNAL_ERROR')})}</p>}
    {balanceError&&receipt&&<p role="status" className="text-sm text-content-secondary">{tr('دریافت ثبت شد، اما به‌روزرسانی مانده ناموفق بود. مانده را دوباره بررسی کنید.',
      'پیسې ثبت شوې، خو د پاتې پیسو تازه کول ناکام شول. مانده بیا وګورئ.',
      'Receipt was posted, but the balance refresh failed. Refresh the balance before another receipt.')}</p>}
    {state&&<><dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">{([[tr('مجموع','ټول','Total'),state.totalMinor],[tr('دریافت‌شده','ترلاسه شوې','Received'),state.paidMinor],[tr('اعتبار برگشت','د بېرته ستنولو اعتبار','Return credit'),state.creditedMinor],[tr('اعتبار مشتری','د پېرودونکي اعتبار','Customer credit'),state.customerCreditMinor],[tr('مانده','پاتې پور','Outstanding'),state.outstandingMinor]] as const).map(([label,value])=><div key={label}><dt>{label}</dt><dd className="font-semibold tabular-nums" dir="ltr">{formatDisplayScaled(value,state.minorUnits)} {state.currencyCode}</dd></div>)}</dl>
      {state.blocker&&<p role="status">{blockers[state.blocker]}</p>}
      {state.blocker==='RULES_NOT_READY'&&canSetup&&!retry&&<button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy} onClick={()=>void configure(false)}>{tr('بررسی تنظیمات صندوق','د صندوق امستنې وګورئ','Preview cash setup')}</button>}
      {state.blocker===null&&!retry&&!balanceError&&<div className="space-y-2"><p className="text-sm">{state.cashAccountName} · {state.paymentMethodName}</p><label className="block text-sm">{tr('مبلغ واقعاً دریافت‌شده','په رښتیا ترلاسه شوې پیسې','Actual cash received')}<input className={`${salesUiControl} rounded-app-md!`} inputMode="decimal" maxLength={32} dir="ltr" disabled={busy} value={amount} onChange={e=>{setAmount(e.target.value);setConfirmed(false)}}/></label><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy} onClick={()=>{setAmount(formatSalesScaled(state.outstandingMinor,state.minorUnits));setConfirmed(false)}}>{tr('تمام مانده','ټول پاتې پور','Use full balance')}</button>{amount&&!valid&&<p role="alert" className="text-red-600">{tr('مبلغ یا شرایط پرداخت جزئی معتبر نیست.','مبلغ یا د جزوي ورکړې شرطونه معتبر نه دي.','Invalid amount or partial payment terms.')}</p>}<label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy||!valid} onChange={e=>setConfirmed(e.target.checked)}/>{tr('تأیید می‌کنم این مبلغ واقعاً دریافت شده است.','تاییدوم چې دا پیسې په رښتیا ترلاسه شوې دي.','I confirm that this cash has actually been received.')}</label><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy||!canReceive||!valid||!confirmed} onClick={()=>void post()}>{tr('ثبت دریافت وجه','د پیسو ترلاسه کول ثبت کړئ','Post receipt')}</button></div>}
    </>}
    {setup&&<div className="space-y-2 border-t border-line pt-3"><p className="font-semibold">{tr('تنظیمات دریافت نقدی','د نغدو ترلاسه کولو امستنې','Cash receipt setup')}</p>{setup.blocker?<p role="alert">{setupBlockers[setup.blocker]}</p>:<p dir="ltr">{setup.cashAccountCode} · {setup.paymentMethodCode}</p>}{setup.actions.map(action=><p key={action} className="text-sm">{actions[action]}</p>)}{setup.status==='PREVIEW'&&!setup.blocker&&<><label className="flex gap-2 text-sm"><input type="checkbox" checked={setupConfirmed} disabled={busy} onChange={e=>setSetupConfirmed(e.target.checked)}/>{tr('تغییرات پیشنهادی را تأیید می‌کنم.','وړاندیز شوي بدلونونه تاییدوم.','I approve these setup changes.')}</label><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy||!setupConfirmed||!setup.fingerprint} onClick={()=>void configure(true)}>{tr('اعمال تنظیمات','امستنې پلي کړئ','Apply setup')}</button></>}</div>}
    {retry&&<div role="alert" className="space-y-2"><p>{tr('نتیجه دریافت نامشخص است. فقط همان درخواست را دوباره بررسی کنید؛ پرداخت جدید ثبت نکنید.','د ترلاسه کولو پایله نامعلومه ده. یوازې هماغه غوښتنه بیا وازمویئ.','Receipt outcome is uncertain. Retry only the same request; do not create another receipt.')}</p><p dir="ltr">{retry.idempotencyKey}</p><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy||!canReceive} onClick={()=>void post()}>{tr('بررسی مجدد همان درخواست','هماغه غوښتنه بیا وګورئ','Retry same request')}</button></div>}
    {diagnostic&&<button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={()=>{void navigator.clipboard.writeText(`${retry?'sales.settlement.post': 'sales.settlement'}: ${diagnostic}${retry?' · '+retry.idempotencyKey:''}`).catch(()=>{if(mounted.current)setCopyFailed(true)})}}>{tr('کپی خطا','تېروتنه کاپي کړئ','Copy error')}</button>}{copyFailed&&<p role="alert">{tr('کپی خطا ناموفق بود.','د تېروتنې کاپي ناکامه شوه.','Could not copy error.')}</p>}
  </section>
}
