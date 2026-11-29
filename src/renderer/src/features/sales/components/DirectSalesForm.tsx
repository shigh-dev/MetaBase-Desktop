// src/renderer/src/features/sales/components/DirectSalesForm.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_ORDER_METHODS, isCreateSalesOrderRequest } from '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderLineDraft } from '../../../../../shared/contracts/sales/sales-orders'
import { isMatchingSalesLineQuote } from '../../../../../shared/contracts/sales/sales-order-options'
import { SALES_DIRECT_METHODS, isDirectSaleRequest, isMatchingDirectSaleResult } from '../../../../../shared/contracts/sales/sales-direct'
import type { DirectSaleMode, DirectSaleRequest, DirectSaleResult } from '../../../../../shared/contracts/sales/sales-direct'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { salesErrorKey, salesUiButton, salesUiControl, salesUiCard, formatSalesScaled } from '../hooks/useSalesOrderResources'
import SalesCustomerPicker from './SalesCustomerPicker'
import type { SalesCustomerAccess } from './SalesCustomerPicker'
import SalesResourcePicker, { SalesLineEditor, directStockRequest, validSalesStockResponse, ordinarySalesStock, salesStockEnough } from './SalesResourcePicker'
import { STOCK_BALANCE_METHODS } from '../../../../../shared/contracts/stock-balances'
import { parseSalesReceiptAmount } from './SalesSettlementPanel'
interface Props { readonly identityKey:string; readonly scope:SalesBranchScope; readonly customerAccess:SalesCustomerAccess; readonly canSell:boolean; readonly canSetup:boolean; readonly onPosted:(result:DirectSaleResult)=>void }
function blank():SalesOrderLineDraft {return {lineKey:crypto.randomUUID(),productId:'',productVariantId:'',unitId:'',currencyCode:'AFN',orderedQuantityScaled:'',quantityScale:0,baseQuantityScale:0,conversionNumerator:'1',conversionDenominator:'1'}}
export default function DirectSalesForm(props:Props):React.JSX.Element {
  return <Form key={`${props.identityKey}:${props.scope.legalEntityId}:${props.scope.branchId}:${props.customerAccess.tenantId}`} {...props}/>
}
function Form({identityKey,scope,customerAccess,canSell,canSetup,onPosted}:Props):React.JSX.Element {
  const {t,i18n}=useTranslation('sales')
  const tr=(fa:string,ps:string,en:string)=>i18n.language.startsWith('ps')?ps:i18n.language.startsWith('en')?en:fa
  const [customer,setCustomer]=useState(''),[validated,setValidated]=useState(''),[warehouse,setWarehouse]=useState('')
  const [lines,setLines]=useState<SalesOrderLineDraft[]>(()=>[blank()])
  const [mode,setMode]=useState<DirectSaleMode>('FULL'),[amount,setAmount]=useState(''),[setup,setSetup]=useState(false),[confirmed,setConfirmed]=useState(false)
  const [quote,setQuote]=useState<{totalMinor:string;minorUnits:number;currencyCode:'AFN'|'USD'}|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[copyFailed,setCopyFailed]=useState(false)
  const [retry,setRetry]=useState<DirectSaleRequest|null>(null),[result,setResult]=useState<DirectSaleResult|null>(null)
  const pending=useRef(false),mounted=useRef(false),activePermission=useRef(canSell)
  activePermission.current=canSell
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  const edit=canSell&&!busy&&!retry&&!result
  const invalidate=()=>{setQuote(null);setConfirmed(false);setAmount('');setError(null)}
  const ready=customerAccess.canView&&customer!==''&&validated===customer&&warehouse!==''
  const order=()=>({...scope,customerPartyId:customer,fulfillmentWarehouseId:warehouse,allowPartialDelivery:false,lines,idempotencyKey:crypto.randomUUID()})
  async function run(task:()=>Promise<void>):Promise<void>{
    if(pending.current)return
    pending.current=true;setBusy(true);setError(null);setCopyFailed(false)
    try{await task()}catch(e:unknown){if(mounted.current)setError(e instanceof Error&&['STOCK_INSUFFICIENT','STOCK_UNVERIFIED'].includes(e.message)?e.message:salesErrorKey(e))}finally{pending.current=false;if(mounted.current)setBusy(false)}
  }
  async function calculate():Promise<void>{
    if(!edit||!ready)return
    setQuote(null);setConfirmed(false);setAmount('')
    await run(async()=>{
      const draft=order()
      if(!isCreateSalesOrderRequest(draft)||lines.some(l=>l.currencyCode!==lines[0].currencyCode||l.conversionNumerator!=='1'||l.conversionDenominator!=='1'))throw new Error('INVALID_FORM')
      const demands=new Map<string,SalesOrderLineDraft>()
      for(const line of draft.lines){
        const key=JSON.stringify([line.productId,line.productVariantId,line.unitId])
        const previous=demands.get(key)
        const scale=Math.max(previous?.quantityScale??0,line.quantityScale)
        const amount=BigInt(line.orderedQuantityScaled)*10n**BigInt(scale-line.quantityScale)+(previous?BigInt(previous.orderedQuantityScaled)*10n**BigInt(scale-previous.quantityScale):0n)
        if(amount>9223372036854775807n)throw new Error('STOCK_INSUFFICIENT')
        demands.set(key,{...line,quantityScale:scale,orderedQuantityScaled:amount.toString()})
      }
      for(const line of demands.values()){
        const request=directStockRequest(scope,warehouse,line)
        const response:unknown=await window.api.rpc.invoke(STOCK_BALANCE_METHODS.LIST,request)
        if(!validSalesStockResponse(response,request,customerAccess.tenantId))throw new Error('INVALID_RESPONSE')
        if(response.total===0)throw new Error('STOCK_INSUFFICIENT')
        const stock=ordinarySalesStock(response,line.unitId)
        if(!stock)throw new Error('STOCK_UNVERIFIED')
        if(!salesStockEnough(stock,line))throw new Error('STOCK_INSUFFICIENT')
      }
      let total=0n,minorUnits:number|null=null
      for(const line of draft.lines){
        const q={...scope,line},response:unknown=await window.api.rpc.invoke(SALES_ORDER_METHODS.QUOTE,q)
        if(!isMatchingSalesLineQuote(response,q,customerAccess.tenantId)|| (minorUnits!==null&&minorUnits!==response.minorUnits))throw new Error('INVALID_RESPONSE')
        minorUnits=response.minorUnits;total+=BigInt(response.grossAmountMinor)
      }
      if(total<=0n||total>9223372036854775807n||minorUnits===null)throw new Error('INVALID_FORM')
      if(mounted.current&&activePermission.current)setQuote({totalMinor:total.toString(),minorUnits,currencyCode:lines[0].currencyCode})
    })
  }
  const minor=mode==='CREDIT'?'0':quote?parseSalesReceiptAmount(amount,quote.minorUnits):null
  const valid=!!quote&&minor!==null&&(mode==='CREDIT'?minor==='0':mode==='FULL'?minor===quote.totalMinor:BigInt(minor)>0n&&BigInt(minor)<BigInt(quote.totalMinor))
  async function submit():Promise<void>{
    if(!canSell||busy||result||(!retry&&(!confirmed||!valid||!quote||minor===null||!ready)))return
    const q:DirectSaleRequest|null=retry??(quote&&minor!==null?{order:order(),currencyCode:quote.currencyCode,expectedTotalMinor:quote.totalMinor,receivedMinor:minor,mode,confirmed:true,allowSetup:canSetup&&setup}:null)
    if(!q||!isDirectSaleRequest(q)){setError('errors.invalidForm');return}
    await run(async()=>{
      setRetry(q);setConfirmed(false)
      const response:unknown=await window.api.rpc.invoke(SALES_DIRECT_METHODS.EXECUTE,q)
      if(!isMatchingDirectSaleResult(response,q))throw new Error('INVALID_RESPONSE')
      if(mounted.current){setResult(response);setRetry(null)}
    })
  }
  const diagnostic=`${SALES_DIRECT_METHODS.EXECUTE} · ${error?.replace(/^errors\./,'')??''}${retry?` · ${retry.order.idempotencyKey}`:''}`
  return <section className={`${salesUiCard} space-y-4`}>
    <h3 className="font-semibold">{tr('فروش مستقیم','مستقیم پلور','Direct sale')}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <SalesCustomerPicker access={customerAccess} value={customer} disabled={!edit} onValidated={setValidated} onChange={id=>{setCustomer(id);setValidated('');invalidate()}}/>
      <SalesResourcePicker identityKey={identityKey} tenantId={customerAccess.tenantId} scope={scope} kind="WAREHOUSE" label={tr('گدام فروش','د پلور ګدام','Sales warehouse')} value={warehouse} disabled={!edit} onSelect={row=>{setWarehouse(row.id);invalidate()}}/>
    </div>
    {lines.map((line,index)=><SalesLineEditor key={line.lineKey} identityKey={identityKey} tenantId={customerAccess.tenantId} scope={scope} warehouseId={warehouse} line={line} index={index} disabled={!edit} canRemove={lines.length>1} onChange={updated=>{setLines(old=>old.map(l=>l.lineKey===updated.lineKey?updated:l));invalidate()}} onRemove={()=>{setLines(old=>old.filter(l=>l.lineKey!==line.lineKey));invalidate()}}/>)}
    <button type="button" className={salesUiButton} disabled={!edit||lines.length>=50} onClick={()=>{setLines(old=>[...old,blank()]);invalidate()}}>{tr('افزودن قلم','توکی زیاتول','Add item')}</button>
    <button type="button" className={salesUiButton} disabled={!edit||!ready} onClick={()=>void calculate()}>{tr('محاسبه مجموع فروش','د پلور ټول مبلغ حسابول','Calculate total')}</button>
    {quote&&<div className="space-y-2"><p className="font-semibold"><bdi>{formatSalesScaled(quote.totalMinor,quote.minorUnits)} {quote.currencyCode}</bdi></p>
      <label className="block text-sm">{tr('نوع پرداخت','د تادیې ډول','Payment mode')}<select className={salesUiControl} disabled={!edit} value={mode} onChange={e=>{const m=e.target.value;if(m==='FULL'||m==='PARTIAL'||m==='CREDIT'){setMode(m);setAmount('');setConfirmed(false)}}}><option value="FULL">{tr('نقدی کامل','بشپړ نقدي','Full cash')}</option><option value="PARTIAL">{tr('نقدی جزئی','جزوي نقدي','Partial cash')}</option><option value="CREDIT">{tr('قرضی','پور','Credit')}</option></select></label>
      {mode!=='CREDIT'&&<label className="block text-sm">{tr('مبلغ واقعاً دریافت‌شده','په حقیقت کې ترلاسه شوې پیسې','Actual cash received')}<input className={salesUiControl} inputMode="decimal" disabled={!edit} value={amount} onChange={e=>{setAmount(e.target.value);setConfirmed(false)}}/></label>}
      {valid&&minor!==null&&<p>{tr('بدهی پس از فروش','له پلور وروسته پور','Outstanding after sale')}: <bdi>{formatSalesScaled((BigInt(quote.totalMinor)-BigInt(minor)).toString(),quote.minorUnits)} {quote.currencyCode}</bdi></p>}
      {canSetup&&<label className="flex gap-2 text-sm"><input type="checkbox" disabled={!edit} checked={setup} onChange={e=>{setSetup(e.target.checked);setConfirmed(false)}}/>{tr('اجازه ایجاد حساب‌ها و قواعد استانداردِ لازم در همین تراکنش','په همدې تراکنش کې د اړینو معیاري حسابونو او قواعدو جوړولو اجازه','Allow required standard accounts and rules in this transaction')}</label>}
      <label className="flex gap-2 text-sm"><input type="checkbox" disabled={!edit||!valid} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{tr('تحویل واقعی اجناس، مبلغ دریافت‌شده و مانده قرض را تأیید می‌کنم.','د توکو حقیقي سپارل، ترلاسه شوې پیسې او پاتې پور تاییدوم.','I confirm actual goods handover, cash received and outstanding credit.')}</label>
    </div>}
    {error&&<div role="alert" className="space-y-1 text-sm text-danger"><p>{error==='STOCK_INSUFFICIENT'?tr('موجودی قابل فروش در گدام انتخاب‌شده کافی نیست؛ ابتدا موجودی را از مسیر خرید معتبر افزایش دهید.','په ټاکلي ګدام کې د خرڅلاو وړ زېرمه کافي نه ده؛ لومړی معتبر پېرود ثبت کړئ.','Insufficient available stock in the selected warehouse. Record a valid purchase first.'):error==='STOCK_UNVERIFIED'?tr('موجودی این قلم یا واحد قابل تأیید نیست. گردش موجودی گدام را بررسی کنید.','د دې توکي یا واحد زېرمه نه شي تاییدېدای؛ د ګدام گردش وګورئ.','Stock for this item or unit cannot be verified. Review warehouse movements.'):t(error,{defaultValue:error})}</p><p dir="ltr" className="break-all">{diagnostic}</p><button type="button" className={salesUiButton} onClick={()=>void navigator.clipboard.writeText(diagnostic).then(()=>setCopyFailed(false)).catch(()=>setCopyFailed(true))}>{tr('کپی خطا','تېروتنه کاپي کړئ','Copy error')}</button>{copyFailed&&<p>{tr('کپی ناموفق بود؛ کد را دستی کپی کنید.','کاپي ناکامه شوه.','Copy failed; copy manually.')}</p>}</div>}
    {retry&&<p role="status" className="text-sm">{tr('نتیجه ثبت هنوز تأیید نشده است. فقط همان درخواست را تکرار کنید؛ فروش جدید ایجاد نکنید.','پایله لا نه ده تایید شوې؛ هماغه غوښتنه بیا واستوئ.','Posting result is not confirmed. Retry the identical request only; do not create another sale.')}</p>}
    {result?<div role="status" className="space-y-2"><p>{tr('فروش ثبت شد','پلور ثبت شو','Sale posted')} · <bdi>{result.invoiceCode} / {result.journalCode} {result.receiptCode??''}</bdi></p><button type="button" className={salesUiButton} onClick={()=>onPosted(result)}>{tr('نمایش فاکتور','بل وګورئ','View invoice')}</button></div>:<button type="button" className={salesUiButton} disabled={!canSell||busy||(!retry&&(!confirmed||!valid||!ready))} onClick={()=>void submit()}>{busy?tr('در حال پردازش','د پروسس په حال کې','Processing'):retry?tr('تکرار همان درخواست','هماغه غوښتنه بیا','Retry same request'):tr('ثبت نهایی فروش','پلور ثبتول','Post sale')}</button>}
  </section>
}
