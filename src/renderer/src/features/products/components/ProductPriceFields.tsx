// src/renderer/src/features/products/components/ProductPriceFields.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PriceListRecord } from '../../../../../shared/contracts/pricing'
import type { InitialPrice } from '../../../../../shared/contracts/product-center'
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
const ctl='min-h-10 w-full rounded-app-sm border border-line bg-field px-3 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand'
export function ProductPriceListPicker({identity,entityId,purchase,value,onChange,disabled=false}:{
 identity:string;entityId:string;purchase:boolean;value:PriceListRecord|null;onChange:(value:PriceListRecord|null)=>void;disabled?:boolean
}) {
 const {t}=useTranslation('products')
 const [search,setSearch]=useState('')
 const lists=usePriceLists(identity,{page:1,pageSize:50,status:'ACTIVE',...(purchase?{type:'PURCHASE_REFERENCE' as const}:{})})
 const eligible=lists.items.filter(row=>!row.isSystemProtected&&row.status==='ACTIVE'&&row.archivedAt===null&&
   (row.legalEntityId===null||row.legalEntityId===entityId)&&row.customerGroupKey===null&&row.contractReference===null&&
   (purchase?row.type==='PURCHASE_REFERENCE':row.type==='RETAIL'||row.type==='WHOLESALE'))
 return <div className="space-y-1.5">
  <div className="flex gap-1"><input className={ctl} type="search" value={search} disabled={disabled} maxLength={100} placeholder={t('filters.search')} aria-label={t('filters.search')} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();lists.setQuery(q=>({...q,page:1,search:search.trim()}))}}}/>
  <button className="rounded-app-sm border border-line px-2 text-xs" type="button" disabled={disabled||lists.loading} onClick={()=>lists.setQuery(q=>({...q,page:1,search:search.trim()}))}>{t('filters.search')}</button></div>
  <select className={ctl} aria-label={t(purchase?'center.purchaseList':'center.saleList')} value={value?.id??''} disabled={disabled||lists.loading||!!lists.error} onChange={e=>onChange(eligible.find(row=>row.id===e.target.value)??null)}>
    <option value="">{t('center.noPrice')}</option>
    {value&&!eligible.some(row=>row.id===value.id)&&<option value={value.id}>{value.name} · {value.currencyCode}</option>}
    {eligible.map(row=><option key={row.id} value={row.id}>{row.name} · {row.currencyCode}</option>)}
  </select>
  {lists.error&&<p role="alert" className="text-xs text-danger">{t('center.scopeError')} <button type="button" onClick={lists.refresh}>{t('actions.retry')}</button></p>}
  {lists.total>50&&<div className="flex justify-between text-xs"><button type="button" disabled={disabled||lists.query.page<=1||lists.loading} onClick={()=>lists.setQuery(q=>({...q,page:q.page-1}))}>{t('opening.previous')}</button><button type="button" disabled={disabled||lists.query.page*50>=lists.total||lists.loading} onClick={()=>lists.setQuery(q=>({...q,page:q.page+1}))}>{t('opening.next')}</button></div>}
 </div>
}

export default function ProductPriceFields({identity,entityId,sale,purchase,onSale,onPurchase,disabled}:{
 identity:string;entityId:string;sale:PriceDraft;purchase:PriceDraft;onSale:(draft:PriceDraft)=>void;onPurchase:(draft:PriceDraft)=>void;disabled:boolean
}) {
 const {t}=useTranslation('products')
 return <section className="grid gap-3 rounded-app-md border border-line p-3 md:grid-cols-2" aria-label={t('center.prices')}>
  {([{buy:false,draft:sale,change:onSale},{buy:true,draft:purchase,change:onPurchase}]).map(({buy,draft,change})=><div key={String(buy)} className="space-y-2">
   <h3 className="text-sm font-semibold">{t(buy?'center.purchasePrice':'center.salePrice')}</h3>
   <ProductPriceListPicker identity={identity} entityId={entityId} purchase={buy} value={draft.list} onChange={list=>change({list,amount:list?.id===draft.list?.id?draft.amount:''})} disabled={disabled}/>
   {draft.list&&<label className="block text-xs text-content-secondary">{draft.list.currencyCode}<input className={ctl} dir="ltr" inputMode="decimal" maxLength={48} value={draft.amount} disabled={disabled} onChange={e=>change({...draft,amount:e.target.value})}/></label>}
  </div>)}
 </section>
}
