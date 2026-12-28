// src/renderer/src/features/products/ProductsPage.tsx
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Archive, Plus, RefreshCw, Tags } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AuthLoginResult } from '../../../../shared/contracts/auth'
import type { WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import { isProductId } from '../../../../shared/contracts/products'
import type { ProductRecord, ProductReference } from '../../../../shared/contracts/products'
import { useSettings } from '../settings/SettingsProvider'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { DEFAULT_PRODUCT_PAGE_SIZE } from './hooks/useProducts'
import { useProductCenterList } from './hooks/useProductCenter'
import ProductTable from './components/ProductTable'
import ProductDeleteDialog from './components/ProductDeleteDialog'
import ProductCenterActions, { centerBranchPermission, centerTenantPermission } from './components/ProductCenterActions'
import ProductCenterFilters, { useCenterWarehouses } from './components/ProductCenterFilters'
import ProductStockActionDialog from './components/ProductStockActionDialog'
import ProductPriceBatchDialog from './components/ProductPriceBatchDialog'
import { PRODUCT_UI_PERMISSIONS } from './navigation'
import { ensureProductsTranslations } from './routes'
ensureProductsTranslations()
const button='inline-flex min-h-10 items-center gap-2 rounded-app-sm border border-line px-3 text-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function ProductsContent({auth,workspace}:{auth:AuthLoginResult;workspace:WorkspaceContextResult}) {
 const {t}=useTranslation('products')
 const navigate=useNavigate()
 const [params,setParams]=useSearchParams()
 const {snapshot}=useSettings()
 const identity=`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`
 const manage=centerTenantPermission(workspace,PRODUCT_UI_PERMISSIONS.MANAGE)
 const branches=workspace.branches.filter(b=>['inventory.balances.view','warehouses.view'].every(c=>centerBranchPermission(workspace,b,c)))
 const requested=params.get('branchId') ?? (branches.some(b=>b.id===workspace.activeBranchId)?workspace.activeBranchId:'') ?? ''
 const warehouseId=params.get('warehouseId')??''
 const branch=branches.find(b=>b.id===requested)??null
 const whs=useCenterWarehouses(identity,branch,warehouseId,!!branch)
 const invalidScope=(!!requested&&!branch)||(!branch&&!!warehouseId)|| (!!warehouseId&&!!branch&&!whs.linked.loading&&!whs.warehouse)
 const waitingScope=!!warehouseId&&!!branch&&whs.linked.loading
 const scope=branch?{legalEntityId:branch.legalEntityId,branchId:branch.id,...(warehouseId?{warehouseId}:{})}:null
 const [search,setSearch]=useState(params.get('search')?.slice(0,100)??'')
 const [filter,setFilter]=useState(search.trim())
 const [category,setCategory]=useState<ProductReference|null>(null)
 const [archived,setArchived]=useState(false)
 const [page,setPage]=useState(1)
 const [deleteTarget,setDeleteTarget]=useState<ProductRecord|null>(null)
 const [stockTarget,setStockTarget]=useState<ProductRecord|null>(null)
 const [batch,setBatch]=useState<readonly ProductRecord[]|null>(null)
 const configured=snapshot?.preferences.defaultPageSize??DEFAULT_PRODUCT_PAGE_SIZE
 const pageSize=Number.isFinite(configured)?Math.max(1,Math.min(100,Math.trunc(configured))):DEFAULT_PRODUCT_PAGE_SIZE
 const read=useProductCenterList(identity,invalidScope||waitingScope?null:{scope,query:{page,pageSize,search:filter,status:archived?'ARCHIVED':'VISIBLE',kind:'ALL',...(category?{categoryId:category.id}:{})}})
 const items=read.data?.items.map(x=>x.product)??[]
 const canPrice=!!branch&&['pricing.view','pricing.items.manage'].every(c=>workspace.permissions.some(p=>p.code===c&&(p.scope==='TENANT'||p.scope==='LEGAL_ENTITY'&&p.legalEntityId===branch.legalEntityId)))
 useEffect(()=>{const timer=window.setTimeout(()=>{setFilter(search.trim());setPage(1)},250);return()=>window.clearTimeout(timer)},[search])
 useEffect(()=>{setPage(1)},[pageSize])
 useEffect(()=>{if(read.data&&page>Math.max(1,Math.ceil(read.data.total/pageSize)))setPage(Math.max(1,Math.ceil(read.data.total/pageSize)))},[read.data,page,pageSize])
 useEffect(()=>{if(!manage)setDeleteTarget(null)},[manage])
 function chooseScope(branchId:string,warehouse:string){setParams(old=>{const next=new URLSearchParams(old);next.set('branchId',branchId);if(warehouse)next.set('warehouseId',warehouse);else next.delete('warehouseId');return next},{replace:true});setPage(1)}
 const locked=!!deleteTarget||!!stockTarget||!!batch
 const querySuffix='?'+new URLSearchParams({branchId:branch?.id??'',...(warehouseId?{warehouseId}:{})}).toString()
 const linkedProductId=params.get('productId')
 return <div className="min-w-0 mb-pro-surface space-y-2.5">
  <ProductCenterActions workspace={workspace}/>
  <header className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">{t('title')}</h1><div className="flex flex-wrap gap-2">
   <button className={button} type="button" disabled={locked} onClick={()=>{read.refresh();whs.list.refresh();whs.linked.refresh()}} title={t('actions.refresh')} aria-label={t('actions.refresh')}><RefreshCw size={17}/></button>
   {manage&&<button className={button} type="button" disabled={locked} onClick={()=>{setArchived(v=>!v);setPage(1)}} aria-pressed={archived}><Archive size={16}/>{t(archived?'actions.showActiveProducts':'actions.showArchivedProducts')}</button>}
   {canPrice&&branch&&!archived&&<button className={button} type="button" disabled={locked||read.loading||!!read.error||!items.length||search.trim()!==filter} onClick={()=>setBatch(items.slice(0,20))}><Tags size={17}/>{t('center.batchPrices')}</button>}
   {manage&&<button type="button" disabled={locked||invalidScope||waitingScope} onClick={()=>navigate('/products/new'+querySuffix)} className="inline-flex min-h-10 items-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"><Plus size={18}/>{t('newProduct')}</button>}
  </div></header>
  {!locked&&isProductId(linkedProductId)&&<Link className="inline-flex text-sm text-brand underline" to={'/products/'+linkedProductId+querySuffix}>{t('center.linkedProduct')}</Link>}
  {!locked&&<ProductCenterFilters identity={identity} branches={branches} branch={branch} warehouseId={warehouseId} warehouses={whs} search={search} onSearch={setSearch} category={category} onCategory={row=>{setCategory(row);setPage(1)}} onBranch={id=>chooseScope(id,'')} onWarehouse={id=>chooseScope(branch?.id??'',id)}/>}
  {invalidScope&&<p role="alert" className="text-danger text-sm">{t('center.scopeError')} <button type="button" className="underline" onClick={()=>chooseScope('','')}>{t('actions.clear')}</button></p>}
  {deleteTarget&&manage&&<ProductDeleteDialog key={deleteTarget.id+':'+deleteTarget.version} product={deleteTarget} onClose={()=>setDeleteTarget(null)} onDeleted={()=>{setDeleteTarget(null);read.refresh()}}/>}
  {stockTarget&&branch&&<ProductStockActionDialog key={stockTarget.id+':'+branch.id} identity={identity} workspace={workspace} branch={branch} product={stockTarget} initialWarehouseId={warehouseId} onClose={()=>setStockTarget(null)} onChanged={read.refresh}/>}
  {batch&&branch&&canPrice&&<ProductPriceBatchDialog key={branch.id} identity={identity} entityId={branch.legalEntityId} products={batch} onClose={()=>setBatch(null)} onChanged={read.refresh}/>}
  {!locked&&!invalidScope&&<ProductTable items={items} total={read.data?.total??0} page={page} pageSize={pageSize} loading={waitingScope||read.loading} error={read.error} stockScope={warehouseId?'warehouse':'branch'} stock={read.data?.items.flatMap(x=>x.stock?[{productId:x.product.id,summary:x.stock}]:[])} levels={read.data?.items.map(x=>({productId:x.product.id,level:x.level}))} canEdit={manage} deleting={search.trim()!==filter} onDelete={setDeleteTarget} onStockAction={branch&&!archived?setStockTarget:undefined} onPageChange={setPage} onRetry={read.refresh} onOpen={p=>navigate('/products/'+p.id+querySuffix)} onEdit={p=>navigate('/products/'+p.id+'/edit'+querySuffix)}/>}
 </div>
}
export default function ProductsPage() {
 return <WorkspaceLayout requiredPermission={{code:PRODUCT_UI_PERMISSIONS.VIEW,scope:'TENANT'}}>{({auth,workspace})=><ProductsContent key={JSON.stringify([auth.identity.tenantId,auth.identity.userId,auth.identity.deviceId,workspace.permissions,workspace.activeBranchId])} auth={auth} workspace={workspace}/>}</WorkspaceLayout>
}
