// src/renderer/src/features/products/components/ProductPriceFields.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PriceListRecord } from '../../../../../shared/contracts/pricing'
import { MAX_INITIAL_SALE_PRICES, type InitialPrice } from '../../../../../shared/contracts/product-center'
import { pricePeriodContains } from '../../../../../shared/contracts/price-selection'
import { localizedPriceToScaled } from '../../../../../shared/contracts/price-item-entry'
import { usePriceLists } from '../../pricing/hooks/usePriceLists'

export type PriceDraft = {list:PriceListRecord|null; amount:string}
export const emptyPriceDraft:PriceDraft={list:null,amount:''}
export function initialPriceFromDraft(draft:PriceDraft):InitialPrice|null|undefined {
  if(!draft.list && !draft.amount.trim()) return null
  if(!draft.list || !draft.amount.trim()) return undefined
  const scaled=localizedPriceToScaled(draft.amount,draft.list.unitPriceScale)
  return scaled&&BigInt(scaled)>0n?{priceListId:draft.list.id,priceListVersion:draft.list.version,unitPriceScaled:scaled}:undefined
}
const ctl='min-h-9 w-full rounded-app-sm border border-line bg-field px-3 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand'
export function ProductPriceListPicker({identity,entityId,purchase,value,onChange,disabled=false,excludedIds=[]}:{
 identity:string;entityId:string;purchase:boolean;value:PriceListRecord|null;onChange:(value:PriceListRecord|null)=>void;disabled?:boolean;excludedIds?:readonly string[]
}) {
 const {t}=useTranslation('products')
 const [search,setSearch]=useState('')
 const lists=usePriceLists(identity,{page:1,pageSize:50,status:'ACTIVE',...(purchase?{type:'PURCHASE_REFERENCE' as const}:{})})
 const now = new Date()
 const eligible=lists.items.filter(row=>!excludedIds.includes(row.id)&&pricePeriodContains(now,{effectiveFrom:row.effectiveFrom?new Date(row.effectiveFrom):null,effectiveUntil:row.effectiveUntil?new Date(row.effectiveUntil):null})&&!row.isSystemProtected&&row.status==='ACTIVE'&&row.archivedAt===null&&
   (row.legalEntityId===null||row.legalEntityId===entityId)&&row.customerGroupKey===null&&row.contractReference===null&&
   (purchase?row.type==='PURCHASE_REFERENCE':row.type==='RETAIL'||row.type==='WHOLESALE'))
 return <div className="space-y-1.5">
  <div className="flex gap-1"><input className={ctl} type="search" value={search} disabled={disabled} maxLength={100} placeholder={t('filters.search')} aria-label={t('filters.search')} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();lists.setQuery(q=>({...q,page:1,search:search.trim()}))}}}/>
  <button className="rounded-app-sm border border-line px-2 text-xs" type="button" disabled={disabled||lists.loading} onClick={()=>lists.setQuery(q=>({...q,page:1,search:search.trim()}))}>{t('filters.search')}</button></div>
  <select className={ctl} aria-label={t(purchase?'center.purchaseList':'center.saleList')} value={value?.id??''} disabled={disabled||lists.loading||!!lists.error} onChange={e=>onChange(eligible.find(row=>row.id===e.target.value)??null)}>
    <option value="">{t('center.noPrice')}</option>
    {value&&!eligible.some(row=>row.id===value.id)&&<option value={value.id}>{value.name} · {value.currencyCode}</option>}
    {eligible.map(row=><option key={row.id} value={row.id}>{row.name} · {row.code} · {row.currencyCode}</option>)}
  </select>
  {lists.error&&<p role="alert" className="text-xs text-danger">{t('center.scopeError')} <button type="button" onClick={lists.refresh}>{t('actions.retry')}</button></p>}
  {lists.total>50&&<div className="flex justify-between text-xs"><button type="button" disabled={disabled||lists.query.page<=1||lists.loading} onClick={()=>lists.setQuery(q=>({...q,page:q.page-1}))}>{t('opening.previous')}</button><button type="button" disabled={disabled||lists.query.page*50>=lists.total||lists.loading} onClick={()=>lists.setQuery(q=>({...q,page:q.page+1}))}>{t('opening.next')}</button></div>}
 </div>
}

export default function ProductPriceFields({identity,entityId,sale,purchase,onSale,onPurchase,disabled}:{
 identity:string;entityId:string;sale:readonly PriceDraft[];purchase:PriceDraft;onSale:(draft:PriceDraft[])=>void;onPurchase:(draft:PriceDraft)=>void;disabled:boolean
}) {
 const {t}=useTranslation('products')
 const changeSale=(index:number,draft:PriceDraft)=>onSale(sale.map((old,i)=>i===index?draft:old))
 return <section className="grid min-w-0 gap-2.5 rounded-app-md border border-line p-3 md:grid-cols-2" aria-label={t('center.prices')}>
  <div className="space-y-2">
    <h3 className="text-sm font-semibold">{t('center.salePrice')}</h3>
    {sale.map((draft,index)=><div key={index} className="space-y-2 rounded-app-sm bg-surface-secondary p-2">
      <ProductPriceListPicker identity={identity} entityId={entityId} purchase={false} value={draft.list} excludedIds={sale.flatMap((row,i)=>i!==index&&row.list?[row.list.id]:[])}
        onChange={list=>changeSale(index,{list,amount:list?.id===draft.list?.id?draft.amount:''})} disabled={disabled}/>
      {draft.list&&<label className="block text-xs text-content-secondary">{draft.list.currencyCode}<input className={ctl} dir="ltr" inputMode="decimal" maxLength={48} value={draft.amount} disabled={disabled} onChange={e=>changeSale(index,{...draft,amount:e.target.value})}/></label>}
      {sale.length>1&&<button type="button" className="text-xs text-danger" disabled={disabled} onClick={()=>onSale(sale.filter((_,i)=>i!==index))}>{t('center.removeSaleList')}</button>}
    </div>)}
    <button type="button" className="text-sm text-brand underline" disabled={disabled||sale.length>=MAX_INITIAL_SALE_PRICES||sale.some(row=>!initialPriceFromDraft(row))} onClick={()=>onSale([...sale,emptyPriceDraft])}>{t('center.addSaleList')}</button>
    <p className="text-xs text-content-secondary">{t('center.sharedPriceHint')}</p>
  </div>
  <div className="space-y-2">
    <h3 className="text-sm font-semibold">{t('center.purchasePrice')}</h3>
    <ProductPriceListPicker identity={identity} entityId={entityId} purchase value={purchase.list} onChange={list=>onPurchase({list,amount:list?.id===purchase.list?.id?purchase.amount:''})} disabled={disabled}/>
    {purchase.list&&<label className="block text-xs text-content-secondary">{purchase.list.currencyCode}<input className={ctl} dir="ltr" inputMode="decimal" maxLength={48} value={purchase.amount} disabled={disabled} onChange={e=>onPurchase({...purchase,amount:e.target.value})}/></label>}
  </div>
 </section>
}
