import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesResourcePicker.tsx
import { ChevronDown, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_ORDER_METHODS } from '../../../../../shared/contracts/sales/sales-orders'
import type { InvoicePriceTarget } from '../../../../../shared/contracts/invoice-line-selection'
import type { SalesOrderLineDraft } from '../../../../../shared/contracts/sales/sales-orders'
import { isSalesResourceResult, isMatchingSalesUnits, isMatchingSalesLineQuote, parseSalesQuantity, validSalesUnitQuantity } from '../../../../../shared/contracts/sales/sales-order-options'
import type { SalesResourceRequest, SalesResourceResult, SalesResourceOption, SalesResourceKind,
  SalesUnitsRequest, SalesUnitsResult, SalesUnitOption, SalesLineQuoteRequest, SalesLineQuoteResult } from '../../../../../shared/contracts/sales/sales-order-options'
import { formatSalesScaled, salesErrorKey, salesUiButton, salesUiControl } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { STOCK_BALANCE_METHODS } from '../../../../../shared/contracts/stock-balances'
import type { StockBalanceListRequest, StockBalanceListResult } from '../../../../../shared/contracts/stock-balances'
import { isInventoryRecord, isInventoryUuid, isInventoryUnsignedInt64, isInventoryScale } from '../../../../../shared/contracts/inventory-validation'

export function validSalesStockResponse(value:unknown,request:StockBalanceListRequest,tenantId:string):value is StockBalanceListResult {
  return isInventoryRecord(value)&&value.page===request.page&&value.pageSize===request.pageSize&&
    typeof value.total==='number'&&Number.isSafeInteger(value.total)&&value.total>=0&&
    Array.isArray(value.items)&&value.items.length===Math.min(request.pageSize,Math.max(0,value.total-(request.page-1)*request.pageSize))&&
    value.items.every(row=>isInventoryRecord(row)&&isInventoryUuid(row.id)&&row.tenantId===tenantId&&row.legalEntityId===request.legalEntityId&&
      row.branchId===request.branchId&&row.warehouseId===request.warehouseId&&row.productId===request.productId&&row.productVariantId===request.productVariantId&&
      isInventoryUuid(row.unitId)&&isInventoryScale(row.quantityScale)&&isInventoryUnsignedInt64(row.availableQuantityScaled)&&
      ['CURRENT','STALE','REBUILDING','FAILED'].some(x=>x===row.status)&&
      [row.storageLocationId,row.storageBinId,row.lotId].every(x=>x===null||isInventoryUuid(x)))&&
    new Set(value.items.map(row=>row.id)).size===value.items.length
}
export function directStockRequest(scope:SalesBranchScope,warehouseId:string,line:SalesOrderLineDraft):StockBalanceListRequest {
  return {...scope,warehouseId,productId:line.productId,productVariantId:line.productVariantId,page:1,pageSize:100}
}
export function ordinarySalesStock(result:StockBalanceListResult,unitId:string):{available:string;scale:number}|null {
  if(result.total!==result.items.length)return null
  const rows=result.items.filter(r=>r.unitId===unitId&&r.storageLocationId===null&&r.storageBinId===null&&r.lotId===null)
  if(rows.length!==1||rows[0].status!=='CURRENT')return null
  return {available:rows[0].availableQuantityScaled,scale:rows[0].quantityScale}
}
export function salesStockEnough(stock:{available:string;scale:number},line:SalesOrderLineDraft):boolean {
  if(!isInventoryUnsignedInt64(stock.available)||!isInventoryUnsignedInt64(line.orderedQuantityScaled)||!isInventoryScale(stock.scale)||!isInventoryScale(line.quantityScale)||
    line.conversionNumerator!=='1'||line.conversionDenominator!=='1')return false
  return BigInt(stock.available)*10n**BigInt(line.quantityScale)>=BigInt(line.orderedQuantityScaled)*10n**BigInt(stock.scale)
}


