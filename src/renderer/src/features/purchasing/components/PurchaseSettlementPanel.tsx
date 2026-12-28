import { formatDisplayScaled } from '../../../lib/number-format'
import { Link } from 'react-router'
// src/renderer/src/features/purchasing/components/PurchaseSettlementPanel.tsx
import { useRef, useState } from 'react'
import { Wallet, RefreshCw, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_SETTLEMENT_METHODS, isMatchingPurchaseSettlementState, isMatchingPurchaseSettlementResult, isPurchaseSettlementRequest, isMatchingPurchaseSettlementSetup, isPurchaseCashFundingPreviewRequest, isPurchaseCashFundingRequest, isMatchingPurchaseCashFundingPreview, isMatchingPurchaseCashFundingResult } from '../../../../../shared/contracts/purchase-settlement'
import type { PurchaseSettlementRequest, PurchaseSettlementState, PurchaseSettlementResult, SettlementBlocker, PurchaseSettlementSetupRequest, PurchaseSettlementSetupResult, PurchaseSettlementSetupAction, PurchaseCashFundingPreviewRequest, PurchaseCashFundingRequest, PurchaseCashFundingPreview, PurchaseCashFundingResult } from '../../../../../shared/contracts/purchase-settlement'
import type { PurchaseInvoiceIdRequest } from '../../../../../shared/contracts/purchase-invoices'
import { parsePurchaseDecimal } from '../../../../../shared/contracts/purchase-order-options'
import { formatPurchaseScaled, purchasingUiButton, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

const labels = {
  fa: { title: 'پرداخت فاکتور', load: 'بررسی مانده و آمادگی پرداخت', total: 'مبلغ فاکتور', paid: 'پرداخت‌شده', due: 'باقی‌مانده', cash: 'مانده حساب نقدی', amount: 'مبلغ پرداخت', full: 'پرداخت کامل', confirm: 'تأیید می‌کنم که این مبلغ واقعاً به فروشنده پرداخت شده است.', post: 'ثبت پرداخت', retry: 'تلاش مجدد همان درخواست', uncertain: 'نتیجه درخواست هنوز تأیید نشده است. درخواست جدید ایجاد نکنید؛ همان درخواست را دوباره بررسی کنید.', done: 'پرداخت ثبت شد', invalid: 'مبلغ پرداخت معتبر نیست.' },
  ps: { title: 'د بل تادیه', load: 'د پاتې پور او تادیې چمتووالی وګورئ', total: 'د بل مبلغ', paid: 'تادیه شوی', due: 'پاتې پور', cash: 'د نغدي حساب پاتې شونی', amount: 'د تادیې مبلغ', full: 'بشپړه تادیه', confirm: 'تاییدوم چې دا مبلغ په رښتیا پلورونکي ته ورکړل شوی دی.', post: 'تادیه ثبت کړئ', retry: 'هماغه غوښتنه بیا وازمویئ', uncertain: 'پایله لا نه ده تایید شوې. نوې غوښتنه مه جوړوئ؛ هماغه غوښتنه بیا وازمویئ.', done: 'تادیه ثبت شوه', invalid: 'د تادیې مبلغ ناسم دی.' },
  en: { title: 'Invoice payment', load: 'Check balance and payment readiness', total: 'Invoice total', paid: 'Paid', due: 'Outstanding', cash: 'Cash ledger balance', amount: 'Payment amount', full: 'Pay in full', confirm: 'I confirm that this amount has actually been paid to the supplier.', post: 'Record payment', retry: 'Retry the same request', uncertain: 'The outcome is not confirmed. Do not start another payment; retry the same request.', done: 'Payment recorded', invalid: 'Invalid payment amount.' }
} as const
const blockers: Record<'fa'|'ps'|'en', Record<SettlementBlocker,string>> = {
  fa: { RULES_NOT_READY: 'قواعد ثبت پرداخت خرید آماده نیستند.', CASH_ACCOUNT_NOT_READY: 'حساب نقدی معتبر آماده نیست.', PERIOD_NOT_READY: 'دوره مالی آماده نیست.', PAYMENT_METHOD_NOT_READY: 'روش پرداخت نقدی معتبر آماده نیست.', INSUFFICIENT_CASH: 'مانده معتبر حساب نقدی کافی نیست.', FULLY_PAID: 'فاکتور کاملاً تسویه شده است.' },
  ps: { RULES_NOT_READY: 'د پېرلو تادیې قواعد چمتو نه دي.', CASH_ACCOUNT_NOT_READY: 'نغدي حساب چمتو نه دی.', PERIOD_NOT_READY: 'مالي دوره چمتو نه ده.', PAYMENT_METHOD_NOT_READY: 'د نغدي تادیې طریقه چمتو نه ده.', INSUFFICIENT_CASH: 'د نغدي حساب پاتې شونی کافي نه دی.', FULLY_PAID: 'بل بشپړ تادیه شوی دی.' },
  en: { RULES_NOT_READY: 'Purchase payment posting rules are not ready.', CASH_ACCOUNT_NOT_READY: 'An eligible cash ledger account is required.', PERIOD_NOT_READY: 'The accounting period is not ready.', PAYMENT_METHOD_NOT_READY: 'An eligible cash payment method is required.', INSUFFICIENT_CASH: 'Insufficient recorded cash balance.', FULLY_PAID: 'The invoice is fully paid.' }
}
const setupCopy = {
  fa: {title:'آماده‌سازی حسابداری پرداخت',preview:'بررسی تنظیمات',apply:'اعمال تنظیمات',confirm:'تنظیمات پیشنهادی برای حساب نقدی مشترک واحد تجاری و قواعد این شعبه را تأیید می‌کنم.',help:'این عملیات وجه نقد ایجاد نمی‌کند. برای پرداخت باید مانده واقعی و ثبت‌شده حساب کافی باشد. روش پرداخت در سطح سازمان مشترک است.',ready:'تنظیمات آماده است.',done:'تنظیمات اعمال شد؛ مانده پرداخت را دوباره بررسی کنید.',error:'آماده‌سازی انجام نشد. مجوزها، دوره مالی و تنظیمات موجود را بررسی کنید؛ تنظیمات ناسازگار تغییر نمی‌کنند.',cash:'حساب نقدی',method:'روش پرداخت',payable:'حساب پرداختنی',actions:{CREATE_CASH_ACCOUNT:'ایجاد حساب نقدی با مانده اولیه صفر',CREATE_CASH_METHOD:'ایجاد روش پرداخت نقدی خرید',CREATE_PAYMENT_RULES:'ایجاد قواعد بدهکار و بستانکار پرداخت این شعبه'}},
  ps: {title:'د تادیې حسابداري چمتو کول',preview:'امستنې کتل',apply:'امستنې پلي کول',confirm:'د ګډ نغدي حساب او د دې څانګې وړاندیز شوي قواعد تاییدوم.',help:'دا عملیات نغدې پیسې نه جوړوي. د تادیې لپاره ثبت شوې نغدي پیسې باید کافي وي. د تادیې طریقه د سازمان لپاره ګډه ده.',ready:'امستنې چمتو دي.',done:'امستنې پلي شوې؛ پاتې پور بیا وګورئ.',error:'چمتووالی ناکام شو. اجازې، مالي موده او شته امستنې وګورئ؛ ناسازګارې امستنې نه بدلېږي.',cash:'نغدي حساب',method:'د تادیې طریقه',payable:'د پور حساب',actions:{CREATE_CASH_ACCOUNT:'له صفر لومړني پاتې شوني سره نغدي حساب جوړول',CREATE_CASH_METHOD:'د پېرلو نغدي تادیې طریقه جوړول',CREATE_PAYMENT_RULES:'د دې څانګې د تادیې قواعد جوړول'}},
  en: {title:'Payment accounting setup',preview:'Check settings',apply:'Apply setup',confirm:'I approve the proposed shared legal-entity cash account and payment rules for this branch.',help:'Setup creates no cash funds. Payments require a sufficient recorded cash balance. The payment method is shared across the organization.',ready:'Settings are ready.',done:'Settings applied; check the payment balance again.',error:'Setup could not be completed. Check permissions, the period and existing settings; incompatible settings are not changed.',cash:'Cash account',method:'Payment method',payable:'Payable account',actions:{CREATE_CASH_ACCOUNT:'Create a cash account with zero opening balance',CREATE_CASH_METHOD:'Create a purchase cash payment method',CREATE_PAYMENT_RULES:'Create debit and credit payment rules for this branch'}}
} satisfies Record<string,{title:string;preview:string;apply:string;confirm:string;help:string;ready:string;done:string;error:string;cash:string;method:string;payable:string;actions:Record<PurchaseSettlementSetupAction,string>}>
function SettlementSetup({scope,disabled,onApplied,onLock,lang}:{scope:PurchaseInvoiceIdRequest;disabled:boolean;onApplied:()=>void;onLock:(value:boolean)=>void;lang:keyof typeof setupCopy}) {
  const text=setupCopy[lang]
  const [plan,setPlan]=useState<PurchaseSettlementSetupResult|null>(null)
  const [confirmed,setConfirmed]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState(false)
  const busy=useRef(false)
  async function run(apply:boolean):Promise<void> {
    if (busy.current || disabled || (apply && (!plan || plan.applied || !confirmed || !plan.actions.length))) return
    const q:PurchaseSettlementSetupRequest=apply && plan ? {...scope,action:'APPLY',fingerprint:plan.fingerprint,confirmed:true} : {...scope,action:'PREVIEW'}
    busy.current=true;onLock(true);setSaving(true);setConfirmed(false);setError(false);if(!apply)setPlan(null)
    try {
      const result=await window.api.rpc.invoke<unknown>(PURCHASE_SETTLEMENT_METHODS.SETUP,q)
      if (!isMatchingPurchaseSettlementSetup(result,q)) throw new Error('INVALID_RESPONSE')
      setPlan(result)
      if(result.applied) onApplied()
    } catch {setPlan(null);setError(true)}
    finally {busy.current=false;setSaving(false);onLock(false)}
  }
  return <details className="space-y-2 rounded-app-sm border border-line p-3">
    <summary className="cursor-pointer text-sm font-medium"><Settings2 size={16} aria-hidden className="inline me-2"/>{text.title}</summary>
    <p className="text-xs text-content-secondary">{text.help}</p>
    <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={disabled||saving} onClick={()=>void run(false)}>{text.preview}</button>
    {error && <p role="alert" className="text-sm text-danger">{text.error}</p>}
    {plan && <div className="space-y-2 text-sm" aria-live="polite">
      <p>{text.cash}: <bdi>{plan.cashAccountName} · {plan.cashAccountCode} ({plan.currencyCode})</bdi></p>
      <p>{text.method}: <bdi>{plan.paymentMethodName} · {plan.paymentMethodCode}</bdi></p>
      <p>{text.payable}: <bdi>{plan.payableAccountCode}</bdi></p>
      {plan.applied ? <p>{text.done}</p> : !plan.actions.length ? <p>{text.ready}</p> : <>
        <ul className="list-disc ps-5">{plan.actions.map(a=><li key={a}>{text.actions[a]}</li>)}</ul>
        <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} disabled={disabled||saving} onChange={e=>setConfirmed(e.target.checked)}/>{text.confirm}</label>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={disabled||saving||!confirmed} onClick={()=>void run(true)}>{text.apply}</button>
      </>}
    </div>}
  </details>
}
const fundingCopy = {
  fa: {title:'ثبت سرمایه نقدی مالک',help:'فقط پول نقد واقعی که مالک به کسب‌وکار وارد کرده است ثبت کنید. این عملیات انتقال بانکی، قرض یا فروش نیست.',amount:'مبلغ سرمایه نقدی',reference:'مرجع واقعی و یکتای واریز',example:'مثلاً رسید سرمایه ۱',preview:'بررسی ثبت سرمایه',cash:'حساب نقدی',capital:'حساب سرمایه',before:'مانده فعلی',after:'مانده پس از واریز',create:'حساب سرمایه جدید ایجاد می‌شود.',confirm:'تأیید می‌کنم این مبلغ واقعاً به کسب‌وکار وارد شده و قبلاً ثبت نشده است.',post:'ثبت سرمایه نقدی',retry:'بررسی مجدد همان درخواست',error:'ثبت یا بررسی سرمایه ناموفق بود. تنظیمات مالی، مرجع و مبلغ را بررسی کنید.',uncertain:'نتیجه قطعی نیست. همین درخواست را دوباره بررسی کنید؛ پول را دوباره ثبت نکنید.',done:'سرمایه نقدی ثبت شد'},
  ps: {title:'د مالک نغدي پانګه ثبتول',help:'یوازې هغه رښتینې نغدې پیسې ثبت کړئ چې مالک کاروبار ته ورکړې دي. دا بانکي لېږد، پور یا پلور نه دی.',amount:'د نغدي پانګې اندازه',reference:'د ورکړې اصلي او ځانګړې مرجع',example:'لکه د پانګې رسید ۱',preview:'د پانګې ثبت وګورئ',cash:'نغدي حساب',capital:'د پانګې حساب',before:'اوسنی پاتې شونی',after:'له ورکړې وروسته پاتې شونی',create:'د پانګې نوی حساب جوړېږي.',confirm:'تاییدوم چې دا پیسې په رښتیا کاروبار ته ورکړل شوې او مخکې نه دي ثبت شوې.',post:'نغدي پانګه ثبت کړئ',retry:'هماغه غوښتنه بیا وګورئ',error:'د پانګې ثبت یا کتنه ناکامه شوه. مالي امستنې، مرجع او مبلغ وګورئ.',uncertain:'پایله لا معلومه نه ده. هماغه غوښتنه بیا وګورئ؛ پیسې بیا مه ثبتوئ.',done:'نغدي پانګه ثبت شوه'},
  en: {title:'Record owner cash contribution',help:'Record only actual cash contributed by the owner to the business. This is not a bank transfer, loan or sale.',amount:'Cash contribution amount',reference:'Actual unique contribution reference',example:'e.g. Capital receipt 1',preview:'Review contribution',cash:'Cash account',capital:'Capital account',before:'Current cash balance',after:'Cash balance after contribution',create:'A new capital account will be created.',confirm:'I confirm this cash was actually contributed to the business and has not been recorded before.',post:'Record cash contribution',retry:'Retry the same request',error:'Contribution could not be reviewed or posted. Check accounting setup, reference and amount.',uncertain:'The outcome is not confirmed. Retry the same request; do not record the money twice.',done:'Cash contribution recorded'}
} as const
function CashFunding({scope,state,lang,disabled,onLock,onPosted}:{scope:PurchaseInvoiceIdRequest;state:PurchaseSettlementState;lang:keyof typeof fundingCopy;disabled:boolean;onLock:(value:boolean)=>void;onPosted:(result:PurchaseCashFundingResult)=>void}) {
  const text=fundingCopy[lang]
  const [amount,setAmount]=useState(''),[reference,setReference]=useState('')
  const [plan,setPlan]=useState<PurchaseCashFundingPreview|null>(null)
  const [confirmed,setConfirmed]=useState(false),[error,setError]=useState(false),[saving,setSaving]=useState(false)
  const [pending,setPending]=useState<PurchaseCashFundingRequest|null>(null)
  const busy=useRef(false)
  function reset():void {setPlan(null);setConfirmed(false);setError(false)}
  async function review():Promise<void> {
    if(disabled||busy.current||pending) return
    const parsed=parsePurchaseDecimal(amount,state.minorUnits)
    const q:PurchaseCashFundingPreviewRequest={...scope,amountMinor:parsed?.scaled??'',reference:reference.trim().normalize('NFKC')}
    reset()
    if(!isPurchaseCashFundingPreviewRequest(q)){setError(true);return}
    busy.current=true;setSaving(true);onLock(true)
    try {
      const response=await window.api.rpc.invoke<unknown>(PURCHASE_SETTLEMENT_METHODS.FUND_PREVIEW,q)
      if(!isMatchingPurchaseCashFundingPreview(response,q)||response.currencyCode!==state.currencyCode||response.minorUnits!==state.minorUnits) throw new Error('INVALID_RESPONSE')
      setPlan(response)
    } catch {setError(true)} finally {busy.current=false;setSaving(false);onLock(false)}
  }
  async function post():Promise<void> {
    if(disabled||busy.current) return
    let q=pending
    if(!q){
      if(!plan||!confirmed) return
      q={...scope,amountMinor:plan.amountMinor,reference:plan.reference,fingerprint:plan.fingerprint,idempotencyKey:crypto.randomUUID(),confirmed:true}
      if(!isPurchaseCashFundingRequest(q)){setError(true);return}
    }
    const input=q
    setPending(input);setError(false);busy.current=true;setSaving(true);onLock(true)
    try {
      const response=await window.api.rpc.invoke<unknown>(PURCHASE_SETTLEMENT_METHODS.FUND_POST,input)
      if(!isMatchingPurchaseCashFundingResult(response,input)||response.currencyCode!==state.currencyCode) throw new Error('INVALID_RESPONSE')
      setPending(null);setConfirmed(false);setPlan(null);setAmount('');setReference('');onLock(false);onPosted(response)
    } catch {setError(true)} finally {busy.current=false;setSaving(false)}
  }
  const money=(v:string)=>`${formatDisplayScaled(v,state.minorUnits)} ${state.currencyCode}`
  return <details className="space-y-2 rounded-app-sm border border-line p-3">
    <summary className="cursor-pointer text-sm font-medium"><Settings2 size={16} aria-hidden className="inline me-2"/>{text.title}</summary>
    <p className="text-xs text-content-secondary">{text.help}</p>
    <fieldset className="space-y-2" disabled={disabled||saving||!!pending}>
      <label className="block text-sm">{text.amount} ({state.currencyCode})<input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} value={amount} onChange={e=>{setAmount(e.target.value);reset()}}/></label>
      <label className="block text-sm">{text.reference}<input className={`${purchasingUiControl} rounded-app-md!`} maxLength={80} placeholder={text.example} value={reference} onChange={e=>{setReference(e.target.value);reset()}}/></label>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={()=>void review()}>{text.preview}</button>
      {plan&&<div className="space-y-2 text-sm" aria-live="polite">
        <p>{text.cash}: <bdi>{plan.cashAccountName} · {plan.cashAccountCode}</bdi></p>
        <p>{text.capital}: <bdi>{plan.capitalAccountCode}</bdi></p>
        {plan.createCapitalAccount&&<p>{text.create}</p>}
        <p>{text.before}: <bdi>{money(plan.cashBeforeMinor)}</bdi></p>
        <p>{text.after}: <bdi>{money(plan.cashAfterMinor)}</bdi></p>
        <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{text.confirm}</label>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!confirmed} onClick={()=>void post()}>{text.post}</button>
      </div>}
    </fieldset>
    {error&&<p role="alert" className="text-sm text-danger">{text.error}</p>}
    {pending&&!saving&&<div role="alert" className="space-y-2 text-sm"><p>{text.uncertain}</p><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={disabled} onClick={()=>void post()}>{text.retry}</button></div>}
  </details>
}
export default function PurchaseSettlementPanel({ scope, onBusyChange }: { readonly scope: PurchaseInvoiceIdRequest; readonly onBusyChange?: (busy: boolean) => void }) {
  const { i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = labels[lang]
  const mutation = usePurchasingMutation()
  const [state,setState] = useState<PurchaseSettlementState|null>(null)
  const [amount,setAmount] = useState('')
  const [confirmed,setConfirmed] = useState(false)
  const [pending,setPending] = useState<PurchaseSettlementRequest|null>(null)
  const [saved,setSaved] = useState<PurchaseSettlementResult|null>(null)
  const [invalid,setInvalid] = useState(false)
  const busy = useRef(false)
  const [fundingLock,setFundingLock]=useState(false)
  function lock(value: boolean) { setFundingLock(value); onBusyChange?.(value); if (value) { setConfirmed(false); setInvalid(false) } }
  const [funded,setFunded]=useState<PurchaseCashFundingResult|null>(null)
  async function load() {
    if (mutation.saving || pending || fundingLock || busy.current) return
    busy.current = true; onBusyChange?.(true)
    setConfirmed(false); setInvalid(false); setState(null)
    try {
      const next = await mutation.execute(async () => {
        const response = await window.api.rpc.invoke<unknown>(PURCHASE_SETTLEMENT_METHODS.GET,scope)
        if (!isMatchingPurchaseSettlementState(response,scope)) throw new Error('INVALID_RESPONSE')
        return response
      })
      setState(next); setAmount('')
    } catch { return } finally { busy.current = false; onBusyChange?.(false) }
  }
  async function post() {
    if (mutation.saving || fundingLock || busy.current) return
    let request = pending
    if (!request) {
      if (!state || state.blocker || !state.configurationFingerprint || !confirmed) return
      const parsed = parsePurchaseDecimal(amount,state.minorUnits)
      if (!parsed || BigInt(parsed.scaled) <= 0n || BigInt(parsed.scaled) > BigInt(state.outstandingMinor) || BigInt(parsed.scaled) > BigInt(state.cashAvailableMinor) || (!state.allowPartial && parsed.scaled !== state.outstandingMinor)) { setInvalid(true); return }
      request = { ...scope, version: state.version, currencyCode: state.currencyCode, amountMinor: parsed.scaled, expectedOutstandingMinor: state.outstandingMinor, configurationFingerprint: state.configurationFingerprint, confirmed: true, idempotencyKey: crypto.randomUUID() }
      if (!isPurchaseSettlementRequest(request)) { setInvalid(true); return }
    }
    const input = request
    busy.current = true; onBusyChange?.(true)
    setPending(input); setInvalid(false)
    try {
      const result = await mutation.execute(async () => {
        const response = await window.api.rpc.invoke<unknown>(PURCHASE_SETTLEMENT_METHODS.POST,input)
        if (!isMatchingPurchaseSettlementResult(response,input)) throw new Error('INVALID_RESPONSE')
        return response
      })
      setSaved(result); setPending(null); setState(null); setConfirmed(false); setAmount(''); onBusyChange?.(false)
    } catch { return } finally { busy.current = false }
  }
  const money = (v: string) => state ? `${formatDisplayScaled(v,state.minorUnits)} ${state.currencyCode}` : '—'
  const parsedAmount = state ? parsePurchaseDecimal(amount, state.minorUnits) : null
  const amountValid = !!state && !!parsedAmount && BigInt(parsedAmount.scaled) > 0n && BigInt(parsedAmount.scaled) <= BigInt(state.outstandingMinor) && BigInt(parsedAmount.scaled) <= BigInt(state.cashAvailableMinor) && (state.allowPartial || parsedAmount.scaled === state.outstandingMinor)
  return <section className="space-y-3 rounded-app-sm border border-line p-3" aria-label={text.title}>
    <h3 className="font-semibold"><Wallet size={18} className="inline me-2" aria-hidden/>{text.title}</h3><Link className={purchasingUiButton} to={'/payments?side=PAYABLE&invoiceId='+encodeURIComponent(scope.invoiceId)}><Wallet size={15}/>{text.title}</Link>
    {funded && <p role="status" className="text-sm">{fundingCopy[lang].done}: <bdi>{funded.journalCode}</bdi></p>}
    {saved && <p role="status" className="text-sm">{text.done}: <bdi>{saved.paymentCode} · {saved.journalCode}</bdi></p>}
    <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving || !!pending || fundingLock} onClick={() => void load()}><RefreshCw size={16} className="inline me-2" aria-hidden/>{text.load}</button>
    {state && <>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt>{text.total}</dt><dd><bdi>{money(state.totalMinor)}</bdi></dd></div>
        <div><dt>{text.paid}</dt><dd><bdi>{money(state.paidMinor)}</bdi></dd></div>
        {BigInt(state.creditedMinor??'0')>0n&&<div><dt>{lang==='en'?'Return credits':lang==='ps'?'د بېرته ستنولو اعتبار':'اعتبار برگشت خرید'}</dt><dd><bdi>{money(state.creditedMinor??'0')}</bdi></dd></div>}
        {BigInt(state.supplierCreditMinor??'0')>0n&&<div><dt>{lang==='en'?'Credit due from supplier (not cash received)':lang==='ps'?'د عرضه کوونکي پاتې اعتبار':'اعتبار نزد فروشنده (وجه دریافت نشده)'}</dt><dd><bdi>{money(state.supplierCreditMinor??'0')}</bdi></dd></div>}
        <div><dt>{text.due}</dt><dd className="font-semibold"><bdi>{money(state.outstandingMinor)}</bdi></dd></div>
        {(state.blocker === null || state.blocker === 'INSUFFICIENT_CASH') && <div><dt>{text.cash} · {state.cashAccountName}</dt><dd><bdi>{money(state.cashAvailableMinor)}</bdi></dd></div>}
      </dl>
      {state.blocker ? <p role="status" className="text-sm">{blockers[lang][state.blocker]}</p> : <fieldset disabled={mutation.saving || !!pending || fundingLock} className="space-y-2">
        <p className="text-sm">{state.paymentMethodName}</p>
        <label className="block text-sm">{text.amount} ({state.currencyCode})<input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" value={amount} maxLength={48} onChange={e => {setAmount(e.target.value);setConfirmed(false);setInvalid(false)}}/></label>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={BigInt(state.outstandingMinor)>BigInt(state.cashAvailableMinor)} onClick={() => {setAmount(formatPurchaseScaled(state.outstandingMinor,state.minorUnits));setConfirmed(false);setInvalid(false)}}>{text.full}</button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{text.confirm}</label>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!confirmed || !amountValid} onClick={() => void post()}>{text.post}</button>
      </fieldset>}
    </>}
    {state && state.blocker && ['RULES_NOT_READY','CASH_ACCOUNT_NOT_READY','PAYMENT_METHOD_NOT_READY'].some(code=>code===state.blocker) && !pending &&
      <SettlementSetup key={JSON.stringify([scope.legalEntityId,scope.branchId,scope.invoiceId])} scope={scope} lang={lang} disabled={mutation.saving} onLock={lock} onApplied={()=>{setState(null);setConfirmed(false);setAmount('')}}/>}
    {state && (state.blocker===null || state.blocker==='INSUFFICIENT_CASH') && !pending &&
      <CashFunding key={JSON.stringify([scope.legalEntityId,scope.branchId,scope.invoiceId])} scope={scope} state={state} lang={lang} disabled={mutation.saving} onLock={lock} onPosted={result=>{setFunded(result);setState(null);setConfirmed(false);setAmount('')}}/>}
    {pending && !mutation.saving && <div role="alert" className="space-y-2 text-sm"><p>{text.uncertain}</p><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => void post()}>{text.retry}</button></div>}
    {invalid && <p role="alert" className="text-sm text-danger">{text.invalid}</p>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={mutation.error}/>
  </section>
}
