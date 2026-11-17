export const FILE_PATH = 'src/renderer/src/features/tax/components/TaxCalculationPreview.tsx' as const

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Calculator, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'
import { isTaxCalculateRequest } from '../../../../../shared/contracts/tax'
import type { TaxCalculateRequest, TaxCalculateResult } from '../../../../../shared/contracts/tax'
import { taxOperations, taxErrorKey } from '../hooks/useTax'
const field='min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content disabled:opacity-50'
const label='mb-1 block text-xs font-semibold text-content-secondary'
type ProductChoice={id:string;code:string;name:string;status:string}
function localToIso(text:string):string|null {
  const d=new Date(text)
  return Number.isFinite(d.getTime())?d.toISOString():null
}
function localNow():string {
  const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
function displayMinor(text:string,scale:number):string {
  const n=BigInt(text),abs=n<0n?-n:n
  const p=10n**BigInt(scale)
  return `${n<0n?'-':''}${abs/p}${scale?'.'+(abs%p).toString().padStart(scale,'0'):''}`
}
export default function TaxCalculationPreview({identityKey}: {identityKey:string}):React.JSX.Element {
  const {t}=useTranslation('tax')
  const [search,setSearch]=useState('')
  const [products,setProducts]=useState<readonly ProductChoice[]>([])
  const [productId,setProductId]=useState('')
  const [productError,setProductError]=useState<string|null>(null)
  const [currencyCode,setCurrencyCode]=useState('')
  const [amountMinor,setAmountMinor]=useState('')
  const [quantityScaled,setQuantityScaled]=useState('1000000')
  const [quantityScale,setQuantityScale]=useState(6)
  const [countryCode,setCountryCode]=useState('')
  const [regionCode,setRegionCode]=useState('')
  const [cityCode,setCityCode]=useState('')
  const [jurisdictionCode,setJurisdictionCode]=useState('')
  const [legalEntityId,setLegalEntityId]=useState('')
  const [partyId,setPartyId]=useState('')
  const [transactionType,setTransactionType]=useState<'SALE'|'PURCHASE'>('SALE')
  const [movement,setMovement]=useState<'DOMESTIC'|'IMPORT'|'EXPORT'>('DOMESTIC')
  const [priceTaxIncluded,setPriceTaxIncluded]=useState(false)
  const [at,setAt]=useState(localNow)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const [result,setResult]=useState<TaxCalculateResult|null>(null)
  useEffect(()=>{
    let cancelled=false
    const timer=window.setTimeout(()=>{
      void window.api.rpc.invoke<{items:ProductChoice[]}>(PRODUCT_METHODS.LIST,
        {page:1,pageSize:100,search:search.trim(),status:'ACTIVE',kind:'ALL'}
      ).then(res=>{if(!cancelled){setProducts(res.items);setProductError(null)}})
        .catch((cause:unknown)=>{if(!cancelled){setProducts([]);setProductError(taxErrorKey(cause))}})
    },250)
    return()=>{cancelled=true;window.clearTimeout(timer)}
  },[identityKey,search])
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();if(busy)return
    const date=localToIso(at)
    const input:TaxCalculateRequest={
      productId,partyId:partyId||null,legalEntityId:legalEntityId||null,
      currencyCode:currencyCode.toUpperCase(),amountMinor,
      quantityScaled,quantityScale,at:date??'',transactionType,movement,
      countryCode:countryCode.toUpperCase(),regionCode:regionCode||null,
      cityCode:cityCode||null,jurisdictionCode:jurisdictionCode||null,priceTaxIncluded
    }
    if(!isTaxCalculateRequest(input)){setError('errors.invalidPayload');setResult(null);return}
    setBusy(true);setError(null);setResult(null)
    try{setResult(await taxOperations.calculate(input))}
    catch(cause:unknown){setError(taxErrorKey(cause))}finally{setBusy(false)}
  }
  return <section className="space-y-4">
    <header><h2 className="flex items-center gap-2 text-lg font-bold"><Calculator size={20}/>{t('sections.calculator')}</h2>
      <p className="mt-1 text-sm text-content-secondary">{t('h.previewOnly')}</p></header>
    <form onSubmit={e=>void submit(e)} className="space-y-4 rounded-xl border border-line bg-surface p-5">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <label><span className={label}>{t('h.productSearch')}</span><span className="relative block"><Search size={16} className="absolute start-3 top-3 text-content-secondary"/><input className={`${field} ps-9`} value={search} maxLength={120} onChange={e=>setSearch(e.target.value)}/></span></label>
        <label><span className={label}>{t('h.productId')}</span><select className={field} value={products.some(p=>p.id===productId)?productId:''} onChange={e=>setProductId(e.target.value)}><option value="">—</option>{products.map(p=><option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}</select></label>
        <label><span className={label}>{t('h.productId')} (UUID)</span><input className={field} required placeholder="UUID" value={productId} onChange={e=>setProductId(e.target.value.trim())}/></label>
        <label><span className={label}>{t('h.currencyCode')}</span><input required className={field} maxLength={3} placeholder="ISO 4217" value={currencyCode} onChange={e=>setCurrencyCode(e.target.value.toUpperCase())}/></label>
        <label><span className={label}>{t('h.amountMinor')}</span><input required className={field} inputMode="numeric" pattern="0|[1-9][0-9]*" placeholder="10000" value={amountMinor} onChange={e=>setAmountMinor(e.target.value)}/></label>
        <label><span className={label}>{t('h.quantityScaled')}</span><input required className={field} inputMode="numeric" pattern="[1-9][0-9]*" value={quantityScaled} onChange={e=>setQuantityScaled(e.target.value)}/></label>
        <label><span className={label}>{t('h.quantityScale')}</span><input required type="number" min={0} max={12} step={1} className={field} value={quantityScale} onChange={e=>setQuantityScale(Number(e.target.value))}/></label>
        <label><span className={label}>{t('fields.countryCode')}</span><input required className={field} maxLength={2} placeholder="ISO 3166-1" value={countryCode} onChange={e=>setCountryCode(e.target.value.toUpperCase())}/></label>
        <label><span className={label}>{t('fields.transactionType')}</span><select className={field} value={transactionType} onChange={e=>setTransactionType(e.target.value as 'SALE'|'PURCHASE')}><option value="SALE">{t('transactionTypes.SALE')}</option><option value="PURCHASE">{t('transactionTypes.PURCHASE')}</option></select></label>
        <label><span className={label}>{t('h.movement')}</span><select className={field} value={movement} onChange={e=>setMovement(e.target.value as 'DOMESTIC'|'IMPORT'|'EXPORT')}><option value="DOMESTIC">{t('h.DOMESTIC')}</option><option value="IMPORT">{t('h.IMPORT')}</option><option value="EXPORT">{t('h.EXPORT')}</option></select></label>
        <label><span className={label}>{t('fields.effectiveFrom')}</span><input required type="datetime-local" className={field} value={at} onChange={e=>setAt(e.target.value)}/></label>
        <label className="flex gap-2 items-center self-end pb-2 text-sm"><input type="checkbox" checked={priceTaxIncluded} onChange={e=>setPriceTaxIncluded(e.target.checked)}/>{t('h.priceTaxIncluded')}</label>
      </div>
      <details className="rounded-lg border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">{t('h.advanced')}</summary>
        <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {([
            ['partyId',partyId,setPartyId,t('h.partyId')],
            ['legalEntityId',legalEntityId,setLegalEntityId,t('h.legalEntityId')],
            ['regionCode',regionCode,setRegionCode,t('fields.regionCode')],
            ['cityCode',cityCode,setCityCode,t('h.cityCode')],
            ['jurisdictionCode',jurisdictionCode,setJurisdictionCode,t('fields.jurisdictionCode')]
          ] as const).map(([key,value,set,name])=><label key={key}><span className={label}>{name}</span><input className={field} value={value} onChange={e=>set(e.target.value)} /></label>)}
        </div></details>
      {productError&&<p role="alert" className="text-xs text-content-secondary">{t(productError)} — {t('h.manualProductId')}</p>}
      {error&&<p role="alert" className="text-sm text-danger">{t(error)} — {t('h.unsupportedHint')}</p>}
      <div className="flex justify-end"><button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{t(busy?'actions.saving':'actions.calculate')}</button></div>
    </form>
    {result&&<div className="space-y-3 rounded-xl border border-line bg-surface p-5" role="status">
      <h3 className="font-bold">{result.status==='NO_APPLICABLE_RULE'?t('h.noApplicableRules'):t('h.previewResult')}</h3>
      <p className="text-xs text-content-secondary">{t('h.previewOnly')}</p>
      <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-4">
        {([['h.inputAmount',result.inputAmountMinor],['fields.netAmount',result.netAmountMinor],['fields.taxAmount',result.totalTaxMinor],['h.payableAmount',result.payableAmountMinor]] as const).map(([key,value])=><div key={key} className="rounded-lg border border-line p-3"><p className="text-xs text-content-secondary">{t(key)}</p><p className="mt-1 font-semibold tabular-nums" dir="ltr">{displayMinor(value,result.currencyMinorUnits)} {result.currencyCode}</p></div>)}
      </div>
      {result.totalWithholdingMinor!=='0'&&<p className="text-sm">{t('h.withholding')}: <strong dir="ltr">{displayMinor(result.totalWithholdingMinor,result.currencyMinorUnits)} {result.currencyCode}</strong></p>}
      {result.lines.length>0&&<div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead><tr className="border-b border-line"><th className="p-2 text-start">{t('fields.taxRule')}</th><th className="p-2 text-start">{t('fields.rate')}</th><th className="p-2 text-start">{t('fields.treatment')}</th><th className="p-2 text-start">{t('h.exemptionType')}</th><th className="p-2 text-start">{t('fields.taxAmount')}</th></tr></thead><tbody className="divide-y divide-line">{result.lines.map((line,i)=><tr key={`${line.taxRuleId}:${line.taxRateId??''}:${i}`}><td className="p-2">{line.taxRuleCode}</td><td className="p-2">{line.rateKey??'—'}</td><td className="p-2">{t(`treatments.${line.treatment}`)}</td><td className="p-2">{line.exemptionId?`${line.exemptPercentageBasisPoints/100}%`:'—'}</td><td className="p-2 tabular-nums" dir="ltr">{displayMinor(line.taxMinor,result.currencyMinorUnits)}</td></tr>)}</tbody></table></div>}
    </div>}
  </section>
}
