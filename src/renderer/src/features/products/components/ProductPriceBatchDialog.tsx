import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/products/components/ProductPriceBatchDialog.tsx
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProductRecord } from '../../../../../shared/contracts/products'
import type { PriceListRecord } from '../../../../../shared/contracts/pricing'
import { isRegisterPriceItemRequest, localizedPriceToScaled, selectDefaultPriceUnit } from '../../../../../shared/contracts/price-item-entry'
import { productsApi } from '../hooks/useProducts'
import { priceItemsApi } from '../../pricing/hooks/usePriceItems'
import { ProductPriceListPicker } from './ProductPriceFields'
const btn='min-h-10 rounded-app-sm border border-line px-3 text-sm hover:bg-surface-secondary disabled:opacity-50'
type Outcome='saved'|'failed'

export default function ProductPriceBatchDialog({identity,entityId,products,onClose,onChanged}:{
 identity:string;entityId:string;products:readonly ProductRecord[];onClose:()=>void;onChanged:()=>void
}) {
 const {t}=useTranslation('products')
 const [purchase,setPurchase]=useState(false)
 const [list,setList]=useState<PriceListRecord|null>(null)
 const [amounts,setAmounts]=useState<Record<string,string>>({})
 const [results,setResults]=useState<Record<string,Outcome>>({})
 const [pending,setPending]=useState(false)
 const busy=useRef(false)
 const rows=products.filter(p=>p.status==='ACTIVE'&&!p.hasVariants&&!p.isSystemProtected&&(purchase?p.isPurchasable:p.isSellable)).slice(0,20)
 const submitted=Object.keys(results).length>0
 const drafts=rows.filter(p=>amounts[p.id]?.trim()).map(p=>({product:p,amount:list?localizedPriceToScaled(amounts[p.id],list.unitPriceScale):null}))
 const valid=!!list&&drafts.length>0&&drafts.every(x=>x.amount&&BigInt(x.amount)>0n)
 async function save(){
  if(!list||!valid||busy.current||drafts.every(x=>results[x.product.id]==='saved'))return
  busy.current=true;setPending(true)
  const tenant=identity.split(':')[0]
  try{
   for(const {product,amount} of drafts){
    if(results[product.id]==='saved')continue
    try{
     const units=await productsApi.units.list({productId:product.id,page:1,pageSize:100})
     if(units.page!==1||units.pageSize!==100||units.total!==units.items.length||units.items.some(x=>x.productId!==product.id))throw new Error('PRODUCT_INVALID_RESPONSE')
     const unit=selectDefaultPriceUnit(units.items,null,purchase)
     if(!unit||!amount)throw new Error('PRODUCT_INVALID_REQUEST')
     const request={priceListId:list.id,priceListVersion:list.version,productId:product.id,productVariantId:null,productUnitId:unit.id,productUnitVersion:unit.version,unitPriceScaled:amount}
     if(!isRegisterPriceItemRequest(request))throw new Error('PRODUCT_INVALID_REQUEST')
     const row=await priceItemsApi.register(request)
     if(row.tenantId!==tenant||row.productId!==product.id||row.priceListId!==list.id||row.productVariantId!==null||row.unitId!==unit.unitId||row.unitOwnerKey!==unit.unitOwnerKey||row.currencyCode!==list.currencyCode||row.unitPriceScaled!==amount||row.status!=='ACTIVE')throw new Error('PRODUCT_INVALID_RESPONSE')
     setResults(old=>({...old,[product.id]:'saved'}))
    }catch{setResults(old=>({...old,[product.id]:'failed'}))}
   }
  }finally{busy.current=false;setPending(false);onChanged()}
 }
 return <section className="mb-panel mb-pro-surface space-y-2.5 p-4"><h2 className="font-semibold">{t('center.batchPrices')}</h2><p className="text-xs text-content-secondary">{t('center.batchHint')}</p>
  <div className="flex gap-2">{[false,true].map(b=><button key={String(b)} type="button" className={btn+(purchase===b?' bg-brand-soft text-brand':'')} aria-pressed={purchase===b} disabled={pending||submitted} onClick={()=>{setPurchase(b);setList(null);setAmounts({})}}>{t(b?'center.purchasePrice':'center.salePrice')}</button>)}</div>
  <ProductPriceListPicker key={String(purchase)} identity={identity} entityId={entityId} purchase={purchase} value={list} disabled={pending||submitted} onChange={row=>{setList(row);setAmounts({})}}/>
  {list&&<UiTable density="compact" bounded label={t('center.batchPrices')}><UiTableHead><tr><UiTh>{t('fields.name')}</UiTh><UiTh>{t('fields.code')}</UiTh><UiTh>{t(purchase?'center.purchasePrice':'center.salePrice')} · {list.currencyCode}</UiTh><UiTh>{t('fields.status')}</UiTh></tr></UiTableHead><tbody>{rows.map(p=><tr key={p.id}><UiTd><UiCellText value={p.name}/></UiTd><UiTd><bdi>{p.code}</bdi></UiTd><UiTd><input className="min-h-10 max-w-40 rounded-app-sm border border-line bg-field px-2" dir="ltr" inputMode="decimal" maxLength={48} aria-label={p.name+' '+list.currencyCode} placeholder={list.currencyCode} disabled={pending||submitted} value={amounts[p.id]??''} onChange={e=>setAmounts(old=>({...old,[p.id]:e.target.value}))}/></UiTd><UiTd>{results[p.id]&&<span role="status" className={results[p.id]==='failed'?'text-danger':'text-emerald-600'}>{t(results[p.id]==='saved'?'messages.saved':'center.batchFailed')}</span>}</UiTd></tr>)}</tbody></UiTable>}
  {!rows.length&&<p className="text-sm">{t('center.noEligiblePrices')}</p>}
  <div className="flex gap-2"><button type="button" className={btn+' bg-brand text-on-brand'} disabled={pending||!valid||drafts.every(x=>results[x.product.id]==='saved')} onClick={()=>void save()}>{t(submitted?'actions.retry':'actions.save')}</button><button className={btn} type="button" disabled={pending} onClick={onClose}>{t('actions.close',{defaultValue:t('actions.cancel')})}</button></div>
 </section>
}