const labels = {
  fa: { choose:'انتخاب',search:'جستجوی نام یا کد', previous:'قبلی',next:'بعدی',loading:'در حال دریافت...',empty:'موردی یافت نشد.',unavailable:'انتخاب قبلی در دسترس نیست.',retry:'تلاش مجدد',product:'جنس',unit:'واحد فروش',currency:'ارز',quantity:'مقدار',invalid:'مقدار با واحد یا محدودیت فروش سازگار نیست.',noUnits:'واحد معتبر فروش برای این جنس یافت نشد.',changed:'واحد قبلی تغییر کرده است؛ دوباره انتخاب کنید.',copy:'کپی خطا',remove:'حذف قلم',price:'قیمت واحد',subtotal:'مبلغ قبل از مالیات',estimate:'پیش‌نمایش قیمت؛ هنگام ذخیره دوباره محاسبه می‌شود.',copyFailed:'کپی ممکن نشد؛ کد را دستی کپی کنید.' },
  ps: { choose:'ټاکل',search:'نوم یا کوډ ولټوئ',previous:'مخکینی',next:'بل',loading:'د ترلاسه کولو په حال کې...',empty:'هیڅ پایله نشته.',unavailable:'مخکینی انتخاب شتون نه لري.',retry:'بیا هڅه',product:'توکی',unit:'د پلور واحد',currency:'اسعار',quantity:'مقدار',invalid:'مقدار د واحد یا پلور محدودیت سره سمون نه لري.',noUnits:'د دې توکي د پلور معتبر واحد نشته.',changed:'مخکینی واحد بدل شوی؛ بیا یې وټاکئ.',copy:'تېروتنه کاپي کړئ',remove:'توکی لرې کړئ',price:'د واحد بیه',subtotal:'له مالیې مخکې مبلغ',estimate:'د بیې اټکل؛ د ثبت پر مهال بیا حسابېږي.',copyFailed:'کاپي ممکنه نه وه؛ کوډ په لاس کاپي کړئ.' },
  en: { choose:'Select',search:'Search by name or code',previous:'Previous',next:'Next',loading:'Loading...',empty:'No results.',unavailable:'Previous selection is unavailable.',retry:'Retry',product:'Product',unit:'Sales unit',currency:'Currency',quantity:'Quantity',invalid:'Quantity does not match the unit or sales limits.',noUnits:'No eligible sales units for this product.',changed:'The previous unit has changed; select it again.',copy:'Copy error',remove:'Remove line',price:'Unit price',subtotal:'Subtotal before tax',estimate:'Price preview; recalculated when saved.',copyFailed:'Copy failed; select and copy the code manually.' }
} as const
function useLabels() {
  const {i18n} = useTranslation('sales')
  return labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
}
type State<T> = {key:string;data:T|null;loading:boolean;error:string|null}
function useLookup<T,Q>(identityKey:string, tenantId:string, method:string, request:Q|null,
  validate:(value:unknown,request:Q,tenantId:string)=>value is T) {
  const requestText = request === null ? null : JSON.stringify(request)
  const [revision,setRevision] = useState(0)
  const key = `${identityKey}:${tenantId}:${method}:${revision}:${requestText ?? 'disabled'}`
  const [state,setState] = useState<State<T>>({key:'',data:null,loading:false,error:null})
  useEffect(() => {
    if (requestText === null) return
    let active = true
    const payload = JSON.parse(requestText) as Q
    setState({key,data:null,loading:true,error:null})
    void window.api.rpc.invoke<unknown>(method,payload).then(result => {
      if (!active) return
      if (!validate(result,payload,tenantId)) throw new Error('INVALID_RESPONSE')
      setState({key,data:result,loading:false,error:null})
    }).catch((error:unknown) => {
      if (active) setState({key,data:null,loading:false,error:salesErrorKey(error)})
    })
    return () => {active=false}
  },[key,requestText,method,tenantId,validate])
  return {...(requestText===null ? {data:null,loading:false,error:null} : state.key===key ? state : {data:null,loading:true,error:null}),
    retry:()=>setRevision(n=>n+1)}
}
function Notice({method,error,retry}:{method:string;error:string;retry:()=>void}) {
  const {t}=useTranslation('sales'); const text=useLabels(); const [copyFailed,setCopyFailed]=useState(false)
  const diagnostic=`${method} · ${error.replace(/^errors\./,'')}`
  return <div role="alert" className="space-y-1 text-xs text-danger">
    <p>{t(error,{defaultValue:error})}</p><p dir="ltr" className="break-all">{diagnostic}</p>
    <div className="flex gap-2"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={retry}>{text.retry}</button>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={()=>{void navigator.clipboard.writeText(diagnostic).then(()=>setCopyFailed(false)).catch(()=>setCopyFailed(true))}}>{text.copy}</button></div>
    {copyFailed && <p>{text.copyFailed}</p>}
  </div>
}
interface PickerProps {
  readonly identityKey:string; readonly tenantId:string; readonly scope:SalesBranchScope;
  readonly kind:SalesResourceKind; readonly label:string; readonly value:string;
  readonly priceListId?: string; readonly warehouseId?: string; readonly priceTarget?: InvoicePriceTarget; readonly customOption?: {label:string;selected:boolean;onSelect:()=>void}
  readonly disabled:boolean; readonly onSelect:(row:SalesResourceOption)=>void
}
export default function SalesResourcePicker({identityKey,tenantId,scope,kind,label,value,disabled,onSelect,priceListId,warehouseId,priceTarget,customOption}:PickerProps):React.JSX.Element {
  const text=useLabels()
  const [open,setOpen]=useState(false); const [search,setSearch]=useState(''); const [query,setQuery]=useState({search:'',page:1})
  useEffect(()=>{
    const timer=window.setTimeout(()=>setQuery(old=>old.search===search.trim()?old:{search:search.trim(),page:1}),250)
    return ()=>window.clearTimeout(timer)
  },[search])
  const target = kind==='PRODUCT' && priceListId && warehouseId ? {priceListId,warehouseId} : priceTarget ? {priceTarget} : {}
  const lookup=useLookup<SalesResourceResult,SalesResourceRequest>(identityKey,tenantId,SALES_ORDER_METHODS.OPTIONS,value?{
    ...scope,kind,...target,page:1,pageSize:1,search:'',...(kind==='CURRENCY'?{selectedCode:value}:{selectedId:value})}:null,isSalesResourceResult)
  const list=useLookup<SalesResourceResult,SalesResourceRequest>(identityKey,tenantId,SALES_ORDER_METHODS.OPTIONS,
    open&&!disabled?{...scope,kind,...target,...query,pageSize:25}:null,isSalesResourceResult)
  const selected=lookup.data?.items[0]; const pages=Math.max(1,list.data?.totalPages??1)
  const blocked=list.loading||!!list.error||query.search!==search.trim()
  return <div className="min-w-0 space-y-1">
    <span className="text-sm font-medium">{label}</span>
    <button type="button" className={`${salesUiControl} rounded-app-md! flex items-center justify-between gap-2 text-start`} disabled={disabled} aria-expanded={open&&!disabled} aria-haspopup="dialog"
      onClick={()=>setOpen(v=>!v)}>{customOption?.selected?customOption.label:selected?<>{selected.name} · <bdi>{selected.currencyCode ?? selected.code}</bdi></>:value?(lookup.loading?text.loading:text.unavailable):text.choose}<ChevronDown size={16} aria-hidden="true"/></button>
    {lookup.error&&<Notice method={SALES_ORDER_METHODS.OPTIONS} error={lookup.error} retry={lookup.retry}/>}
    {open&&!disabled&&<div role="dialog" aria-label={label} onKeyDown={event => {if(event.key === 'Escape'){event.stopPropagation();setOpen(false)}}} className="space-y-2 rounded-app-sm border border-line p-2">
      <input type="search" className={`${salesUiControl} rounded-app-md!`} aria-label={text.search} placeholder={text.search} maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/>
      {list.loading&&<p role="status" className="text-xs">{text.loading}</p>}
      {list.error&&<Notice method={SALES_ORDER_METHODS.OPTIONS} error={list.error} retry={list.retry}/>}
      <div className="max-h-48 overflow-y-auto divide-y divide-line">
        {customOption&&<button type="button" className="block w-full rounded-app-sm p-2 text-start text-sm font-medium hover:bg-surface-secondary" onClick={()=>{customOption.onSelect();setOpen(false)}}>{customOption.label}</button>}
        {list.data?.items.map(row=><button type="button" key={row.id} disabled={blocked} className="block w-full rounded-app-sm p-2 text-start text-sm hover:bg-surface-secondary"
          onClick={()=>{onSelect(row);setOpen(false)}}>{row.name} · <bdi className="text-content-secondary">{row.currencyCode ?? row.code}</bdi></button>)}
        {!blocked&&!list.data?.items.length&&<p className="p-2 text-xs">{text.empty}</p>}
      </div>
      <div className="flex items-center justify-end gap-2"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={blocked||query.page<=1} onClick={()=>setQuery(q=>({...q,page:q.page-1}))}>{text.previous}</button>
        <bdi className="text-xs">{query.page}/{pages}</bdi><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={blocked||query.page>=pages} onClick={()=>setQuery(q=>({...q,page:q.page+1}))}>{text.next}</button></div>
    </div>}
  </div>
}
interface LineProps {
  readonly identityKey:string; readonly tenantId:string; readonly scope:SalesBranchScope;
  readonly warehouseId?:string; readonly line:SalesOrderLineDraft; readonly disabled:boolean; readonly index:number; readonly canRemove:boolean;
  readonly onChange:(line:SalesOrderLineDraft)=>void; readonly onRemove:()=>void
}
export function SalesLineEditor({identityKey,tenantId,scope,warehouseId:headerWarehouseId,line,disabled,index,canRemove,onChange,onRemove}:LineProps):React.JSX.Element {
  const text=useLabels()
  const warehouseId=line.warehouseId??headerWarehouseId
  const [manual,setManual]=useState(line.manualPrice!==undefined)
  const [manualInput,setManualInput]=useState(()=>line.manualPrice?formatSalesScaled(line.manualPrice.unitPriceScaled,line.manualPrice.unitPriceScale):'')
  const [quantity,setQuantity]=useState(()=>line.orderedQuantityScaled?formatSalesScaled(line.orderedQuantityScaled,line.quantityScale):'1')
  const units=useLookup<SalesUnitsResult,SalesUnitsRequest>(identityKey,tenantId,SALES_ORDER_METHODS.UNITS,
    line.productId&&line.productVariantId?{...scope,productId:line.productId,productVariantId:line.productVariantId}:null,isMatchingSalesUnits)
  const unitOptions=units.data?.items.filter(row=>row.numerator==='1'&&row.denominator==='1')??[]
  const selected=unitOptions.find(row=>row.id===line.unitId)
  const {i18n}=useTranslation('sales')
  const stockText=(fa:string,ps:string,en:string)=>i18n.language.startsWith('ps')?ps:i18n.language.startsWith('en')?en:fa
  const selectedUnit = selected
  const unitValid = !!selectedUnit && selectedUnit.quantityScale===line.quantityScale &&
    selectedUnit.baseQuantityScale===line.baseQuantityScale && selectedUnit.numerator===line.conversionNumerator &&
    selectedUnit.denominator===line.conversionDenominator && validSalesUnitQuantity(line.orderedQuantityScaled,selectedUnit)
  const stockLookup=useLookup<StockBalanceListResult,StockBalanceListRequest>(identityKey,tenantId,STOCK_BALANCE_METHODS.LIST,
    warehouseId&&line.productId&&line.productVariantId&&unitValid?directStockRequest(scope,warehouseId,line):null,validSalesStockResponse)
  const stock=stockLookup.data&&line.unitId?ordinarySalesStock(stockLookup.data,line.unitId):null
  const insufficient=!!stock&&!!line.orderedQuantityScaled&&line.conversionNumerator==='1'&&line.conversionDenominator==='1'&&!salesStockEnough(stock,line)

  const unitMatches=!!selected&&selected.quantityScale===line.quantityScale&&selected.baseQuantityScale===line.baseQuantityScale&&selected.numerator===line.conversionNumerator&&selected.denominator===line.conversionDenominator
  const candidate:SalesLineQuoteRequest|null = (line.priceListId||line.manualPrice)&&selected&&unitMatches&&validSalesUnitQuantity(line.orderedQuantityScaled,selected)?{...scope,line}:null
  const candidateText = candidate?JSON.stringify(candidate):null
  const [quoteText,setQuoteText]=useState<string|null>(null)
  useEffect(()=>{
    if(candidateText===null){setQuoteText(null);return}
    const timer=window.setTimeout(()=>setQuoteText(candidateText),300)
    return ()=>window.clearTimeout(timer)
  },[candidateText])
  const quote=useLookup<SalesLineQuoteResult,SalesLineQuoteRequest>(identityKey,tenantId,SALES_ORDER_METHODS.QUOTE,
    quoteText&&quoteText===candidateText?JSON.parse(quoteText) as SalesLineQuoteRequest:null,isMatchingSalesLineQuote)
  function applyUnit(unit:SalesUnitOption) {
    const scaled=parseSalesQuantity(quantity,unit.quantityScale)
    const {warehouseId:_warehouse,manualPrice:_manual,...rest}=line
    setManual(false);setManualInput('')
    onChange({...rest,priceListId:null,unitId:unit.id,quantityScale:unit.quantityScale,baseQuantityScale:unit.baseQuantityScale,
      conversionNumerator:unit.numerator,conversionDenominator:unit.denominator,
      orderedQuantityScaled:scaled&&validSalesUnitQuantity(scaled,unit)?scaled:''})
  }
  const target=unitMatches?{productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId}:undefined
  useEffect(()=>{
    if(disabled||line.unitId||!units.data)return
    const preferred=unitOptions.filter(u=>u.preferred)
    const unit=preferred.length===1?preferred[0]:unitOptions.length===1?unitOptions[0]:null
    if(unit)applyUnit(unit)
  },[disabled,line.unitId,units.data])
  function updateManual(raw:string,currencyCode=line.currencyCode){
    setManualInput(raw)
    const normalized=raw.trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/٫/g,'.')
    const scale=normalized.split('.')[1]?.length??0
    const value=parseSalesQuantity(normalized,scale)
    const {manualPrice:_old,...rest}=line
    onChange({...rest,currencyCode,priceListId:null,...(value?{manualPrice:{unitPriceScaled:value,unitPriceScale:scale}}:{})})
  }
  return <fieldset className="grid min-w-0 gap-3 rounded-app-sm border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
    <legend className="px-1 text-xs font-semibold"><bdi>{index+1}</bdi></legend>
    <div className="sm:col-span-2"><SalesResourcePicker identityKey={identityKey} tenantId={tenantId} scope={scope} kind="PRODUCT" label={text.product} value={line.productVariantId} disabled={disabled}
      onSelect={row=>{if(!row.productId||row.id===line.productVariantId)return;setQuantity('1');setManual(false);setManualInput('');const {warehouseId:_wh,manualPrice:_mp,...rest}=line;onChange({...rest,priceListId:null,productId:row.productId,productVariantId:row.id,unitId:'',orderedQuantityScaled:'',quantityScale:0,baseQuantityScale:0,conversionNumerator:'1',conversionDenominator:'1'})}}/></div>
    <label className="min-w-0 text-sm">{text.unit}<select className={`${salesUiControl} rounded-app-md!`} value={unitMatches?selected?.id??'':''} disabled={disabled||units.loading||!!units.error||!unitOptions.length}
      onChange={e=>{const unit=unitOptions.find(row=>row.id===e.target.value);if(unit)applyUnit(unit)}}>
      <option value="">{text.choose}</option>{unitOptions.map(row=><option key={row.id} value={row.id}>{row.name} · {row.code}</option>)}</select>
      {units.loading&&<span role="status" className="text-xs">{text.loading}</span>}
    </label>
    <label className="text-sm">{text.quantity}<input className={`${salesUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} value={quantity} disabled={disabled||!unitMatches} aria-invalid={!!selected&&unitMatches&&!validSalesUnitQuantity(line.orderedQuantityScaled,selected)}
      onChange={e=>{const raw=e.target.value;setQuantity(raw);const scaled=selected?parseSalesQuantity(raw,selected.quantityScale):null;onChange({...line,orderedQuantityScaled:selected&&scaled&&validSalesUnitQuantity(scaled,selected)?scaled:''})}}/></label>
    <SalesResourcePicker key={`warehouse:${line.productVariantId}:${line.unitId}`} identityKey={identityKey} tenantId={tenantId} scope={scope} kind="WAREHOUSE" label={stockText('گدام','ګدام','Warehouse')} value={warehouseId??''} priceTarget={target} disabled={disabled||!target} onSelect={row=>onChange({...line,warehouseId:row.id})}/>
    <div className="space-y-1">
      <SalesResourcePicker key={`price:${line.productVariantId}:${line.unitId}`} identityKey={identityKey} tenantId={tenantId} scope={scope} kind="PRICE_LIST" label={stockText('لیست قیمت','د بیو لېست','Price list')} value={manual?'':line.priceListId??''} customOption={{label:stockText('تخفیف / قیمت اختصاصی','تخفیف / ځانګړې بیه','Discount / custom price'),selected:manual,onSelect:()=>{setManual(true);updateManual('')}}} priceTarget={target} disabled={disabled||!target} onSelect={row=>{if(!row.currencyCode)return;const {manualPrice:_old,...rest}=line;setManual(false);setManualInput('');onChange({...rest,currencyCode:row.currencyCode,priceListId:row.id})}}/>

    </div>
    {manual&&<><SalesResourcePicker identityKey={identityKey} tenantId={tenantId} scope={scope} kind="CURRENCY" label={text.currency} value={line.currencyCode} disabled={disabled} onSelect={row=>updateManual(manualInput,row.code)}/><label className="text-sm">{text.price}<input className={salesUiControl} dir="ltr" inputMode="decimal" maxLength={48} disabled={disabled} value={manualInput} onChange={e=>updateManual(e.target.value)}/></label></>}
    <div className="flex items-end"><button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} title={text.remove} aria-label={text.remove} disabled={disabled||!canRemove} onClick={onRemove}><Trash2 size={16}/></button></div>
    {stockLookup.loading&&<p role="status" className="text-xs sm:col-span-2">{stockText('بررسی موجودی…','زېرمه کتل کېږي…','Checking stock…')}</p>}
    {stockLookup.error&&<div className="sm:col-span-2 lg:col-span-4"><Notice method={STOCK_BALANCE_METHODS.LIST} error={stockLookup.error} retry={stockLookup.retry}/></div>}
    {stockLookup.data&&stockLookup.data.total===0&&<p role="alert" className="text-xs text-danger sm:col-span-2">{stockText('برای این محصول در گدام انتخاب‌شده موجودی ثبت نشده است.','په ټاکلي ګدام کې د دې توکي زېرمه نه ده ثبت شوې.','No stock is registered for this item in the selected warehouse.')}</p>}
    {stockLookup.data&&stockLookup.data.total>0&&line.unitId&&!stock&&<p role="alert" className="text-xs text-danger sm:col-span-2">{stockText('موجودی عادی این واحد قابل تأیید نیست.','د دې واحد عادي زېرمه نه شي تاییدېدای.','Ordinary stock for this unit cannot be verified.')}</p>}
    {stock&&<p role={insufficient?'alert':'status'} className={`text-xs sm:col-span-2 ${insufficient||stock.available==='0'?'text-danger':'text-content-secondary'}`}>{stockText('موجودی قابل فروش','د خرڅلاو وړ زېرمه','Available stock')}: <bdi>{formatDisplayScaled(stock.available,stock.scale)} {selected?.name??''}</bdi>{insufficient&&<> · {stockText('مقدار درخواستی بیشتر از موجودی است.','غوښتل شوی مقدار له زېرمې زیات دی.','Requested quantity exceeds available stock.')}</>} <button type="button" className="underline" onClick={stockLookup.retry}>{stockText('تازه‌سازی','تازه کول','Refresh')}</button></p>}
    {quote.data&&<div className="text-sm sm:col-span-2 lg:col-span-4 rounded-md bg-surface-secondary p-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1"><span>{text.price}: <bdi>{formatDisplayScaled(quote.data.unitPriceScaled,quote.data.unitPriceScale)} {quote.data.currencyCode}</bdi></span>
        <span className="font-semibold">{text.subtotal}: <bdi>{formatDisplayScaled(quote.data.grossAmountMinor,quote.data.minorUnits)} {quote.data.currencyCode}</bdi></span></div>
      <p className="text-xs text-content-secondary">{text.estimate}</p></div>}
    {(quote.loading||candidateText&&quoteText!==candidateText)&&<p role="status" className="text-xs sm:col-span-2">{text.loading}</p>}
    {quote.error&&<div className="sm:col-span-2 lg:col-span-4"><Notice method={SALES_ORDER_METHODS.QUOTE} error={quote.error} retry={quote.retry}/></div>}
    {units.error&&<div className="sm:col-span-2 lg:col-span-4"><Notice method={SALES_ORDER_METHODS.UNITS} error={units.error} retry={units.retry}/></div>}
    {units.data&&!unitOptions.length&&<p role="alert" className="text-xs text-danger sm:col-span-2">{text.noUnits}</p>}
    {units.data&&line.unitId&&!unitMatches&&<p role="alert" className="text-xs text-danger sm:col-span-2">{text.changed}</p>}
    {selected&&unitMatches&&!validSalesUnitQuantity(line.orderedQuantityScaled,selected)&&<p role="alert" className="text-xs text-danger sm:col-span-2">{text.invalid}</p>}
  </fieldset>
}
