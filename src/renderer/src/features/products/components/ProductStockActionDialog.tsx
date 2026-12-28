// src/renderer/src/features/products/components/ProductStockActionDialog.tsx
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { ClipboardCheck, ArrowLeftRight, History, PackagePlus, PackageMinus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { ProductRecord } from '../../../../../shared/contracts/products'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { INVENTORY_OPENING_METHODS, isStockReductionRequest, isStockResetRequest, parseOpeningQuantity } from '../../../../../shared/contracts/inventory-opening'
import type { StockReductionRequest } from '../../../../../shared/contracts/inventory-opening'
import { isInventoryUnsignedInt64, isInventoryScale } from '../../../../../shared/contracts/inventory-validation'
import { inventoryRpc, inventoryFormatScaled } from '../../inventory/hooks/useInventoryResources'
import InventoryOpeningForm from '../../inventory/components/InventoryOpeningForm'
import InventoryTransferCreateForm from '../../inventory/components/InventoryTransferCreateForm'
import InventoryCountCreateForm from '../../inventory/components/InventoryCountCreateForm'
import { ensureInventoryTranslations } from '../../inventory/routes'
import { ensureWarehouseTranslations } from '../../warehouses/routes'
import { centerBranchPermission, centerTenantPermission } from './ProductCenterActions'
import { useCenterWarehouses } from './ProductCenterFilters'
import { useProductCenterDetail } from '../hooks/useProductCenter'
import { productErrorKey } from '../hooks/useProducts'
import ProductCenterHistory from './ProductCenterHistory'
ensureInventoryTranslations()
ensureWarehouseTranslations()

type Action='add'|'reduce'|'reset'|'count'|'transfer'|'history'
const btn='inline-flex min-h-9 items-center gap-2 rounded-app-sm border border-line px-3 py-2 text-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export default function ProductStockActionDialog({identity,workspace,branch,product,initialWarehouseId,onClose,onChanged}:{
 identity:string;workspace:WorkspaceContextResult;branch:WorkspaceBranch;product:ProductRecord;initialWarehouseId:string;onClose:()=>void;onChanged:()=>void
}) {
 const {t}=useTranslation('products')
 const navigate=useNavigate()
 const [warehouseId,setWarehouseId]=useState(initialWarehouseId)
 const [action,setAction]=useState<Action|null>(null)
 const [quantity,setQuantity]=useState('')
 const [attempt,setAttempt]=useState<StockReductionRequest|null>(null)
 const [pending,setPending]=useState(false)
 const [error,setError]=useState<string|null>(null)
 const busy=useRef(false)
 const can=(code:string)=>centerBranchPermission(workspace,branch,code)
 const owner=workspace.roles.some(r=>r.code==='OWNER'&&r.scope==='TENANT')
 const readStock=can('inventory.balances.view')&&can('warehouses.view')
 const whs=useCenterWarehouses(identity,branch,warehouseId,can('warehouses.view'))
 const warehouse=whs.warehouse
 const scope=warehouse?{legalEntityId:branch.legalEntityId,branchId:branch.id,warehouseId:warehouse.id}:null
 const state=useProductCenterDetail(identity,scope&&readStock?{productId:product.id,scope}:null)
 const summary=state.data?.stock
 const active=!!warehouse&&warehouse.status==='ACTIVE'&&product.status==='ACTIVE'&&product.trackInventory
 const plain=!!warehouse&&!warehouse.requireLocationTracking&&!warehouse.requireBinTracking&&!warehouse.isVirtualWarehouse&&!warehouse.isQuarantineWarehouse
 const count=active&&['inventory.counts.manage','inventory.counts.view','inventory.adjustments.view'].every(can)
 const manage=!product.isSystemProtected&&owner&&centerTenantPermission(workspace,'catalog.products.manage')&&count&&readStock&&['inventory.adjustments.manage','inventory.movements.post'].every(can)
 const add=manage&&plain&&!product.hasVariants&&warehouse?.allowReceiving===true
 const canLocal=owner&&centerTenantPermission(workspace,'settings.manage')&&active&&plain&&readStock&&warehouse?.allowShipping===true&&warehouse.allowTransfers&&can('inventory.transfers.local')&&can('inventory.transfers.view')
 const localBranches=workspace.branches.filter(b=>b.legalEntityId===branch.legalEntityId&&['inventory.transfers.local','inventory.transfers.view','warehouses.view'].every(c=>centerBranchPermission(workspace,b,c)))
 const available=summary?.state==='CURRENT'?summary.available:null
 const value=summary?.state==='CURRENT'?parseOpeningQuantity(quantity,summary.scale):null
 const reductionValid=!!value&&!!available&&BigInt(value)<=BigInt(available)
 const actions:Array<{key:Action;Icon:typeof PackagePlus;allowed:boolean}>=[
  {key:'add',Icon:PackagePlus,allowed:!!add},
  {key:'reduce',Icon:PackageMinus,allowed:!!manage&&plain&&!product.hasVariants&&summary?.state==='CURRENT'&&BigInt(summary.available)>0n},
  {key:'reset',Icon:Trash2,allowed:!!manage&&plain&&!product.hasVariants&&summary?.state==='CURRENT'&&BigInt(summary.onHand)>0n},
  {key:'count',Icon:ClipboardCheck,allowed:!!count&&summary?.state==='CURRENT'},
  {key:'transfer',Icon:ArrowLeftRight,allowed:!!canLocal&&summary?.state==='CURRENT'&&BigInt(summary.available)>0n},
  {key:'history',Icon:History,allowed:can('inventory.movements.view')&&can('warehouses.view')}
 ]
 function finished() {setAction(null);setAttempt(null);setQuantity('');setError(null);state.refresh();onChanged();toast.success(t('center.operationDone'))}
 function closeAction(){if(pending)return;setAction(null);setAttempt(null);setQuantity('');setError(null);state.refresh()}
 async function reduce(){
  if(!scope||!manage||!plain||busy.current||(!attempt&&!reductionValid))return
  const request=attempt??(summary?.state==='CURRENT'?{...scope,productId:product.id,operationId:crypto.randomUUID(),quantity,expectedQuantity:summary.onHand,expectedScale:summary.scale}:null)
  if(!request||!isStockReductionRequest(request))return
  setAttempt(request);busy.current=true;setPending(true);setError(null)
  try{
   const result=await inventoryRpc<{performed:boolean;productId:string;operationId:string}>(INVENTORY_OPENING_METHODS.REDUCE,request)
   if(result.performed!==true||result.productId!==product.id||result.operationId!==request.operationId)throw new Error('PRODUCT_INVALID_RESPONSE')
   finished()
  }catch(e){setError(productErrorKey(e))}finally{busy.current=false;setPending(false)}
 }
 async function reset(){
  if(!scope||!manage||!plain||summary?.state!=='CURRENT'||busy.current)return
  busy.current=true;setPending(true);setError(null)
  const request={...scope,productId:product.id,fingerprint:null}
  try{
   if(!isStockResetRequest(request))throw new Error('PRODUCT_INVALID_REQUEST')
   const preview=await inventoryRpc<{productId:string;warehouseId:string;fingerprint:string;quantity:string;scale:number;performed:boolean}>(INVENTORY_OPENING_METHODS.RESET,request)
   if(preview.productId!==product.id||preview.warehouseId!==scope.warehouseId||preview.performed!==false||!isInventoryUnsignedInt64(preview.quantity)||!isInventoryScale(preview.scale)||preview.quantity!==summary.onHand||preview.scale!==summary.scale||!isStockResetRequest({...request,fingerprint:preview.fingerprint}))throw new Error('PRODUCT_INVALID_RESPONSE')
   if(!window.confirm(`${t('center.resetConfirm')}\n${product.name} · ${warehouse?.name}\n${inventoryFormatScaled(preview.quantity,preview.scale)}`))return
   const result=await inventoryRpc<typeof preview>(INVENTORY_OPENING_METHODS.RESET,{...request,fingerprint:preview.fingerprint})
   if(!result.performed||result.fingerprint!==preview.fingerprint||result.productId!==product.id||result.warehouseId!==scope.warehouseId)throw new Error('PRODUCT_INVALID_RESPONSE')
   finished()
  }catch(e){setError(productErrorKey(e));state.refresh()}finally{busy.current=false;setPending(false)}
 }
 const choice=actions.find(x=>x.key===action)
 const canContinue=action==='add'?add:action==='count'?count:action==='transfer'?canLocal:action==='reduce'||action==='reset'?manage&&plain:choice?.allowed
 return <section className="mb-panel mb-pro-surface min-w-0 space-y-2.5 p-3" aria-label={t('center.stockActions')}>
  <div className="flex flex-wrap justify-between items-center gap-2"><h2 className="font-semibold">{product.name} · {t('center.stock')}</h2><button type="button" className={btn} disabled={pending||action==='add'||action==='count'||action==='transfer'} onClick={onClose} aria-label={t('actions.cancel')}><X size={16}/></button></div>
  <label className="block text-xs text-content-secondary">{t('center.warehouse')}<select className="min-h-9 w-full rounded-app-sm border border-line bg-field px-3 text-sm" value={warehouseId} disabled={action!==null||whs.list.loading||pending} onChange={e=>setWarehouseId(e.target.value)}>
    <option value="">{t('center.selectWarehouse')}</option>{warehouseId&&!whs.list.items.some(w=>w.id===warehouseId)&&<option value={warehouseId}>{warehouse?.name??warehouseId}</option>}{whs.list.items.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
  </select></label>
  {whs.list.total>50&&<div className="flex justify-between text-xs"><button type="button" disabled={!!action||whs.page===1||whs.list.loading} onClick={()=>whs.setPage(p=>p-1)}>{t('opening.previous')}</button><button type="button" disabled={!!action||whs.page*50>=whs.list.total||whs.list.loading} onClick={()=>whs.setPage(p=>p+1)}>{t('opening.next')}</button></div>}
  {(whs.linked.error||whs.list.error||state.error)&&<p role="alert" className="text-sm text-danger">{t('center.scopeError')} <button type="button" onClick={state.refresh}>{t('actions.retry')}</button></p>}
  {summary?.state==='CURRENT'&&<p className="text-sm">{t('stock.available')}: <bdi className="font-semibold">{inventoryFormatScaled(summary.available,summary.scale)}</bdi></p>}
  {scope&&!action&&<div className="flex flex-wrap gap-2">{actions.filter(x=>x.allowed).map(({key,Icon})=><button type="button" key={key} className={btn} disabled={state.loading&&key!=='history'} onClick={()=>{setError(null);setAction(key)}}><Icon size={16} aria-hidden="true"/>{t('center.'+key)}</button>)}</div>}
  {scope&&action&&canContinue&&
    <div className="space-y-3 border-t border-line pt-3">
      {action==='history'&&<ProductCenterHistory key={scope.warehouseId} identity={identity} productId={product.id} scope={scope}/>}
      {action==='add'&&<InventoryOpeningForm identityKey={identity} scope={scope} canManage={!!add} initialProductId={product.id} initialSearch={product.code} onSaved={finished} onCancel={closeAction}/>}
      {action==='count'&&<InventoryCountCreateForm identityKey={identity} scope={scope} canManage={!!count} initialType="CYCLE" initialProductId={product.id} initialSearch={product.code} initialSelectionMode onSaved={()=>{onChanged();navigate(`/products/stock?branchId=${scope.branchId}&warehouseId=${scope.warehouseId}&tab=countsAndAdjustments`)}} onCancel={closeAction}/>}
      {action==='transfer'&&warehouse&&<InventoryTransferCreateForm identityKey={identity} source={scope} sourceName={warehouse.name} productTarget={{id:product.id,code:product.code}} canManage={false} canLocal={!!canLocal} localBranches={localBranches} legacyBranches={[]} onSaved={finished} onCancel={closeAction}/>}
      {action==='reduce'&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void reduce()}}><label className="block text-sm">{t('center.quantity')}<input className="min-h-9 w-full rounded-app-sm border border-line bg-field px-3" value={quantity} maxLength={48} inputMode="decimal" disabled={pending||!!attempt} onChange={e=>setQuantity(e.target.value)}/></label><button type="submit" className={btn} disabled={pending||(!attempt&&!reductionValid)}>{t(attempt?'actions.retry':'actions.save')}</button></form>}
      {action==='reset'&&<><p className="text-sm text-danger">{t('center.resetConfirm')}</p><button className={btn+' text-danger'} type="button" disabled={pending} onClick={()=>void reset()}>{t('center.reset')}</button></>}
      {['history','reduce','reset'].includes(action)&&<button type="button" className={btn} disabled={pending} onClick={closeAction}>{t('actions.cancel')}</button>}
    </div>}
  {action&&!canContinue&&<button type="button" className={btn} disabled={pending} onClick={closeAction}>{t('actions.cancel')}</button>}
  {error&&<p role="alert" className="text-danger text-sm">{t(error)}</p>}
  {scope&&!action&&<Link className="text-sm text-brand underline" to={`/products/stock?branchId=${scope.branchId}&warehouseId=${scope.warehouseId}&tab=movements`}>{t('center.advancedStock')}</Link>}
 </section>
}
