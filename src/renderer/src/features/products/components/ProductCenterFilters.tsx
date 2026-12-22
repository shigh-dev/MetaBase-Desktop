// src/renderer/src/features/products/components/ProductCenterFilters.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch } from '../../../../../shared/contracts/workspace'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import { useWarehouses, warehousesApi } from '../../warehouses/hooks/useWarehouseCore'
import { useWarehouseDetail } from '../../warehouses/hooks/useWarehouseResources'
import type { ProductReference } from '../../../../../shared/contracts/products'
import ProductCategoryPicker from './ProductCategoryPicker'

const control='min-h-10 min-w-0 w-full rounded-app-sm border border-line bg-surface px-3 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand'
export function useCenterWarehouses(identity:string, branch:WorkspaceBranch|null, warehouseId:string, enabled:boolean) {
  const [page,setPage]=useState(1)
  const list=useWarehouses(identity, branch && enabled ? {legalEntityId:branch.legalEntityId,branchId:branch.id,status:'ACTIVE',page,pageSize:50}:null)
  const linked=useWarehouseDetail<WarehouseRecord>(identity,branch&&enabled&&warehouseId?warehouseId:null,
    id=>warehousesApi.get({warehouseId:id}),row=>row.tenantId===identity.split(':')[0]&&row.branchId===branch?.id&&row.legalEntityId===branch?.legalEntityId&&row.status==='ACTIVE'&&row.archivedAt===null)
  const warehouse=linked.record?.id===warehouseId&&linked.record.branchId===branch?.id&&linked.record.legalEntityId===branch?.legalEntityId&&linked.record.status==='ACTIVE'&&linked.record.archivedAt===null&&!linked.error&&!linked.loading?linked.record:null
  return {list:{...list,items:list.items.filter(w=>w.branchId===branch?.id&&w.legalEntityId===branch?.legalEntityId&&w.status==='ACTIVE'&&w.archivedAt===null)},linked,warehouse,page,setPage}
}
export default function ProductCenterFilters({identity,branches,branch,warehouseId,onBranch,onWarehouse,warehouses,search,onSearch,category,onCategory}:{
 identity:string; branches:readonly WorkspaceBranch[];branch:WorkspaceBranch|null;warehouseId:string;onBranch:(id:string)=>void;
 onWarehouse:(id:string)=>void;warehouses:ReturnType<typeof useCenterWarehouses>;search:string;onSearch:(value:string)=>void;
 category:ProductReference|null;onCategory:(value:ProductReference|null)=>void
}) {
  const {t}=useTranslation('products')
  const {list,warehouse,page,setPage,linked}=warehouses
  return <section className="mb-panel grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
    <label className="block text-xs text-content-secondary">{t('filters.search')}<input className={control} type="search" maxLength={100} value={search} onChange={e=>onSearch(e.target.value)} placeholder={t('filters.searchPlaceholder')}/></label>
    <ProductCategoryPicker identityKey={identity} value={category} label={t('filters.category')} emptyLabel={t('filters.allCategories')} onChange={onCategory}/>
    {branches.length>0&&<label className="block text-xs text-content-secondary">{t('center.branch')}<select className={control} value={branch?.id??''} onChange={e=>{setPage(1);onBranch(e.target.value)}}><option value="">{t('center.catalogOnly')}</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
    {branch&&<div><label className="block text-xs text-content-secondary">{t('center.warehouse')}<select className={control} disabled={list.loading} value={warehouseId} onChange={e=>onWarehouse(e.target.value)}><option value="">{t('center.allWarehouses')}</option>{warehouseId&&!list.items.some(x=>x.id===warehouseId)&&<option value={warehouseId}>{warehouse?.name??warehouseId}</option>}{list.items.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    {list.total>50&&<div className="flex justify-between text-xs"><button type="button" disabled={page===1||list.loading} onClick={()=>setPage(p=>p-1)}>{t('opening.previous')}</button><button type="button" disabled={page*50>=list.total||list.loading} onClick={()=>setPage(p=>p+1)}>{t('opening.next')}</button></div>}
    {(list.error||linked.error)&&<p role="alert" className="text-xs text-danger">{t('center.scopeError')}</p>}</div>}
  </section>
}
