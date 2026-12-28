import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/products/components/ProductCenterHistory.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProductCenterScope } from '../../../../../shared/contracts/product-center'
import { useProductCenterHistory } from '../hooks/useProductCenter'
import { ensureInventoryTranslations } from '../../inventory/routes'
ensureInventoryTranslations()
export default function ProductCenterHistory({identity,productId,scope}:{identity:string;productId:string;scope:ProductCenterScope}) {
  const {t,i18n}=useTranslation('products')
  const [page,setPage]=useState(1)
  const read=useProductCenterHistory(identity,{...scope,productId,page,pageSize:25})
  const locale=i18n.language.startsWith('ps')?'ps-AF':i18n.language.startsWith('en')?'en-US':'fa-AF'
  return <section className="min-w-0 mb-pro-surface space-y-2.5" aria-label={t('center.history')} aria-busy={read.loading}>
    {read.error?<p role="alert" className="text-danger text-sm">{t(read.error)} <button type="button" className="underline" onClick={read.refresh}>{t('actions.retry')}</button></p>:
     read.loading?<p role="status" className="text-xs text-content-secondary">{t('table.loading')}</p>:
     !read.data?.items.length?<p className="text-sm text-content-secondary">{t('center.noHistory')}</p>:
      <div className="mb-pro-table-scroll"><table className="mb-pro-table w-full text-sm "><thead className="bg-surface-secondary text-xs"><tr>{['center.date','center.warehouse','center.movement','center.quantity'].map(k=><th className="p-2 text-start" key={k}>{t(k)}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{read.data.items.map(r=><tr key={r.id}><td className="p-2 whitespace-nowrap">{new Date(r.effectiveAt).toLocaleString(locale)}</td><td className="p-2">{r.warehouseName}</td><td className="p-2">{t(`inventory:movementTypes.${r.movementType}`,{defaultValue:r.movementType})}</td><td className={`p-2 tabular-nums ${BigInt(r.quantity)<0n?'text-danger':'text-content'}`}><bdi>{formatDisplayScaled(r.quantity,r.scale)}</bdi></td></tr>)}</tbody></table></div>}
    {(page>1||(read.data?.total??0)>25)&&<div className="flex justify-between"><button type="button" className="text-sm" disabled={page===1||read.loading} onClick={()=>setPage(p=>p-1)}>{t('opening.previous')}</button><button type="button" className="text-sm" disabled={read.loading||page*25>=(read.data?.total??0)} onClick={()=>setPage(p=>p+1)}>{t('opening.next')}</button></div>}
  </section>
}
