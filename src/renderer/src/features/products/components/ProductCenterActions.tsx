// src/renderer/src/features/products/components/ProductCenterActions.tsx
import { Link, useLocation } from 'react-router'
import { Package, Boxes, Tags, ListChecks, Banknote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceContextResult, WorkspaceBranch } from '../../../../../shared/contracts/workspace'
import { ensureProductsTranslations } from '../routes'
ensureProductsTranslations()

export function centerTenantPermission(workspace: WorkspaceContextResult, code: string) {
  return workspace.permissions.some(p => p.code === code && p.scope === 'TENANT')
}
export function centerBranchPermission(workspace: WorkspaceContextResult, branch: WorkspaceBranch, code: string) {
  return workspace.permissions.some(p => p.code === code && (p.scope === 'TENANT' ||
    p.legalEntityId === branch.legalEntityId && (p.scope === 'LEGAL_ENTITY' || p.scope === 'BRANCH' && p.branchId === branch.id)))
}

export default function ProductCenterActions({ workspace }: {workspace: WorkspaceContextResult}) {
  const { t } = useTranslation('products')
  const { pathname,search } = useLocation()
  const current=new URLSearchParams(search)
  function destination(path:string) {
    if(!['/products','/products/stock','/products/prices'].includes(path))return path
    const query=new URLSearchParams()
    const branchId=current.get('branchId'),warehouseId=current.get('warehouseId')
    if(branchId!==null&&(branchId||path==='/products'))query.set('branchId',branchId)
    if(branchId&&warehouseId&&path!=='/products/prices')query.set('warehouseId',warehouseId)
    if(path==='/products/stock')query.set('tab','movements')
    return path+(query.toString()?'?'+query.toString():'')
  }
  const items = [
    {path:'/products', key:'center.products', Icon:Package, allowed:centerTenantPermission(workspace,'catalog.products.view')},
    {path:'/products/stock',key:'center.stock',Icon:Boxes,allowed:workspace.branches.some(b=>centerBranchPermission(workspace,b,'inventory.view'))},
    {path:'/products/prices',key:'center.prices',Icon:Tags,allowed:centerTenantPermission(workspace,'pricing.view') && centerTenantPermission(workspace,'catalog.products.view')},
    {path:'/products/price-lists',key:'center.priceLists',Icon:ListChecks,allowed:centerTenantPermission(workspace,'pricing.view')},
    {path:'/products/currencies',key:'center.currencies',Icon:Banknote,allowed:centerTenantPermission(workspace,'pricing.currencies.view')}
  ].filter(x=>x.allowed)
  return <nav aria-label={t('title')} className="flex flex-wrap gap-1 border-b border-line pb-2">
    {items.map(({path,key,Icon}) => {
      const active=pathname===path || (path!=='/products' && pathname.startsWith(path+'/')) || (path==='/products'&&/^\/products\/(?:new|[a-f0-9-]{36}(?:\/edit)?)$/i.test(pathname))
      return <Link key={path} to={destination(path)} aria-current={active?'page':undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-app-sm px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${active?'bg-brand-soft text-brand':'text-content-secondary hover:bg-surface-secondary'}`}>
        <Icon size={17} aria-hidden="true"/>{t(key)}
      </Link>
    })}
  </nav>
}
